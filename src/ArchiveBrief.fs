/// Archive-backed, nimble, and traceable journalism over `Intelligence` and `Change`.
///
/// Connects three pieces of the GIO pipeline (`docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`, sections 6–9):
///   1. Archive-backed analysis: outlier percentiles, rematch/brief callbacks, expectation vs. delivery, and team beat notebooks.
///   2. Nimble, well-spoken editorial shaping: story shape classification, single-angle pruning, numeral budgeting (<= 1 numeral
///      per clause, honoring `Prose.fs`), and turning `Intelligence.Alternative` into natural editorial caveats.
///   3. Click-for-claim receipts: every rendered clause carries the `ClaimReceipt` (measured vs. inferred, method, sample,
///      sources, competing explanations, freshness, and limits) behind it.
module ArchiveBrief

open Journalism
open Intelligence

// --- archive inputs ----------------------------------------------------------

/// One prior FIELD brief stored in D1 `briefs`, kept for beat-writer callbacks.
type PriorCallback =
    { GameId: string
      Date: string
      BriefType: string
      Text: string
      Source: SourceRef }

/// One archived match row from D1 `regular_season_games`.
type ArchivedGame =
    { Id: string
      Sport: string
      League: string
      Date: string
      Home: string
      Away: string
      HomeScore: int
      AwayScore: int
      DramaPeak: float option
      ImpliedHomeWinProb: float option
      ClosingSpread: string option
      HomeLinescores: int list
      AwayLinescores: int list
      PriorBrief: PriorCallback option
      Seen: SourceRef }

// --- story shape & beat notebook types ---------------------------------------

/// Pacing grammar for a match, derived from the archived record before prose is drafted.
type StoryShape =
    | WireToWire
    | LateHeist
    | SecondHalfSeparation
    | RematchFlip
    | QuietCrack
    | LevelFinish
    | RoutineHold

let shapeLabel (shape: StoryShape) : string =
    match shape with
    | WireToWire -> "Wire to wire"
    | LateHeist -> "Late heist"
    | SecondHalfSeparation -> "Second-half separation"
    | RematchFlip -> "Rematch flip"
    | QuietCrack -> "Quiet crack"
    | LevelFinish -> "Level finish"
    | RoutineHold -> "Routine hold"

/// Whether tonight confirmed, broke, or did not test a running team thread from the archive.
type ThreadVerdict =
    | Confirmed
    | Broken
    | LeftOpen

let verdictLabel (v: ThreadVerdict) : string =
    match v with
    | Confirmed -> "Confirmed"
    | Broken -> "Broken"
    | LeftOpen -> "Open"

/// One running storyline tracked across a team's archived matches.
type BeatThread =
    { Team: string
      Topic: string
      Summary: string
      Verdict: ThreadVerdict
      Sample: int
      Window: string
      AsOf: string }

// --- click-for-claim traceable brief types -----------------------------------

type ClauseRole =
    | Lead
    | Callback
    | Evidence
    | Caveat
    | BeatThreadRole

let roleLabel (r: ClauseRole) : string =
    match r with
    | Lead -> "Lead claim"
    | Callback -> "Archive callback"
    | Evidence -> "Supporting fact"
    | Caveat -> "Open caveat"
    | BeatThreadRole -> "Beat thread"

type ClaimKind =
    | MeasuredClaim
    | InferredClaim

type ReceiptFact =
    { Statement: string
      Sources: SourceRef list }

type ReceiptAlternative =
    { Explanation: string
      Status: string
      Evidence: string option }

/// The full evidence card opened when a reader clicks a claim clause.
type ClaimReceipt =
    { ClaimKind: ClaimKind
      Standing: string
      MethodName: string
      MethodVersion: int
      Sample: int
      Window: string
      Facts: ReceiptFact list
      Alternatives: ReceiptAlternative list
      AsOf: string
      Limits: string list }

type TraceableClause =
    { Id: string
      Text: string
      Role: ClauseRole
      Receipt: ClaimReceipt }

/// Non-rematch prior brief callback for one side's most recent earlier archived game.
type TeamCallback =
    { Team: string
      GameId: string
      Date: string
      Opponent: string
      BriefType: string
      Text: string
      Source: SourceRef }

/// Key player archived run summary (from R2 BSD lineups/incidents) with clickable receipt clauses.
type ActorMemoryNote =
    { PlayerId: int
      PlayerName: string
      Team: string
      Trigger: string
      Window: string
      Text: string
      Clauses: TraceableClause list }

/// Underlying shot volume and expected-goals snapshot for Process vs. Scoreboard checks.
type ProcessSnapshot =
    { HomeShots: int
      AwayShots: int
      HomeXg: float option
      AwayXg: float option
      /// Counted shots whose xG BSD marks as estimated or does not give. Above zero, the match is not read on xG.
      UnreliableXgShots: int
      Seen: SourceRef }

type TraceableBrief =
    { Shape: StoryShape
      ShapeLabel: string
      ArchiveWindow: string
      Clauses: TraceableClause list
      Threads: BeatThread list
      Callback: PriorCallback option
      TeamCallbacks: TeamCallback list
      ActorMemory: ActorMemoryNote list }

// --- helpers -----------------------------------------------------------------

let private norm (s: string) = s.Trim().ToLowerInvariant()

let private hasDigit (w: string) =
    w |> Seq.exists System.Char.IsDigit

/// Count numeric tokens in a clause, matching `Prose.fs`'s definition of a numeral.
let countNumerals (text: string) : int =
    text.Split([| ' '; '\t'; '\n'; '\r' |], System.StringSplitOptions.RemoveEmptyEntries)
    |> Array.filter hasDigit
    |> Array.length

let private sentence (s: string) =
    let t = s.Trim()
    if t = "" then ""
    elif t.EndsWith "." || t.EndsWith "?" || t.EndsWith "!" then t
    else t + "."

let private datumStatement (d: Datum) =
    match d with
    | Reported(s, _, _) -> s
    | Computed(s, _, _, _, _) -> s

