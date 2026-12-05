module SeasonForecast

open System
open Forecast

// PHASE 2 SEASON SIMULATION — docs/CC-CMD-2026-09-11-epl-forecaster-phase1.md
// (lines 395-486, "DESIGN IS SETTLED") + Step 2 pre-registered scoreline model
// (outbox/forecast-scoreline-prereg-2026-12-04.mjs, SHIP verdict 2026-12-04).
//
// - Emits SCORELINES (H, A) via the fitted 5-parameter shrinkage Poisson model,
//   so Points -> GD -> GF tiebreaks and the 20x20 final-position distribution
//   are internally consistent.
// - Berth counts are DATA with a `Source` field, never hardcoded.
// - Cup displacement is bounded by an ENVELOPE (`allocate` run twice per
//   simulated season: floor = no outside cup winners, ceiling = maximum
//   outside cup displacement).
// - Exact clinching/elimination checks guard 0% / 100% edges separately from
//   the N=2000 Monte Carlo sample.
// - Pull-only: pure computation, zero timers, zero push APIs.

let METHOD_TAG = "scoreline-poisson-v1"

let METHOD =
    "scoreline-poisson-v1: muH 0.487, muA 0.255, cAtt 0.811, cDef 0.648, m 3.937, mu0 1.418 (pre-reg 2026-12-04)"

[<Literal>]
let private MU_H = 0.487

[<Literal>]
let private MU_A = 0.255

[<Literal>]
let private C_ATT = 0.811

[<Literal>]
let private C_DEF = 0.648

[<Literal>]
let private SHRINK_M = 3.937

[<Literal>]
let private MU_0 = 1.417763157894737

/// Competition berth counts as data, carrying where the rule came from.
type BerthSpec =
    { Ucl: int
      Uel: int
      Uecl: int
      Relegation: int
      Source: string }

type CompetitionConfig =
    { TotalMatches: int
      Berths: BerthSpec
      Simulations: int
      Seed: uint32 }

type Fixture = { Home: string; Away: string }

type ClinchState =
    | Clinched
    | Eliminated
    | Sampled

type Envelope = { Floor: float; Ceiling: float }

type ClubProjection =
    { Team: string
      Played: int
      Points: int
      GoalDiff: int
      ProjPoints: float
      /// `PositionProbs.[k]` is the probability of finishing at 1-based rank `k + 1`.
      PositionProbs: float array
      TitleProb: float
      UclRange: Envelope
      UelRange: Envelope
      UeclRange: Envelope
      RelegationProb: float
      TitleClinch: ClinchState
      RelegationClinch: ClinchState }

type SeasonRefusal =
    | PointsDeducted of string list
    | ClubsNotInTable of string list
    | InvalidConfig of string
    | FixturesUnavailable of string

type SeasonOutcome =
    | Projected of Method: string * Clubs: ClubProjection list
    | Refused of SeasonRefusal

/// Deterministic 32-bit PRNG (Mulberry32) so tests and builds are reproducible.
let seededRng (seed: uint32) : unit -> float =
    let mutable state = if seed = 0u then 0x6D2B79F5u else seed
    fun () ->
        state <- state + 0x6D2B79F5u
        let mutable z = state
        z <- (z ^^^ (z >>> 15)) * (z ||| 1u)
        z <- z ^^^ (z + ((z ^^^ (z >>> 7)) * (z ||| 61u)))
        let out = z ^^^ (z >>> 14)
        float out / 4294967296.0

/// Expected goals `(lambdaHome, lambdaAway)` under `scoreline-poisson-v1`.
let expectedGoals (home: TableRow) (away: TableRow) : float * float =
    let ah = (float home.GoalsFor + SHRINK_M * MU_0) / (float home.Played + SHRINK_M)
    let dh = (float home.GoalsAgainst + SHRINK_M * MU_0) / (float home.Played + SHRINK_M)
    let aa = (float away.GoalsFor + SHRINK_M * MU_0) / (float away.Played + SHRINK_M)
    let da = (float away.GoalsAgainst + SHRINK_M * MU_0) / (float away.Played + SHRINK_M)
    let lamH = exp (MU_H + C_ATT * log (ah / MU_0) + C_DEF * log (da / MU_0))
    let lamA = exp (MU_A + C_ATT * log (aa / MU_0) + C_DEF * log (dh / MU_0))
    lamH, lamA

/// Exact Knuth Poisson sampler (truncated at 12 goals).
let samplePoisson (lambda: float) (rng: unit -> float) : int =
    let l = exp (-lambda)
    let mutable k = 0
    let mutable p = 1.0
    let mutable cont = true
    while cont do
        k <- k + 1
        let u = max 1e-12 (rng ())
        p <- p * u
        if p <= l || k >= 13 then cont <- false
    min 12 (k - 1)

