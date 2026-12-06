module Forecast

open Units

// THE RECORD, WITH MODELLED ROWS IN IT — Phase 1 of
// docs/CC-CMD-2026-09-11-epl-forecaster-phase1.md.
//
// Provenance is a CASE, not a rendering convention. A forecast cannot exist in
// this type without saying where it came from, and "there isn't one" is a case
// too, carrying its reason. `NoForecast` was the dominant state under the
// market-implied phasing — roughly 370 of 380 fixtures — and the phases were
// swapped on 2026-10-03 precisely because a model needs no price to exist.
//
// WHAT THE SUBSTRATE ACTUALLY SERVES, probed 2026-10-03 from a runner because
// the sandbox reaches neither *.workers.dev nor fantasy.premierleague.com:
//
//   /espn-standings/soccer/eng.1/standings   20 entries, all nine stat keys,
//                                            `deductions` present on all 20
//   /fpl/fixtures                            380 fixtures, 38 gameweeks, 50 finished
//   /fpl/bootstrap-static                    20 teams; its own table is ZEROED
//                                            (played/points 0 on every club) and
//                                            strength_overall_home takes three
//                                            distinct values across 20 clubs
//
// So the standings are the only source of strength, and FPL is the only source
// of fixtures. The join between them is the load-bearing fact and it is not
// free: by name it is 13 of 20, through the relay's own matcher 12 of 20, by
// ABBREVIATION 18 of 20 — failing on exactly the two Manchester clubs
// (ESPN MNC/MAN against FPL MCI/MUN). That is why `TableRow` carries an
// abbreviation and why the caller must assert a complete join rather than
// let unmatched clubs quietly produce nothing.

/// Why there is no forecast. The four the CC-CMD requires, and no catch-all:
/// a fifth situation must be named here rather than folded into an existing
/// case, because "we have no price" and "we did not look" are different claims.
type NoForecastReason =
    /// The fixture is further out than any book has priced.
    | BeyondOddsHorizon
    /// Within the horizon, but no price was published for this fixture.
    | NoOddsForFixture
    /// FPL carries the fixture with `event: null` — EPL rearranges constantly
    /// for cup and European ties. MEASURED 2026-10-03: zero of 380 fixtures are
    /// in this state today, so the case is modelled and cannot yet be
    /// demonstrated from live data.
    | FixtureUnscheduled
    /// A source this fixture needs did not answer, or answered with nothing in
    /// it. `/soccer-fbref/epl.json` is the standing example: HTTP 200, valid
    /// envelope, `teams: {}`.
    | SubstrateUnreachable
    /// A UEFA knockout match the two-leg rule does not price: a final (one match,
    /// usually neutral ground; the rule's verdict covered two-legged ties and
    /// reported the three finals apart), or a pair of tables that is not the
    /// finished league phase (`uefa-knockout-leg-v1` prices the frozen
    /// end-of-league-phase table and nothing else).
    | KnockoutTie
    /// One or both clubs have played fewer than the model's minimum league-phase
    /// matches (`K = 3` for the 2026-11-28 UEFA replication rule).
    | FewerThanMinMatches of minRequired: int

/// A number WE produced, carrying the method that produced it. `Method` is not
/// decoration: `ModelRevised` below can only be honest if a row records which
/// model wrote it.
type ModelledForecast =
    { Market: Market.ThreeWay
      Method: string }

/// PROVENANCE IN THE TYPE. A consumer that handles only `MarketImplied` does
/// not compile — FS0025 is an error in this project, not a warning. See
/// docs/FORECAST-PROOF.md.
type Forecast =
    | MarketImplied of Market.ThreeWay
    | Modelled of ModelledForecast
    | NoForecast of NoForecastReason

/// One club's line in the standings payload, under ESPN's own stat names.
/// `PointsFor`/`PointsAgainst` are goals for and against — ESPN's generic names
/// for a soccer table, confirmed against Arsenal's stats block.
type TableRow =
    { Team: string
      Abbrev: string
      Played: int
      Points: int
      GoalsFor: int
      GoalsAgainst: int
      /// CARRIED, NOT ASSUMED ZERO. Points deductions are real in the EPL.
      /// UNSETTLED: all 20 clubs read 0 on 2026-10-03, so whether ESPN's
      /// `points` is already net of a deduction cannot be decided from the
      /// payload. `deductionsUnsettled` below makes a non-zero value refuse
      /// rather than silently pick one reading.
      Deductions: int }