let private periodLabel (p: Period) =
    match p with
    | Named w -> windowLabel w
    | WithinMatch day -> day

let private standingText (f: Finding) =
    match standingOf f with
    | Counted -> "Measured from the archive record."
    | AlternativesRuledOut -> "Inferred from the record; named alternatives ruled out."
    | Open 1 -> "Inferred from the record; one alternative remains open."
    | Open n -> sprintf "Inferred from the record; %d alternatives remain open." n

let private receiptOfFinding (f: Finding) : ClaimReceipt =
    let ev = evidenceOf f
    let m = methodOf f

    let kind, alts =
        match ev.Claim with
        | Measured _ -> MeasuredClaim, []
        | Inferred(_, _, first, rest) ->
            let items =
                (first :: rest)
                |> List.map (fun a ->
                    match a.Test with
                    | Untested ->
                        { Explanation = a.Explanation
                          Status = "untested"
                          Evidence = None }
                    | RuledOut by ->
                        { Explanation = a.Explanation
                          Status = "ruled out"
                          Evidence = Some(datumStatement by) }
                    | StillPossible because ->
                        { Explanation = a.Explanation
                          Status = "still possible"
                          Evidence = Some(datumStatement because) })

            InferredClaim, items

    let facts =
        (fst ev.Facts :: snd ev.Facts)
        |> List.map (fun d ->
            { Statement = datumStatement d
              Sources = sourcesOf d })

    { ClaimKind = kind
      Standing = standingText f
      MethodName = m.Name
      MethodVersion = m.Version
      Sample = sampleOf f
      Window = periodLabel ev.Window
      Facts = facts
      Alternatives = alts
      AsOf = asOf f
      Limits = ev.Limits }

let private subjectForGame (g: ArchivedGame) : (Subject * Subject * Subject) option =
    let mk kind name id =
        subject kind name ByProviderId { Provider = "field_archive"; Id = id } []

    match mk Match (sprintf "%s v %s" g.Home g.Away) g.Id,
          mk Team g.Home (sprintf "%s:%s" (norm g.Sport) (norm g.Home)),
          mk Team g.Away (sprintf "%s:%s" (norm g.Sport) (norm g.Away)) with
    | Some m, Some h, Some a -> Some(m, h, a)
    | _ -> None

let private winnerAndLoser (g: ArchivedGame) =
    if g.HomeScore > g.AwayScore then Some(g.Home, g.Away, g.HomeScore - g.AwayScore)
    elif g.AwayScore > g.HomeScore then Some(g.Away, g.Home, g.AwayScore - g.HomeScore)
    else None

let private sameMatchup (a: ArchivedGame) (b: ArchivedGame) =
    norm a.Sport = norm b.Sport
    && ((norm a.Home = norm b.Home && norm a.Away = norm b.Away)
        || (norm a.Home = norm b.Away && norm a.Away = norm b.Home))

let private dateRangeLabel (games: ArchivedGame list) =
    match games |> List.map (fun g -> g.Date) |> List.filter (fun d -> d <> "") |> List.sort with
    | [] -> "archived slate"
    | [ single ] -> single
    | first :: rest -> sprintf "%s to %s" first (List.last rest)

let private oldestSeen (games: ArchivedGame list) (fallback: SourceRef) =
    match games with
    | [] -> fallback
    | _ -> games |> List.map (fun g -> g.Seen) |> List.minBy (fun s -> s.FetchedAt)

let private median (xs: float list) =
    match List.sort xs with
    | [] -> 0.0
    | sorted ->
        let n = sorted.Length
        if n % 2 = 1 then sorted.[n / 2]
        else (sorted.[n / 2 - 1] + sorted.[n / 2]) / 2.0

let private firstSentence (text: string) =
    let trimmed = text.Trim()
    match trimmed.IndexOfAny([| '.'; '!'; '?' |]) with
    | i when i > 0 -> trimmed.Substring(0, i + 1).Trim()
    | _ -> trimmed

// --- 1. archive-backed analyses ----------------------------------------------

let outlierMethod: Method =
    { Name = "archive drama and margin percentile"
      Version = 1
      Needs = 10 }