/// Cascade European berth allocation: cup winners claim EL/ECL if not already
/// allocated higher; otherwise the berth flows down the league table.
let allocate (orderedTeams: string list) (berths: BerthSpec) (faWinner: string option) (lcWinner: string option) : Map<string, string> =
    let mutable assigned = Map.empty<string, string>
    let assignClub comp club =
        if not (Map.containsKey club assigned) then
            assigned <- Map.add club comp assigned
            true
        else
            false

    let nextUnallocated () =
        orderedTeams |> List.tryFind (fun t -> not (Map.containsKey t assigned))

    // 1. UCL berths go strictly in league order.
    for _ in 1 .. berths.Ucl do
        match nextUnallocated () with
        | Some t -> assignClub "UCL" t |> ignore
        | None -> ()

    // 2. EL berths: FA Cup winner first (if not already in UCL), then league order.
    let mutable elLeft = berths.Uel
    match faWinner with
    | Some w when elLeft > 0 ->
        if assignClub "UEL" w then elLeft <- elLeft - 1
    | _ -> ()
    for _ in 1 .. elLeft do
        match nextUnallocated () with
        | Some t -> assignClub "UEL" t |> ignore
        | None -> ()

    // 3. ECL berths: League Cup winner first (if not already in UCL/UEL), then league order.
    let mutable eclLeft = berths.Uecl
    match lcWinner with
    | Some w when eclLeft > 0 ->
        if assignClub "UECL" w then eclLeft <- eclLeft - 1
    | _ -> ()
    for _ in 1 .. eclLeft do
        match nextUnallocated () with
        | Some t -> assignClub "UECL" t |> ignore
        | None -> ()

    assigned

let private checkClinchTitle (rows: TableRow list) (remCounts: Map<string, int>) (team: TableRow) : ClinchState =
    let myRem = remCounts |> Map.tryFind team.Team |> Option.defaultValue 0
    let myMin = team.Points
    let myMax = team.Points + 3 * myRem
    let others = rows |> List.filter (fun r -> r.Team <> team.Team)
    let maxOther =
        others
        |> List.map (fun r -> r.Points + 3 * (remCounts |> Map.tryFind r.Team |> Option.defaultValue 0))
        |> List.fold max 0
    let minOther =
        others
        |> List.map (fun r -> r.Points)
        |> List.fold max 0
    if myMin > maxOther then Clinched
    elif myMax < minOther then Eliminated
    else Sampled

let private checkClinchRelegation (rows: TableRow list) (remCounts: Map<string, int>) (relSpots: int) (team: TableRow) : ClinchState =
    let n = List.length rows
    if relSpots <= 0 || relSpots >= n then Sampled
    else
        let safeThreshold = n - relSpots
        let myRem = remCounts |> Map.tryFind team.Team |> Option.defaultValue 0
        let myMin = team.Points
        let myMax = team.Points + 3 * myRem
        let others = rows |> List.filter (fun r -> r.Team <> team.Team)
        // Number of clubs guaranteed to finish strictly ahead of myMax
        let guaranteedAhead = others |> List.filter (fun r -> r.Points > myMax) |> List.length
        // Number of clubs whose max possible points are strictly below myMin
        let guaranteedBehind =
            others
            |> List.filter (fun r -> r.Points + 3 * (remCounts |> Map.tryFind r.Team |> Option.defaultValue 0) < myMin)
            |> List.length
        if guaranteedAhead >= safeThreshold then Clinched
        elif guaranteedBehind >= relSpots then Eliminated
        else Sampled