// ── the model ─────────────────────────────────────────────────────────────
//
// SIMPLE, AND NAMED, because the CC-CMD requires a later reader to be able to
// tell a model revision from a reality change. Points, goal difference and
// goals scored per game, plus home advantage. No xG: `/soccer-fbref/epl.json`
// has been empty since 2026-06-23.
//
// `table-v2`, 2026-11-09. THE THREE CONSTANTS ARE FITTED, and that is stated
// rather than hidden: by maximum likelihood on last season's 330 forecasts
// (2025-26, both clubs on five or more games), rounded to two decimals and not
// tuned since, and shipped because a rule fixed before any 2024-25 model number
// said so (outbox/cc-session-2026-11-09-fit-c.md). They are home +0.42, a
// logistic scale of 1.14, and ONE draw share of 0.27 for every match: draws were
// as common where `table-v1` saw a wide gap as a narrow one, so the gap-dependent
// share it declared had no evidence under it. `table-v1` was four declared
// priors, and on last season it scored a Brier above a uniform guess's with
// home-win probabilities about 2.4 times too steep.
//
// WHAT THE FIT DOES NOT SHOW. This season's first 50 qualifying matches beat
// `table-v1` and do not beat the base rate (z +0.32); 50 is too few to say whether
// the numbers are calibrated there. The ratings still carry no early-season
// shrinkage.
//
// `METHOD` carries the version so a row written under these constants is
// distinguishable from a row written under earlier ones.

// NOT `[<Literal>]`. Fable INLINES a literal at every use site and emits no
// export for it, so `import { METHOD }` failed at run time with "does not
// provide an export named 'METHOD'" while the F# compiled clean and the suite
// passed — the value is only missing at the JS boundary.
let METHOD_TAG = "table-v2"

/// The record's full statement of the model. `table-v2`'s is the statement the
/// fit's own output prints on its last line (outbox/forecast-fit-c-2026-11-09.txt),
/// byte for byte, and the Suite pins it. The tag is the part a card can afford to
/// print; the formula stays where it is checked rather than being re-parsed out
/// of this sentence at render time.
let METHOD = METHOD_TAG + ": ppg + 0.25*gdpg + 0.10*gfpg, home +0.42, scale 1.14, draw 0.27 for every match"

let private HOME_ADVANTAGE = 0.42
let private DRAW_SHARE = 0.27
let private SCALE = 1.14

/// True when a club carries a deduction, which this model cannot yet handle
/// honestly. Surfaces the question the day it matters instead of guessing.
let deductionsUnsettled (rows: TableRow list) =
    rows |> List.filter (fun r -> r.Deductions <> 0) |> List.map (fun r -> r.Team)

/// A club's strength, or `None` when it has played nothing to judge it on.
let rating (r: TableRow) : float option =
    if r.Played <= 0 then None
    else
        let n = float r.Played
        Some (float r.Points / n
              + 0.25 * (float (r.GoalsFor - r.GoalsAgainst) / n)
              + 0.10 * (float r.GoalsFor / n))

/// A three-way probability for one fixture, or the reason there is none.
///
/// The draw share is ONE NUMBER, the same for a level fixture and a mismatch.
/// That is `table-v2`'s finding and not a shortcut: last season draws were as
/// common where `table-v1` saw a wide gap (26%) as a narrow one (25%), so a share
/// that falls with the gap had nothing under it. What stays true of the three-way
/// type is the other half of its reason to exist: folding the draw into the away
/// side is the defect `Market.threeWay` was written to remove.
///
/// `Market.threeWay` is the guard, not a formality — it refuses to construct
/// unless the three sum to 1 within SUM_EPS, so a normalisation slip here
/// becomes `SubstrateUnreachable` rather than a plausible wrong number.
let private threeWayFrom (h: float) (a: float) : Forecast =
    let d = h - a + HOME_ADVANTAGE
    let pDraw = DRAW_SHARE
    let pHome = (1.0 - pDraw) * (1.0 / (1.0 + exp (-d / SCALE)))
    let pAway = 1.0 - pDraw - pHome
    match Market.threeWay (pHome * 1.0<prob>) (pDraw * 1.0<prob>) (pAway * 1.0<prob>) with
    | Some m -> Modelled { Market = m; Method = METHOD }
    | None -> NoForecast SubstrateUnreachable