/// Contextual comparison: does tonight's drama peak or margin sit in the top 15% of archived matches in this sport?
let archiveOutlier (game: ArchivedGame) (population: ArchivedGame list) : Outcome =
    let peers =
        population
        |> List.filter (fun p -> norm p.Sport = norm game.Sport && p.Id <> game.Id)

    match subjectForGame game with
    | None -> Unavailable "the archived game could not be named"
    | Some(m, h, a) ->
        let n = peers.Length

        if n < outlierMethod.Needs then
            Insufficient(n, outlierMethod.Needs)
        else
            let span = dateRangeLabel (game :: peers)
            let window = Named(LastNGames n)

            match game.DramaPeak with
            | Some peak ->
                let peerPeaks = peers |> List.choose (fun p -> p.DramaPeak)

                if peerPeaks.Length >= outlierMethod.Needs then
                    let higher = peerPeaks |> List.filter (fun p -> p > peak) |> List.length
                    let pct = int (round (100.0 * float (peerPeaks.Length - higher) / float peerPeaks.Length))

                    if pct >= 85 then
                        let peakDatum = Reported(sprintf "Drama peak reached %.0f" peak, peak, game.Seen)
                        let popDatum =
                            Reported(
                                sprintf "Archive held %d prior %s matches with drama traces (%s)" peerPeaks.Length game.League span,
                                float peerPeaks.Length,
                                oldestSeen peers game.Seen
                            )
                        let rankDatum =
                            Computed(
                                sprintf "Ranked higher than %d of %d archived %s games" (peerPeaks.Length - higher) peerPeaks.Length game.League,
                                float pct,
                                "archive rank percentile",
                                peakDatum,
                                [ popDatum ]
                            )

                        conclude
                            outlierMethod
                            peerPeaks.Length
                            { Subjects = (m, [ h; a ])
                              Claim =
                                Measured(
                                    sprintf "Few nights on the %s archive matched this finish — it cleared %d percent of stored games" game.League pct
                                )
                              Facts = (rankDatum, [ peakDatum; popDatum ])
                              Window = window
                              Limits = [ sprintf "Compared only against the %d archived %s matches carrying drama traces." peerPeaks.Length game.League ] }
                    else
                        NothingNotable(sprintf "drama peak %.0f sits at %d%% of %d archived %s games" peak pct peerPeaks.Length game.League)
                else
                    Insufficient(peerPeaks.Length, outlierMethod.Needs)
            | None ->
                let margin = abs (game.HomeScore - game.AwayScore)
                let peerMargins = peers |> List.map (fun p -> abs (p.HomeScore - p.AwayScore))
                let wider = peerMargins |> List.filter (fun pm -> pm > margin) |> List.length
                let pct = int (round (100.0 * float (peerMargins.Length - wider) / float peerMargins.Length))

                if pct >= 85 && margin > 0 then
                    let marginDatum = Reported(sprintf "Final margin was %d" margin, float margin, game.Seen)
                    let popDatum =
                        Reported(
                            sprintf "Archive held %d prior %s finals (%s)" peerMargins.Length game.League span,
                            float peerMargins.Length,
                            oldestSeen peers game.Seen
                        )

                    conclude
                        outlierMethod
                        peerMargins.Length
                        { Subjects = (m, [ h; a ])
                          Claim =
                            Measured(
                                sprintf "By the end it was one of the widest gaps in the %s archive, finishing past %d percent of stored results" game.League pct
                            )
                          Facts = (marginDatum, [ popDatum ])
                          Window = window
                          Limits = [ sprintf "Measured across %d archived %s finals (%s)." peerMargins.Length game.League span ] }
                else
                    NothingNotable(sprintf "margin %d is routine within %d archived %s games" margin peerMargins.Length game.League)

let rematchMethod: Method =
    { Name = "archived prior meetings and brief callback"
      Version = 1
      Needs = 1 }

/// Archive memory: prior meetings between the same two sides in this sport, plus the latest stored FIELD brief if any.
let rematchMemory (game: ArchivedGame) (archive: ArchivedGame list) : Outcome * PriorCallback option =
    let priors =
        archive
        |> List.filter (fun p -> p.Id <> game.Id && p.Date < game.Date && sameMatchup game p)
        |> List.sortByDescending (fun p -> p.Date)

    match subjectForGame game, priors with
    | None, _ -> Unavailable "the match could not be identified", None
    | _, [] -> NotApplicable "no earlier meeting between these teams sits in the archive", None
    | Some(m, h, a), latest :: older ->
        let callback = priors |> List.tryPick (fun p -> p.PriorBrief)
        let priorWinner = winnerAndLoser latest
        let nowWinner = winnerAndLoser game
        let flipped =
            match priorWinner, nowWinner with
            | Some(pw, _, _), Some(nw, _, _) -> norm pw <> norm nw
            | _ -> false

        let priorFact =
            Reported(
                sprintf "Earlier archive meeting on %s finished %s %d, %s %d" latest.Date latest.Home latest.HomeScore latest.Away latest.AwayScore,
                float (latest.HomeScore - latest.AwayScore),
                latest.Seen
            )

        let nowFact =
            Reported(
                sprintf "Tonight finished %s %d, %s %d" game.Home game.HomeScore game.Away game.AwayScore,
                float (game.HomeScore - game.AwayScore),
                game.Seen
            )

        let claimText =
            match nowWinner, flipped with
            | Some(nw, nl, _), true ->
                sprintf "%s turned the earlier script on %s after dropping their previous meeting on %s" nw nl latest.Date
            | Some(nw, nl, _), false ->
                sprintf "%s found the same answer against %s that worked when they met on %s" nw nl latest.Date
            | None, _ ->
                sprintf "%s and %s stayed level this time after their earlier meeting on %s" game.Home game.Away latest.Date

        let count = 1 + older.Length
        let span = dateRangeLabel (game :: priors)

        let outcome =
            conclude
                rematchMethod
                count
                { Subjects = (m, [ h; a ])
                  Claim = Measured claimText
                  Facts = (priorFact, [ nowFact ])
                  Window = Named ThisSeason
                  Limits =
                    if count = 1 then [ "One prior archived meeting between these teams was available." ]
                    else [ sprintf "Read across %d earlier archived meetings (%s)." count span ] }

        outcome, callback

let deliveryMethod: Method =
    { Name = "pre-game market expectation against archived outcome"
      Version = 1
      Needs = 1 }