/// Simulate remaining fixtures `config.Simulations` times from `rows`.
let simulate (config: CompetitionConfig) (rows: TableRow list) (remaining: Fixture list) : SeasonOutcome =
    if config.Simulations <= 0 || List.isEmpty rows then
        Refused(InvalidConfig "simulations must be positive and table non-empty")
    else
        match Forecast.deductionsUnsettled rows with
        | _ :: _ as deducted -> Refused(PointsDeducted deducted)
        | [] ->
            let known = rows |> List.map (fun r -> r.Team) |> Set.ofList
            let unknown =
                remaining
                |> List.collect (fun fx -> [ fx.Home; fx.Away ])
                |> List.filter (fun t -> not (Set.contains t known))
                |> List.distinct
            if not (List.isEmpty unknown) then
                Refused(ClubsNotInTable unknown)
            else
                let n = List.length rows
                let idxByTeam = rows |> List.mapi (fun i r -> r.Team, i) |> Map.ofList
                let remArr =
                    remaining
                    |> List.map (fun fx ->
                        let hi = idxByTeam.[fx.Home]
                        let ai = idxByTeam.[fx.Away]
                        let lh, la = expectedGoals rows.[hi] rows.[ai]
                        hi, ai, lh, la)
                    |> Array.ofList

                let mutable remCounts = Map.empty<string, int>
                for fx in remaining do
                    remCounts <- Map.add fx.Home ((remCounts |> Map.tryFind fx.Home |> Option.defaultValue 0) + 1) remCounts
                    remCounts <- Map.add fx.Away ((remCounts |> Map.tryFind fx.Away |> Option.defaultValue 0) + 1) remCounts

                let rng = seededRng config.Seed
                let posCounts = Array.init n (fun _ -> Array.zeroCreate<int> n)
                let sumPts = Array.zeroCreate<int> n
                let uclFloor = Array.zeroCreate<int> n
                let uclCeil = Array.zeroCreate<int> n
                let uelFloor = Array.zeroCreate<int> n
                let uelCeil = Array.zeroCreate<int> n
                let ueclFloor = Array.zeroCreate<int> n
                let ueclCeil = Array.zeroCreate<int> n

                let pts = Array.zeroCreate<int> n
                let gf = Array.zeroCreate<int> n
                let ga = Array.zeroCreate<int> n
                let order = Array.init n id

                for _ in 1 .. config.Simulations do
                    for i in 0 .. n - 1 do
                        pts.[i] <- rows.[i].Points
                        gf.[i] <- rows.[i].GoalsFor
                        ga.[i] <- rows.[i].GoalsAgainst
                    for hi, ai, lh, la in remArr do
                        let hg = samplePoisson lh rng
                        let ag = samplePoisson la rng
                        gf.[hi] <- gf.[hi] + hg
                        ga.[hi] <- ga.[hi] + ag
                        gf.[ai] <- gf.[ai] + ag
                        ga.[ai] <- ga.[ai] + hg
                        if hg > ag then pts.[hi] <- pts.[hi] + 3
                        elif hg = ag then
                            pts.[hi] <- pts.[hi] + 1
                            pts.[ai] <- pts.[ai] + 1
                        else pts.[ai] <- pts.[ai] + 3

                    Array.sortInPlaceWith
                        (fun a b ->
                            let c1 = compare pts.[b] pts.[a]
                            if c1 <> 0 then c1
                            else
                                let c2 = compare (gf.[b] - ga.[b]) (gf.[a] - ga.[a])
                                if c2 <> 0 then c2
                                else compare gf.[b] gf.[a])
                        order

                    for rank in 0 .. n - 1 do
                        let ti = order.[rank]
                        posCounts.[ti].[rank] <- posCounts.[ti].[rank] + 1
                        sumPts.[ti] <- sumPts.[ti] + pts.[ti]

                    let orderedTeams = order |> Array.map (fun i -> rows.[i].Team) |> Array.toList
                    // Floor: no cup displacement (both winners already qualify)
                    let allocFloor = allocate orderedTeams config.Berths None None
                    // Ceiling: both cups won by teams outside European places (bottom of table)
                    let out1 = orderedTeams |> List.tryLast
                    let out2 = if n >= 2 then Some orderedTeams.[n - 2] else None
                    let allocCeil = allocate orderedTeams config.Berths out1 out2

                    for i in 0 .. n - 1 do
                        let t = rows.[i].Team
                        match Map.tryFind t allocFloor with
                        | Some "UCL" -> uclFloor.[i] <- uclFloor.[i] + 1
                        | Some "UEL" -> uelFloor.[i] <- uelFloor.[i] + 1
                        | Some "UECL" -> ueclFloor.[i] <- ueclFloor.[i] + 1
                        | _ -> ()
                        match Map.tryFind t allocCeil with
                        | Some "UCL" -> uclCeil.[i] <- uclCeil.[i] + 1
                        | Some "UEL" -> uelCeil.[i] <- uelCeil.[i] + 1
                        | Some "UECL" -> ueclCeil.[i] <- ueclCeil.[i] + 1
                        | _ -> ()

                let sims = float config.Simulations
                let relStart = max 0 (n - config.Berths.Relegation)
                let clubs =
                    rows
                    |> List.mapi (fun i r ->
                        let probs = posCounts.[i] |> Array.map (fun c -> float c / sims)
                        let relProb =
                            if config.Berths.Relegation <= 0 then 0.0
                            else probs.[relStart .. n - 1] |> Array.sum
                        let env (a: int) (b: int) =
                            let pa = float a / sims
                            let pb = float b / sims
                            { Floor = min pa pb; Ceiling = max pa pb }
                        { Team = r.Team
                          Played = r.Played
                          Points = r.Points
                          GoalDiff = r.GoalsFor - r.GoalsAgainst
                          ProjPoints = float sumPts.[i] / sims
                          PositionProbs = probs
                          TitleProb = probs.[0]
                          UclRange = env uclFloor.[i] uclCeil.[i]
                          UelRange = env uelFloor.[i] uelCeil.[i]
                          UeclRange = env ueclFloor.[i] ueclCeil.[i]
                          RelegationProb = relProb
                          TitleClinch = checkClinchTitle rows remCounts r
                          RelegationClinch = checkClinchRelegation rows remCounts config.Berths.Relegation r })
                    |> List.sortByDescending (fun c -> c.ProjPoints, float c.GoalDiff)
                Projected(METHOD, clubs)