/// Two clubs already joined to table rows: the model's answer, or the refusal
/// when either has played nothing. Whether the FIXTURE is scheduled is the
/// caller's fact, not this function's: `forecastFor` takes it from FPL's
/// gameweek, and a card takes it from being on a day's slate.
let private joined (home: TableRow) (away: TableRow) : Forecast =
    match rating home, rating away with
    | Some rh, Some ra -> threeWayFrom rh ra
    | _ -> NoForecast SubstrateUnreachable

/// The whole per-fixture decision, with every refusal named.
///
/// `event` is FPL's gameweek: `None` is the `event: null` the CC-CMD requires a
/// reason for. A club missing from the table is `SubstrateUnreachable` and NOT
/// `FixtureUnscheduled` — the fixture is scheduled; our join failed. Those are
/// different facts and the abbreviation join fails on two real clubs, so this
/// distinction decides whether a reader goes looking at FPL or at the matcher.
let forecastFor (event: int option) (home: TableRow option) (away: TableRow option) : Forecast =
    match event with
    | None -> NoForecast FixtureUnscheduled
    | Some _ ->
        match home, away with
        | Some h, Some a -> joined h a
        | _ -> NoForecast SubstrateUnreachable

/// The card's entry point: a fixture that is on a day's slate is scheduled by
/// construction, so there is no gameweek to ask FPL for, and inventing one to
/// satisfy `forecastFor`'s signature would be a number nobody observed. Same
/// model, same guard — `joined` is the one path both callers take.
///
/// `None` is the model declining (a club that has played nothing, or the
/// `Market.threeWay` sum guard refusing). It is spelled out case by case so a
/// fourth `Forecast` case would not compile here.
let modelOf (home: TableRow) (away: TableRow) : ModelledForecast option =
    match joined home away with
    | Modelled m -> Some m
    | MarketImplied _ -> None
    | NoForecast _ -> None

// ── the UEFA league-phase model ───────────────────────────────────────────
//
// `uefa-table-v1`, 2026-11-28 (docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md,
// Replication 2026-11-28). Permitted by Look 1 VERDICT: BUILD (run 46110744155,
// independently verified in `acc610ba`). Exact frozen constants from the
// pre-registered rule (`outbox/forecast-replicate-uefa-2026-11-28.mjs`):
// home +1.34, scale 1.97, draw 0.18 for every eligible match, K = 3 minimum
// league-phase matches played by both clubs. Applies to league-phase matches
// (UEFA Champions League, UEFA Europa League, UEFA Europa Conference League) and,
// since 2026-12-06, to the legs of two-legged knockout ties.
//
// KNOCKOUT LEGS: `uefa-knockout-leg-v1` (`outbox/forecast-knockout-leg-prereg-2026-12-06.mjs`,
// RULE block sha256 fd66e808027063aeced9f031f407d3b8e3370f74fd0cc4d1d11856c1f15204c9,
// committed alone as 38a97ae2) gated ONE candidate, this model on each club's frozen
// end-of-league-phase table, against the base rate on the 90-minute score of 132 legs
// of 2025-26. Look 1 said CONTINUE TO LOOK 2; Look 2 (pooled with 2024-25) said
// BUILD: `outbox/uefa-knockout-leg-look2-result-2026-12-06.json`. The constants are the
// same; only the input table's meaning changed, so the line carries its own method
// statement (`UEFA_KNOCKOUT_METHOD`) while the tag stays `uefa-table-v1`.

let UEFA_METHOD_TAG = "uefa-table-v1"

let UEFA_METHOD =
    UEFA_METHOD_TAG
    + ": ppg + 0.25*gdpg + 0.10*gfpg, home +1.34, scale 1.97, draw 0.18 for every match, K=3 (2026-11-28 replication)"