/// Archive accountability: did the result or drama sharply contradict pre-game implied probability?
let expectationDelivery (game: ArchivedGame) (population: ArchivedGame list) : Outcome =
    match subjectForGame game, game.ImpliedHomeWinProb with
    | None, _ -> Unavailable "the match could not be identified"
    | _, None -> NotApplicable "no pre-game implied probability was archived for this match"
    | Some(m, h, a), Some homeProb ->
        let favTeam, dogTeam, favProb, dogWon =
            if homeProb >= 0.5 then
                game.Home, game.Away, homeProb, game.AwayScore > game.HomeScore
            else
                game.Away, game.Home, 1.0 - homeProb, game.HomeScore > game.AwayScore

        let probPct = int (round (favProb * 100.0))
        let marketDatum =
            Reported(
                sprintf "Pre-game market implied %s at %d%% to win" favTeam probPct,
                favProb,
                game.Seen
            )
        let resultDatum =
            Reported(
                sprintf "Final score: %s %d, %s %d" game.Home game.HomeScore game.Away game.AwayScore,
                float (game.HomeScore - game.AwayScore),
                game.Seen
            )

        let peers = population |> List.filter (fun p -> norm p.Sport = norm game.Sport && p.Id <> game.Id)
        let peerPeaks = peers |> List.choose (fun p -> p.DramaPeak)

        if dogWon && favProb >= 0.62 then
            let altVariance =
                { Explanation = "single-game shooting or finishing variance"
                  Test = Untested }
            let altLineup =
                { Explanation = "late lineup availability after the line was captured"
                  Test = Untested }

            conclude
                deliveryMethod
                1
                { Subjects = (m, [ h; a ])
                  Claim =
                    Inferred(
                        sprintf "%s flipped a game the market had leaned cleanly toward %s" dogTeam favTeam,
                        sprintf "%s won despite %s carrying a %d%% pre-game implied share" dogTeam favTeam probPct,
                        altVariance,
                        [ altLineup ]
                    )
                  Facts = (marketDatum, [ resultDatum ])
                  Window = WithinMatch game.Date
                  Limits = [ "Compares closing market expectation with the final score only; shot quality is untested here." ] }
        else
            match game.DramaPeak with
            | Some peak when favProb <= 0.56 && peerPeaks.Length >= 10 ->
                let med = median peerPeaks
                if peak < med * 0.55 then
                    let dramaDatum =
                        Reported(
                            sprintf "Archived drama peak was %.0f against a %.0f league median" peak med,
                            peak,
                            game.Seen
                        )
                    let altRun =
                        { Explanation = "an early burst that settled the game before the stretch"
                          Test = StillPossible dramaDatum }

                    conclude
                        deliveryMethod
                        peerPeaks.Length
                        { Subjects = (m, [ h; a ])
                          Claim =
                            Inferred(
                                sprintf "Priced like a toss-up, this one never found real late tension"
                            , sprintf "Pre-game odds stayed near even (%d%%) while drama stayed well below the archived median" probPct
                            , altRun
                            , []
                            )
                          Facts = (marketDatum, [ dramaDatum; resultDatum ])
                          Window = WithinMatch game.Date
                          Limits = [ sprintf "Drama median computed from %d archived %s games." peerPeaks.Length game.League ] }
                else
                    NothingNotable "result and drama broadly tracked pre-game expectation"
            | _ ->
                NothingNotable "result fell within ordinary pre-game market expectation"

/// Running beat notebook: scan one team's recent archived games (min 5) for repeatable patterns and test tonight against them.
let beatNotebook (teamName: string) (game: ArchivedGame) (archive: ArchivedGame list) : BeatThread list =
    let teamNorm = norm teamName

    let involves (g: ArchivedGame) =
        norm g.Sport = norm game.Sport && (norm g.Home = teamNorm || norm g.Away = teamNorm)

    let marginFor (g: ArchivedGame) =
        if norm g.Home = teamNorm then g.HomeScore - g.AwayScore else g.AwayScore - g.HomeScore

    let isHomeFor (g: ArchivedGame) = norm g.Home = teamNorm

    let priors =
        archive
        |> List.filter (fun p -> p.Id <> game.Id && p.Date < game.Date && involves p)
        |> List.sortBy (fun p -> p.Date)

    if priors.Length < 5 then
        []
    else
        let span = dateRangeLabel priors
        let asOfStr = (oldestSeen priors game.Seen).FetchedAt
        let tonightMargin = marginFor game
        let tonightHome = isHomeFor game

        let threads = ResizeArray<BeatThread>()

        // Thread 1: Home vs. road divergence (when archive holds at least 3 home and 3 road games)
        let homeGames = priors |> List.filter isHomeFor
        let roadGames = priors |> List.filter (isHomeFor >> not)

        if homeGames.Length >= 3 && roadGames.Length >= 3 then
            let avgHome = homeGames |> List.averageBy (marginFor >> float)
            let avgRoad = roadGames |> List.averageBy (marginFor >> float)

            if avgHome - avgRoad >= 5.0 then
                let verdict =
                    if tonightHome && tonightMargin > 0 then Confirmed
                    elif not tonightHome && tonightMargin < 0 then Confirmed
                    elif not tonightHome && tonightMargin > 0 then Broken
                    elif tonightHome && tonightMargin < 0 then Broken
                    else LeftOpen

                let summary =
                    match verdict, tonightHome with
                    | Broken, false ->
                        sprintf "%s had been a different side away from home, which makes taking this one on the road stand out" teamName
                    | Broken, true ->
                        sprintf "%s had protected home floor cleanly since %s, making a slip here a break in pattern" teamName (List.head priors).Date
                    | Confirmed, false ->
                        sprintf "Road games have kept pulling %s backward across the archived run" teamName
                    | _ ->
                        sprintf "%s continues to play with a clear home-venue edge across the archived run" teamName

                threads.Add
                    { Team = teamName
                      Topic = "Home and road split"
                      Summary = summary
                      Verdict = verdict
                      Sample = priors.Length
                      Window = span
                      AsOf = asOfStr }

        // Thread 2: Recent margin shift via `Change.shift` (requires at least 8 prior games: >= 4 before, 4 recent)
        if priors.Length >= 8 then
            let splitAt = priors.Length - 4
            let series =
                priors
                |> List.mapi (fun i p ->
                    { At = float i
                      Value = float (marginFor p)
                      Seen = p.Seen })

            match subject Team teamName ByProviderId { Provider = "field_archive"; Id = teamNorm } [] with
            | Some teamSubj ->
                let changeRule: Change.Rule =
                    { Method = { Name = "recent team margin drift"; Version = 1; Needs = 4 }
                      Move = 4.5
                      Say = fun v -> sprintf "%+.1f" v }

                let shiftOutcome =
                    Change.shift
                        changeRule
                        { Scope = { About = (teamSubj, []); Measure = "scoring margin"; Window = Named(LastNGames priors.Length) }
                          Series = series
                          Pivot = float splitAt }

                match shiftOutcome with
                | Found _ ->
                    let earlierAvg = priors.[0 .. splitAt - 1] |> List.averageBy (marginFor >> float)
                    let recentAvg = priors.[splitAt ..] |> List.averageBy (marginFor >> float)
                    let rising = recentAvg > earlierAvg

                    let verdict =
                        if rising && tonightMargin > 0 then Confirmed
                        elif not rising && tonightMargin < 0 then Confirmed
                        elif rising && tonightMargin < 0 then Broken
                        elif not rising && tonightMargin > 0 then Broken
                        else LeftOpen

                    let summary =
                        match rising, verdict with
                        | true, Confirmed -> sprintf "%s's recent climb in scoring margin held up again tonight" teamName
                        | true, Broken -> sprintf "A stretch where %s had been pulling away from opponents stalled tonight" teamName
                        | false, Broken -> sprintf "%s snapped a recent slide in scoring margin that had followed them through the archive" teamName
                        | _ -> sprintf "%s's recent fade in scoring margin carried straight into tonight" teamName

                    threads.Add
                        { Team = teamName
                          Topic = "Recent form drift"
                          Summary = summary
                          Verdict = verdict
                          Sample = priors.Length
                          Window = span
                          AsOf = asOfStr }
                | _ -> ()
            | None -> ()

        // Thread 3: close games by final margin (basketball within 6, football within 7, else 1). Only the margin is read, so a sentence here never says how a game finished; a draw is "not won", never "lost".
        let closeThreshold =
            match norm game.Sport with
            | "nba" | "wnba" | "cbb" -> 6
            | "nfl" | "cfb" -> 7
            | _ -> 1

        let closePriors = priors |> List.filter (fun p -> abs (marginFor p) <= closeThreshold)

        if closePriors.Length >= 4 then
            let closeWins = closePriors |> List.filter (fun p -> marginFor p > 0) |> List.length
            let closeLosses = closePriors |> List.filter (fun p -> marginFor p < 0) |> List.length
            let tonightClose = abs tonightMargin <= closeThreshold

            if closeWins >= closePriors.Length - 1 then
                let verdict =
                    if not tonightClose then LeftOpen
                    elif tonightMargin > 0 then Confirmed
                    else Broken

                threads.Add
                    { Team = teamName
                      Topic = "Close wins"
                      Summary =
                        match verdict with
                        | Broken -> sprintf "%s had been winning close games across the archive but did not win this one" teamName
                        | Confirmed -> sprintf "%s won another close game" teamName
                        | LeftOpen -> sprintf "%s has built a habit of winning close games across the archive" teamName
                      Verdict = verdict
                      Sample = closePriors.Length
                      Window = span
                      AsOf = asOfStr }
            elif closeLosses >= closePriors.Length - 1 then
                let verdict =
                    if not tonightClose then LeftOpen
                    elif tonightMargin > 0 then Broken
                    else Confirmed

                threads.Add
                    { Team = teamName
                      Topic = "Close losses"
                      Summary =
                        match verdict with
                        | Broken -> sprintf "%s had been losing close games across the archive before winning this one" teamName
                        | Confirmed -> sprintf "%s again failed to win a close game, extending an archived pattern" teamName
                        | LeftOpen -> sprintf "Close games have repeatedly gone against %s in the archive" teamName
                      Verdict = verdict
                      Sample = closePriors.Length
                      Window = span
                      AsOf = asOfStr }

        threads |> Seq.truncate 3 |> Seq.toList

// --- 2. nimble & well-spoken editorial shaping -------------------------------

/// Classify a game's narrative pacing from linescores, rematch flip, market surprise, and drama peak.
let classifyShape (game: ArchivedGame) (rematchFlipped: bool) (marketUpset: bool) (threads: BeatThread list) : StoryShape =
    let hasSecondHalfSurge =
        if game.HomeLinescores.Length >= 4 && game.AwayLinescores.Length >= 4 then
            let h1 = game.HomeLinescores.[0] + game.HomeLinescores.[1]
            let a1 = game.AwayLinescores.[0] + game.AwayLinescores.[1]
            let h2 = game.HomeLinescores.[2..] |> List.sum
            let a2 = game.AwayLinescores.[2..] |> List.sum
            let swing = abs ((h2 - a2) - (h1 - a1))
            swing >= 14
        else
            false

    let drama = defaultArg game.DramaPeak 0.0
    let margin = abs (game.HomeScore - game.AwayScore)
    let brokenThread = threads |> List.exists (fun t -> t.Verdict = Broken)

    if marketUpset && drama >= 65.0 then LateHeist
    elif rematchFlipped then RematchFlip
    elif hasSecondHalfSurge then SecondHalfSeparation
    elif brokenThread && margin <= 6 then QuietCrack
    elif margin >= 15 && drama < 35.0 then WireToWire
    // A level final score is nobody's hold (owner, 2026-12-31: a label for drawn matches). It takes only the default's place: every label above still wins.
    elif margin = 0 then LevelFinish
    else RoutineHold

/// Rewrite any `Intelligence.Finding` (including `DismissalSwing` and `PlayerRun`) into nimble, clickable clauses
/// that keep the strict receipt attached to every clause while avoiding dry ledger wording.
let traceableOfFinding (finding: Finding) : TraceableClause list =
    let receipt = receiptOfFinding finding
    let ev = evidenceOf finding

    let leadText =
        match ev.Claim with
        | Measured s -> sentence s
        | Inferred(s, _, _, _) -> sentence s

    let leadClause =
        { Id = "c1"
          Text = leadText
          Role = Lead
          Receipt = receipt }

    // Keep at most ONE supporting fact sentence that adds crisp concrete detail without overflowing the numeral budget.
    let bestFact =
        (fst ev.Facts :: snd ev.Facts)
        |> List.map datumStatement
        |> List.tryFind (fun s -> s <> "" && countNumerals s <= 2)

    let evidenceClauses =
        match bestFact with
        | Some factText when norm factText <> norm leadText ->
            [ { Id = "c2"
                Text = sentence factText
                Role = Evidence
                Receipt = receipt } ]
        | _ -> []

    // Turn the single sharpest open alternative into a natural editorial caveat instead of listing every disclaimer.
    let openCaveat =
        receipt.Alternatives
        |> List.tryFind (fun a -> a.Status = "still possible" || a.Status = "untested")

    let caveatClauses =
        match openCaveat with
        | Some alt ->
            let caveatText =
                match alt.Evidence with
                | Some why when countNumerals why <= 1 ->
                    sprintf "The open question is %s — %s" (alt.Explanation.TrimEnd('.')) (sentence why)
                | _ ->
                    sprintf "That reading still leaves room for %s." (alt.Explanation.TrimEnd('.'))

            [ { Id = sprintf "c%d" (2 + evidenceClauses.Length)
                Text = caveatText
                Role = Caveat
                Receipt = receipt } ]
        | None -> []

    leadClause :: evidenceClauses @ caveatClauses