/// The statement a knockout-leg row carries. It starts with the same tag as
/// `UEFA_METHOD` and says what is different: the input is the end-of-league-phase
/// table, and the line is the 90-minute result of THIS leg, not who advances.
let UEFA_KNOCKOUT_METHOD =
    UEFA_METHOD_TAG
    + ": knockout leg, 90 minutes of this leg only, frozen end-of-league-phase table, ppg + 0.25*gdpg + 0.10*gfpg, home +1.34, scale 1.97, draw 0.18 (uefa-knockout-leg-v1, 2026-12-06)"

let UEFA_MIN_PLAYED = 3

let private UEFA_HOME_ADVANTAGE = 1.34
let private UEFA_DRAW_SHARE = 0.18
let private UEFA_SCALE = 1.97

let private uefaThreeWayFrom (methodText: string) (h: float) (a: float) : Forecast =
    let d = h - a + UEFA_HOME_ADVANTAGE
    let pDraw = UEFA_DRAW_SHARE
    let pHome = (1.0 - pDraw) * (1.0 / (1.0 + exp (-d / UEFA_SCALE)))
    let pAway = 1.0 - pDraw - pHome
    match Market.threeWay (pHome * 1.0<prob>) (pDraw * 1.0<prob>) (pAway * 1.0<prob>) with
    | Some m -> Modelled { Market = m; Method = methodText }
    | None -> NoForecast SubstrateUnreachable

/// Where a UEFA match sits, as far as the card can tell. The card decides it
/// (`CardForecast.decide`); the model only prices what it is told is priceable.
type UefaStage =
    /// A league-phase match: priced from the live table, `UEFA_METHOD`.
    | LeaguePhase
    /// One leg of a two-legged knockout tie: priced from the FINISHED league-phase
    /// table, `UEFA_KNOCKOUT_METHOD`.
    | KnockoutLeg
    /// A final, which the pre-registered rule did not cover.
    | KnockoutFinal

/// The whole per-fixture UEFA decision, with every refusal named.
let uefaForecastFor (stage: UefaStage) (home: TableRow option) (away: TableRow option) : Forecast =
    match stage with
    | KnockoutFinal -> NoForecast KnockoutTie
    | LeaguePhase | KnockoutLeg ->
        let methodText = if stage = KnockoutLeg then UEFA_KNOCKOUT_METHOD else UEFA_METHOD
        match home, away with
        | Some h, Some a ->
            if h.Played < UEFA_MIN_PLAYED || a.Played < UEFA_MIN_PLAYED then
                NoForecast(FewerThanMinMatches UEFA_MIN_PLAYED)
            else
                match rating h, rating a with
                | Some rh, Some ra -> uefaThreeWayFrom methodText rh ra
                | _ -> NoForecast SubstrateUnreachable
        | _ -> NoForecast SubstrateUnreachable

/// The UEFA card's entry point for a stage: two clubs already joined to their
/// competition's table, each with at least `UEFA_MIN_PLAYED` matches played.
let uefaModelAt (stage: UefaStage) (home: TableRow) (away: TableRow) : ModelledForecast option =
    match uefaForecastFor stage (Some home) (Some away) with
    | Modelled m -> Some m
    | MarketImplied _ -> None
    | NoForecast _ -> None

// ── the boundary the JS writer calls across ───────────────────────────────
//
// OPTIONS DO NOT CROSS THE FABLE BOUNDARY CLEANLY, and faking one from JS would
// put a provenance decision in JavaScript — which is the whole thing the union
// exists to prevent. So the refusals are exported as values and the caller
// picks one; every `Forecast` in the store was still constructed here.
//
// `scripts/forecast-run.mjs` imports these rather than reimplementing the
// maths. A second copy of the model in JS would drift from the one the suite
// proves, and the number written to the store would then be about the copy.

/// Build a `TableRow` from primitives. JS cannot construct an F# record.
let makeRow team abbrev played points goalsFor goalsAgainst deductions : TableRow =
    { Team = team; Abbrev = abbrev; Played = played
      Points = points; GoalsFor = goalsFor; GoalsAgainst = goalsAgainst
      Deductions = deductions }