/// Prune and budget numerals across clauses so no clause exceeds 1 numeral when possible, and the whole brief stays concise.
let private enforceNumeralBudget (maxTotalNumerals: int) (clauses: TraceableClause list) : TraceableClause list =
    let folder (kept: TraceableClause list, used: int) (c: TraceableClause) =
        let n = countNumerals c.Text
        if List.isEmpty kept then
            // Always preserve the lead clause.
            ([ c ], used + n)
        elif used + n <= maxTotalNumerals then
            (kept @ [ c ], used + n)
        else
            (kept, used)

    clauses |> List.fold folder ([], 0) |> fst

/// Build a nimble, well-spoken, click-for-claim `TraceableBrief` from the archived game, archive population, and any extra findings.
let compose
    (game: ArchivedGame)
    (archive: ArchivedGame list)
    (extraFindings: Finding list)
    : TraceableBrief =
    let outlier = archiveOutlier game archive
    let rematch, callback = rematchMemory game archive
    let delivery = expectationDelivery game archive
    let homeThreads = beatNotebook game.Home game archive
    let awayThreads = beatNotebook game.Away game archive
    let threads = homeThreads @ awayThreads

    let rematchFlipped =
        match rematch with
        | Found f ->
            match (evidenceOf f).Claim with
            | Measured s -> s.Contains "turned the earlier script"
            | _ -> false
        | _ -> false

    let marketUpset =
        match delivery with
        | Found f ->
            match (evidenceOf f).Claim with
            | Inferred(s, _, _, _) -> s.Contains "flipped a game"
            | _ -> false
        | _ -> false

    let shape = classifyShape game rematchFlipped marketUpset threads

    let peers = archive |> List.filter (fun p -> norm p.Sport = norm game.Sport)
    let archiveSpan =
        sprintf "%d archived %s games (%s)" (max 1 peers.Length) game.League (dateRangeLabel (game :: peers))

    // Angle selector: rank the sharpest editorial angle first (broken beat thread > delivery upset > rematch > outlier > extra finding).
    let brokenThread = threads |> List.tryFind (fun t -> t.Verdict = Broken)
    let confirmedThread = threads |> List.tryFind (fun t -> t.Verdict = Confirmed)

    let clauses = ResizeArray<TraceableClause>()
    let mutable idx = 1
    let nextId () =
        let id = sprintf "c%d" idx
        idx <- idx + 1
        id

    let addFindingLead (f: Finding) (role: ClauseRole) =
        let r = receiptOfFinding f
        let lead =
            match (evidenceOf f).Claim with
            | Measured s -> sentence s
            | Inferred(s, _, _, _) -> sentence s

        clauses.Add
            { Id = nextId ()
              Text = lead
              Role = role
              Receipt = r }

        // If inferred, weave ONE natural caveat clause from the sharpest open alternative.
        match r.Alternatives |> List.tryFind (fun a -> a.Status <> "ruled out") with
        | Some alt ->
            clauses.Add
                { Id = nextId ()
                  Text = sprintf "Still worth weighing: %s." (alt.Explanation.TrimEnd('.'))
                  Role = Caveat
                  Receipt = r }
        | None -> ()

    let addThreadClause (t: BeatThread) (role: ClauseRole) =
        let r: ClaimReceipt =
            { ClaimKind = MeasuredClaim
              Standing = sprintf "Tracked across %d archived %s games." t.Sample game.League
              MethodName = "team archive beat notebook"
              MethodVersion = 1
              Sample = t.Sample
              Window = t.Window
              Facts =
                [ { Statement = sprintf "%s — %s (%s)" t.Topic t.Summary (verdictLabel t.Verdict)
                    Sources = [ game.Seen ] } ]
              Alternatives = []
              AsOf = t.AsOf
              Limits = [ sprintf "Based strictly on %d archived games (%s)." t.Sample t.Window ] }

        clauses.Add
            { Id = nextId ()
              Text = sentence t.Summary
              Role = role
              Receipt = r }

    // 1. Choose ONE primary lead angle.
    match brokenThread, delivery, rematch, outlier, extraFindings with
    | Some bt, _, _, _, _ -> addThreadClause bt Lead
    | None, Found f, _, _, _ -> addFindingLead f Lead
    | None, _, Found f, _, _ -> addFindingLead f Lead
    | None, _, _, Found f, _ -> addFindingLead f Lead
    | None, _, _, _, f :: _ -> addFindingLead f Lead
    | None, _, _, _, [] ->
        let fallbackText =
            match winnerAndLoser game with
            | Some(w, l, _) -> sprintf "%s took care of %s without breaking from the season's ordinary pattern." w l
            | None -> sprintf "%s and %s finished level without an archived outlier to separate them." game.Home game.Away

        let fallbackReceipt: ClaimReceipt =
            { ClaimKind = MeasuredClaim
              Standing = "Measured from the game result; no archive outlier or shift cleared the bar."
              MethodName = "archive editorial check"
              MethodVersion = 1
              Sample = max 1 peers.Length
              Window = archiveSpan
              Facts =
                [ { Statement = sprintf "Final score: %s %d, %s %d" game.Home game.HomeScore game.Away game.AwayScore
                    Sources = [ game.Seen ] } ]
              Alternatives = []
              AsOf = game.Seen.FetchedAt
              Limits = [ "No archive outlier, upset, or team shift cleared the reporting threshold." ] }

        clauses.Add
            { Id = nextId ()
              Text = fallbackText
              Role = Lead
              Receipt = fallbackReceipt }

    // 2. Add ONE beat-writer callback to FIELD's own prior brief if available (rematch first, else team prior brief).
    let teamCallbacks =
        [ game.Home; game.Away ]
        |> List.choose (fun teamName ->
            let tNorm = norm teamName
            archive
            |> List.filter (fun p ->
                p.Id <> game.Id
                && p.Date < game.Date
                && norm p.Sport = norm game.Sport
                && not (sameMatchup game p)
                && (norm p.Home = tNorm || norm p.Away = tNorm))
            |> List.sortByDescending (fun p -> p.Date)
            |> List.truncate 3
            |> List.tryPick (fun p ->
                p.PriorBrief
                |> Option.filter (fun b -> b.Text.Trim() <> "")
                |> Option.map (fun b ->
                    let opp = if norm p.Home = tNorm then p.Away else p.Home
                    { Team = teamName
                      GameId = b.GameId
                      Date = p.Date
                      Opponent = opp
                      BriefType = b.BriefType
                      Text = firstSentence b.Text
                      Source = b.Source })))

    match callback, teamCallbacks with
    | Some cb, _ when cb.Text.Trim() <> "" ->
        let snippet = firstSentence cb.Text
        let cbReceipt: ClaimReceipt =
            { ClaimKind = MeasuredClaim
              Standing = "Quoted directly from FIELD's own archived brief."
              MethodName = "prior brief callback"
              MethodVersion = 1
              Sample = 1
              Window = cb.Date
              Facts =
                [ { Statement = sprintf "Archived %s (%s): \"%s\"" cb.BriefType cb.Date snippet
                    Sources = [ cb.Source ] } ]
              Alternatives = []
              AsOf = cb.Source.FetchedAt
              Limits = [ "Reflects FIELD's stored brief from that earlier meeting." ] }

        clauses.Add
            { Id = nextId ()
              Text = sprintf "When FIELD covered their meeting on %s, the note was simple: \"%s\"" cb.Date snippet
              Role = Callback
              Receipt = cbReceipt }
    | _, tcb :: _ ->
        let possessiveName = if tcb.Team.EndsWith("s", System.StringComparison.OrdinalIgnoreCase) then tcb.Team + "'" else tcb.Team + "'s"
        let cbReceipt: ClaimReceipt =
            { ClaimKind = MeasuredClaim
              Standing = "Quoted directly from FIELD's own archived brief on that team's prior game."
              MethodName = "team prior brief callback"
              MethodVersion = 1
              Sample = 1
              Window = tcb.Date
              Facts =
                [ { Statement = sprintf "Archived %s for %s v %s (%s): \"%s\"" tcb.BriefType tcb.Team tcb.Opponent tcb.Date tcb.Text
                    Sources = [ tcb.Source ] } ]
              Alternatives = []
              AsOf = tcb.Source.FetchedAt
              Limits = [ "Reflects FIELD's stored brief from that team's previous archived match." ] }

        clauses.Add
            { Id = nextId ()
              Text = sprintf "In %s previous outing against %s on %s, FIELD noted: \"%s\"" possessiveName tcb.Opponent tcb.Date tcb.Text
              Role = Callback
              Receipt = cbReceipt }
    | _ -> ()

    // 3. Add at most ONE secondary supporting finding or confirmed thread (never a ledger dump).
    if clauses.Count < 3 then
        match rematch, outlier, confirmedThread with
        | Found f, _, _ when brokenThread.IsSome || marketUpset -> addFindingLead f Evidence
        | _, Found f, _ when brokenThread.IsSome || marketUpset || rematchFlipped -> addFindingLead f Evidence
        | _, _, Some ct when brokenThread.IsNone -> addThreadClause ct BeatThreadRole
        | _ -> ()

    let budgeted = clauses |> Seq.toList |> enforceNumeralBudget 3

    { Shape = shape
      ShapeLabel = shapeLabel shape
      ArchiveWindow = archiveSpan
      Clauses = budgeted
      Threads = threads
      Callback = callback
      TeamCallbacks = teamCallbacks
      ActorMemory = [] }