/// FPL carries this fixture with `event: null`.
let unscheduled : Forecast = NoForecast FixtureUnscheduled

/// One or both clubs did not join to a standings row. The fixture is
/// scheduled; our join failed, and those are different facts.
let unjoined : Forecast = NoForecast SubstrateUnreachable

/// The ordinary path: a scheduled fixture with both clubs joined.
let forecastOf (event: int) (home: TableRow) (away: TableRow) : Forecast =
    forecastFor (Some event) (Some home) (Some away)

/// The three-way as a plain triple, for a writer that has to serialise it.
/// Returns an empty array for anything that is not a priced forecast, so a
/// `NoForecast` cannot be written as three zeroes.
///
/// AN ARRAY, NOT AN F# LIST, and that is a boundary fact rather than taste.
/// Fable compiles `float list` to a linked-list object with no `length`, so
/// `t.length === 3` in the JS writer read `undefined` and every priced fixture
/// printed as three dashes beside a `Modelled` provenance. The STORED values
/// were correct throughout — the writer serialises through its own reader, not
/// through this — so the defect was confined to the printed table. `float[]`
/// compiles to a real JS array.
let triple (f: Forecast) : float[] =
    match f with
    | MarketImplied m | Modelled { Market = m } ->
        [| float (Market.threeWayHome m); float (Market.threeWayDraw m); float (Market.threeWayAway m) |]
    | NoForecast _ -> [||]

// ── the record ────────────────────────────────────────────────────────────

/// Why a number moved. `Unchanged` is FIRST-CLASS, for the same reason
/// `unmoved` is a state in the odds sentinel: "observed twice, the same" and
/// "observed once" rendered identically until `captured_at` separated them.
type DeltaCause =
    | ResultObserved of fixture: string
    | MarketMoved
    | FixtureScheduled
    | SubstrateGained
    | SubstrateLost
    /// OUR CODE CHANGED. The only moment this is knowable is write time; a
    /// number moving because reality moved and one moving because we changed
    /// the model are indistinguishable afterwards, permanently.
    | ModelRevised of note: string
    | Unchanged

/// One row of the append-only store.
type Observation =
    { Subject: string
      Forecast: Forecast
      ObservedAt: string }

/// THE FIRST RUN IS NOT `Unchanged`. There is either a prior row or explicitly
/// none, and the CC-CMD's done condition requires the difference to be visible.
/// A `DeltaCause` with no prior would have to lie in one direction or the other.
type DeltaOutcome =
    | NoPrior
    | Delta of DeltaCause

/// What happened between two observations, beyond the numbers themselves.
/// A diff of two probabilities cannot tell why they differ; these are the facts
/// that decide it, supplied by the caller that knows them.
type Context =
    { /// A fixture that finished between the two observations.
      ResultSince: string option
      /// Set when the code that produced `now` differs from the code that
      /// produced the prior row. Read from `Method`, never inferred.
      ModelNote: string option }

/// PRECEDENCE IS DECLARED, because several causes can be true at once and a
/// row carries one. Our own change outranks everything — if the model moved,
/// attributing the delta to reality is the error `ModelRevised` exists to stop.
/// A played match outranks a scheduling change, which outranks substrate
/// appearing or vanishing, which outranks a price moving.
let diff (prior: Observation option) (now: Observation) (ctx: Context) : DeltaOutcome =
    match prior with
    | None -> NoPrior
    | Some p ->
        match ctx.ModelNote with
        | Some note -> Delta (ModelRevised note)
        | None ->
            match ctx.ResultSince with
            | Some fx -> Delta (ResultObserved fx)
            | None ->
                match p.Forecast, now.Forecast with
                | NoForecast FixtureUnscheduled, Modelled _
                | NoForecast FixtureUnscheduled, MarketImplied _ -> Delta FixtureScheduled
                | NoForecast _, Modelled _
                | NoForecast _, MarketImplied _ -> Delta SubstrateGained
                | Modelled _, NoForecast _
                | MarketImplied _, NoForecast _ -> Delta SubstrateLost
                | a, b when a = b -> Delta Unchanged
                | _ -> Delta MarketMoved