/// True when every clause in the brief respects the <= 1 numeral per sentence rule (`Prose.fs`).
let perClauseNumeralOk (clauses: TraceableClause list) : bool =
    clauses |> List.forall (fun c -> countNumerals c.Text <= 1)

let processMethod: Method =
    { Name = "r2 shot quality against final score"
      Version = 1
      Needs = 10 }

/// The relay's rule (src/shot-figures.js `disagreesWithScore`, soccer) for when a shot count is worth stating: the side with more shots is not ahead,
/// has at least twice the other's, and has at least 10. A count is worded only then; this module keeps no bar of its own.
let private soccerShotCountWorthStating (aShots: int, aScore: int) (bShots: int, bScore: int) : bool =
    let (moreShots, moreScore), (lessShots, lessScore) =
        if aShots >= bShots then (aShots, aScore), (bShots, bScore) else (bShots, bScore), (aShots, aScore)

    moreShots >= 10 && moreShots >= 2 * lessShots && moreScore <= lessScore

/// xG gap (loser minus winner) at which the finding fires on xG, on xG BSD measured for every counted shot.
let private processXgGapBar = 0.75

/// Process vs. scoreboard: flags when the winning side trailed sharply in shot quality (xG), or on shots alone where the relay's rule says a count is worth
/// stating and the side with more shots also had at least as much xG (or xG cannot be used). Always `Inferred`, with finishing/goalkeeping variance named
/// as an open alternative. Mirrors field-relay-nba `analyzeSoccerProcessFromR2` (the relay serves it as `analyses.process`).
let processVsScoreboard (game: ArchivedGame) (snap: ProcessSnapshot) : Outcome =
    let totalShots = snap.HomeShots + snap.AwayShots

    match subjectForGame game with
    | None -> Unavailable "the archived game could not be named"
    | Some(m, h, a) ->
        if totalShots < processMethod.Needs then
            Insufficient(totalShots, processMethod.Needs)
        elif game.HomeScore = game.AwayScore then
            NothingNotable "match finished level"
        else
            let homeWon = game.HomeScore > game.AwayScore
            let winner, loser = if homeWon then game.Home, game.Away else game.Away, game.Home
            let winShots, loseShots = if homeWon then snap.HomeShots, snap.AwayShots else snap.AwayShots, snap.HomeShots
            let winScore, loseScore = if homeWon then game.HomeScore, game.AwayScore else game.AwayScore, game.HomeScore
            let winShare = float winShots / float totalShots

            // xG is used only when every counted shot carries a number BSD measured (an estimated own goal is not a counted shot).
            let xgGap =
                match snap.UnreliableXgShots, snap.HomeXg, snap.AwayXg with
                | 0, Some hxg, Some axg ->
                    let winXg, loseXg = if homeWon then hxg, axg else axg, hxg
                    Some(loseXg - winXg, loseXg, winXg)
                | _ -> None

            let countsStated = soccerShotCountWorthStating (winShots, winScore) (loseShots, loseScore)
            let count = if countsStated then sprintf " (%d shots to %d)" loseShots winShots else ""

            // Shots fire alone only where xG cannot be used, or the side with more shots also had at least as much xG.
            let shareTrigger =
                countsStated && (match xgGap with Some(gap, _, _) -> gap >= 0.0 | None -> true)

            let xgFact (gap: float, loseXg: float, winXg: float) =
                if gap > 0.0 then
                    sprintf "%s out-created %s by %.2f to %.2f xG%s" loser winner loseXg winXg count
                else
                    sprintf "xG was level at %.2f each%s" loseXg count

            let shareFact =
                sprintf "%s took %d of the match's %d shots while %s took %d" loser loseShots totalShots winner winShots

            let aligned = NothingNotable "final result broadly aligned with archived shot balance"

            let concluded (first: string) (rest: string list) (claimText: string) : Outcome =
                let datum text = Reported(text, winShare, snap.Seen)
                let scoreDatum =
                    Reported(
                        sprintf "Final score: %s %d, %s %d" game.Home game.HomeScore game.Away game.AwayScore,
                        float (game.HomeScore - game.AwayScore),
                        game.Seen
                    )
                let altFinish = { Explanation = "single-match finishing or goalkeeping variance"; Test = Untested }
                let altState = { Explanation = "game-state effects after taking an early lead"; Test = Untested }

                conclude
                    processMethod
                    totalShots
                    { Subjects = (m, [ h; a ])
                      Claim = Inferred(claimText, first, altFinish, [ altState ])
                      Facts = (datum first, (rest |> List.map datum) @ [ scoreDatum ])
                      Window = WithinMatch game.Date
                      Limits =
                        [ sprintf "Measured across %d archived shots, own goals and shootout kicks left out." totalShots ]
                        @ (if snap.UnreliableXgShots > 0 then
                               [ sprintf "xG is not used: %d of those shots carry an xG that BSD marks as estimated or does not give." snap.UnreliableXgShots ]
                           else
                               []) }

            let onXg = sprintf "%s took the points even though %s carried the better of the chances" winner loser
            let onShots = sprintf "%s took the points on the smaller share of the shots" winner

            match xgGap, shareTrigger with
            | Some((gap, _, _) as xg), true -> concluded (xgFact xg) [ shareFact ] (if gap >= processXgGapBar then onXg else onShots)
            | Some((gap, _, _) as xg), false when gap >= processXgGapBar -> concluded (xgFact xg) [] onXg
            | None, true -> concluded shareFact [] onShots
            | _ -> aligned

/// Render the full paragraph text of a `TraceableBrief`.
let paragraphText (brief: TraceableBrief) : string =
    brief.Clauses |> List.map (fun c -> c.Text) |> String.concat " "

/// Nimble, numeral-budgeted editorial summary for a player's archived run (contrast to a stat-by-stat ledger).
let nimblePlayerBrief
    (playerName: string)
    (teamName: string)
    (appearances: int)
    (bookings: int)
    (dismissals: int)
    (suspended: int)
    (sinceDate: string)
    (recentMoved: bool)
    (source: SourceRef)
    : TraceableClause list =
    let receipt: ClaimReceipt =
        { ClaimKind = MeasuredClaim
          Standing = "Measured from confirmed archived lineups and match events."
          MethodName = "nimble player run"
          MethodVersion = 1
          Sample = appearances
          Window = sprintf "since %s" sinceDate
          Facts =
            [ { Statement = sprintf "%s appeared %d times for %s since %s (%d bookings, %d dismissals, %d suspended)" playerName appearances teamName sinceDate bookings dismissals suspended
                Sources = [ source ] } ]
          Alternatives = []
          AsOf = source.FetchedAt
          Limits = [ "Counts confirmed lineups reaching full time in the archive." ] }

    let lead =
        if dismissals >= 2 && suspended > 0 then
            sprintf "Discipline has been the recurring cost of keeping %s in %s's side — two dismissals have already cost them %d matches since %s." playerName teamName suspended sinceDate
        elif bookings * 2 >= max 1 appearances then
            sprintf "%s has lived near the referee's notebook for %s, collecting a booking in roughly half of their outings since %s." playerName teamName sinceDate
        else
            sprintf "%s has been a steady presence in %s's rotation since %s without a discipline flare-up." playerName teamName sinceDate

    let second =
        if recentMoved then
            "The last five appearances broke from that earlier baseline."
        else
            "Nothing in the last five outings suggests that habit has shifted."

    [ { Id = "p1"; Text = lead; Role = Lead; Receipt = receipt }
      { Id = "p2"; Text = second; Role = Evidence; Receipt = receipt } ]
