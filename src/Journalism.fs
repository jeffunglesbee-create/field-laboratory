module Journalism

// The J-layer types: who answered, when a fact is true, and what a draft may be
// judged against.
//
// THREE DEFECTS THIS MODULE IS BUILT AROUND, ALL OBSERVED
//
// 1. THE MODEL FIELD RECORDS CONFIGURATION, NOT OUTCOME.
//
//    The relay's LLM topology: a request goes to `field-claude-proxy` with an
//    Anthropic Messages body. Gemini 3.1 Flash-Lite is the PRIMARY and is chosen
//    by the proxy; the body's `model` field names the FALLBACK
//    (`claude-haiku-4-5-20251001`). Which model actually answered comes back in
//    the `X-FIELD-Model` response header.
//
//    `field-relay-nba/src/index.js` never reads `X-FIELD-Model`. Searched
//    2026-08-15: the header appears in scripts, in CLAUDE.md and in CC-CMDs, and
//    nowhere in the worker source. The `model` column stored on every brief is
//    therefore a per-call-site constant — verified in the archive, where it
//    partitions perfectly by writer path (game_recap+cron always Haiku,
//    pre_game+cron always Gemini, backfill always Gemini) and never varies
//    within a path, which per-request fallback would.
//
//    So `AnsweringModel` is UNCONSTRUCTIBLE from stored data, and `ProxySilent`
//    is not a defensive case — it is the state of every archived row.
//
// 2. THE FALLBACK BRANCH HAS NEVER RUN.
//
//    Six of six sampled calls answered from Gemini with `X-FIELD-Gemini-Error`
//    empty. The Haiku path is shipped, depended upon, and unexercised. A stub
//    generator is the only way to reach it, which is the whole argument for
//    modelling generation as a function rather than a call site.
//
// 3. A NUMBER WITHOUT A TIME IS NOT A FACT.
//
//    `FIELD_PROSE_STYLE` forbids bare numbers, and the relay's Dim 8 measures
//    compliance — but nothing has ever counted the violations across the corpus.
//    `Fact` carries a MANDATORY `TimeWindow`, so "23.2 points" cannot be
//    constructed without saying when it was true.
//
// WHAT IS AND IS NOT GUARANTEED
//
//   GUARANTEED. A configured model name cannot be reported as the answering one.
//   A draft cannot be judged against a context that did not generate it. A fact
//   cannot exist without a time window. docs/JOURNALISM-PROOF.md compiles all of
//   these as build failures.
//
//   NOT GUARANTEED. Whether the prose is any good. That is the voice judge and no
//   type reaches it.

open System.Text.RegularExpressions

// --- brief types -------------------------------------------------------------

/// The brief types production actually writes.
///
/// `Unmodelled` follows `Desk.Sport`'s precedent rather than the closed 12-case
/// union first sketched: the relay adds brief types without asking, and a closed
/// union would mean laboratory silently mis-decoding one. The cases below are
/// the ones OBSERVED in `/quality/report` on 2026-08-15 — nine, not the twelve
/// the plan guessed at. Writing three imaginary cases to reach a number would be
/// the invention this repository exists to catch.
type BriefType =
    | GameRecap
    | PreGame
    | GameBrief
    | Slate
    | NightOwl
    | MlbGame
    | EplMatch
    | NarrativeContext
    | Compound
    /// ADDED 2026-08-29. Not in the 2026-08-15 observation, and 59 rows of it
    /// were captured over 2026-08-23..29 -- the type production writes while a
    /// game is in progress, which is what the desk renders as GAME_LIVE.
    | GameLive
    /// ADDED 2026-08-29. One row in the same window, written by BracketDO.
    | BracketDelta
    /// ADDED 2026-12-18. A `pre_game` row the relay's KV sweep overwrote with the same
    /// game's recap (text, score and hash), relabelled by the relay on the owner's
    /// "Relabel": 1,468 rows dated 2026-07-19..12-17 (field-relay-nba
    /// `docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md`, "Earlier days").
    /// Observed in production 2026-12-18 (1,468 rows in `field-archive`). It is NOT
    /// `PreGame`: its text is an after-play recap.
    | PreGameOverwritten
    | Unmodelled of raw: string

/// THE registry. Adding a case without adding it here does not compile.
let briefTypeName (t: BriefType) : string =
    match t with
    | GameRecap -> "game_recap"
    | PreGame -> "pre_game"
    | GameBrief -> "game_brief"
    | Slate -> "slate"
    | NightOwl -> "night_owl"
    | MlbGame -> "mlb_game"
    | EplMatch -> "epl_match"
    | NarrativeContext -> "narrative_context"
    | Compound -> "compound"
    | GameLive -> "game_live"
    | BracketDelta -> "bracket_delta"
    | PreGameOverwritten -> "pre_game_overwritten"
    | Unmodelled raw -> raw

let briefTypeOfString (raw: string) : BriefType =
    match raw with
    | "game_recap" -> GameRecap
    | "pre_game" -> PreGame
    | "game_brief" -> GameBrief
    | "slate" -> Slate
    | "night_owl" -> NightOwl
    | "mlb_game" -> MlbGame
    | "epl_match" -> EplMatch
    | "narrative_context" -> NarrativeContext
    | "compound" -> Compound
    | "game_live" -> GameLive
    | "bracket_delta" -> BracketDelta
    | "pre_game_overwritten" -> PreGameOverwritten
    | other -> Unmodelled other

/// WHICH PHASE OF A GAME A BRIEF DESCRIBES.
///
/// Added 2026-08-29, from a measurement rather than a guess. On the untruncated
/// 2026-08-23..29 capture, 199 final games carry both a before/during brief and
/// an after one -- and every one of the 199 carries EXACTLY ONE after-brief. So
/// "on a finished game, show the after-brief" is total and has no tie to break.
///
/// This is not an ordering key, and the measurement is why. Ordering by
/// `updated_at` picks the after-brief 0 times out of 199: a `game_live` row is
/// rewritten in place on every cron tick while the game runs, so its
/// last-written time runs past the recap's and stays there. `created_at` gets
/// 190 and payload order 188. A timestamp cannot answer this question; the
/// brief's own type already does.
type BriefPhase =
    /// Written before or during play. Its scoreline is a snapshot, not a result.
    | DuringPlay
    /// Written after the final whistle.
    | AfterPlay
    /// Not about one game's phase at all -- a slate, a bracket delta, a
    /// standing narrative. Never selected against a game's state.
    | NotPhased

/// ONLY THE THREE TYPES THE MEASUREMENT COVERED ARE PHASED.
///
/// `mlb_game` and `night_owl` look like obvious AfterPlay types and are not
/// classified, because on the 2026-08-23..29 capture neither carries a
/// `game_id` that joins to a game row at all -- they never reach this
/// selection, and assigning them a phase would be a guess dressed as a fact.
/// `game_brief` appears 9 times on final games and its prose does not separate
/// cleanly, so it stays unphased too.
///
/// NotPhased is the safe answer, not the ignorant one: an unphased brief is
/// neither preferred nor demoted, so behaviour for those types is exactly what
/// it is today. Widening this needs the same thing that produced the three
/// below -- a count, on a corpus that is not truncated.
let briefPhase (t: BriefType) : BriefPhase =
    match t with
    | PreGame | GameLive -> DuringPlay
    | GameRecap -> AfterPlay
    | GameBrief | NightOwl | MlbGame | EplMatch
    | Slate | NarrativeContext | Compound | BracketDelta -> NotPhased
    // Not `AfterPlay`, though its text is a recap's: the 199-game measurement above
    // found every final game carries EXACTLY ONE after-brief, and the selection in
    // `Desk.fs` relies on it. A second one would make "prefer the after-brief" a
    // tie to break. Not `DuringPlay` either: the text reports a finished game.
    | PreGameOverwritten -> NotPhased
    // An unrecognised type is not guessed into a phase. It stays selectable by
    // payload order and never displaces a brief whose phase is known.
    | Unmodelled _ -> NotPhased

let isModelled (t: BriefType) =
    match t with
    | Unmodelled _ -> false
    | _ -> true

// --- who answered ------------------------------------------------------------

/// What the request body's `model` field names.
///
/// Under this topology that is the FALLBACK, not the primary. The name is
/// deliberate: `model` reads like "the model used" and is not.
type FallbackModel = private FallbackModel of string

/// Which model actually produced the text.
///
/// Private, and the only constructor reads the `X-FIELD-Model` response header.
/// There is deliberately no way to build one from a stored `model` column,
/// because that column is a configuration constant.
type AnsweringModel = private AnsweringModel of string

let fallbackModel (nameInRequestBody: string) : FallbackModel = FallbackModel nameInRequestBody

/// The ONLY constructor. Takes the header by name so a call site cannot pass the
/// stored `model` column by accident and have it type-check.
let answeringModelFromHeader (xFieldModel: string) : AnsweringModel option =
    let trimmed = xFieldModel.Trim()
    if trimmed = "" then None else Some(AnsweringModel trimmed)

let fallbackName (FallbackModel n) = n
let answeringName (AnsweringModel n) = n

/// What can be known about who answered.
type Answered =
    /// The header named a model and it is usable.
    | By of AnsweringModel
    /// No `X-FIELD-Model` came back, or nothing read it. Provenance is absent —
    /// NOT "the fallback answered", and not "the primary answered".
    | ProxySilent
    /// Gemini failed and something other than the model we named answered.
    | Unexpected of FallbackModel * AnsweringModel
    /// A header arrived that cannot be used as provenance.
    | Unusable of AnsweringModel * detail: string

/// Decide provenance from what the proxy returned.
///
/// `geminiError` is `X-FIELD-Gemini-Error`: present means the primary failed and
/// the fallback should have run.
let answeredFrom
    (declaredFallback: FallbackModel)
    (xFieldModel: string option)
    (geminiError: string option)
    : Answered =
    match xFieldModel |> Option.bind answeringModelFromHeader with
    // The production case. No provenance header is read anywhere, so this is
    // what every archived brief actually is.
    | None -> ProxySilent
    | Some answering ->
        let named = answeringName answering
        if named.Contains " " then
            Unusable(answering, "provenance header is not a model id")
        else
            match geminiError with
            // Primary answered. Nothing to reconcile.
            | None -> By answering
            // Primary failed, so the fallback branch ran. It must be the model we
            // named — anything else is the proxy substituting silently.
            | Some _ ->
                if named = fallbackName declaredFallback then By answering
                else Unexpected(declaredFallback, answering)

/// Did the fallback branch actually run, and was it the model we asked for?
///
/// Deliberately total and deliberately NOT a bool: "we cannot tell" is a third
/// answer and collapsing it into `false` is the defect in item 1 above.
let fallbackRan (declaredFallback: FallbackModel) (a: Answered) : bool option =
    match a with
    | ProxySilent -> None
    | Unusable _ -> None
    | By m -> Some(answeringName m = fallbackName declaredFallback)
    | Unexpected _ -> Some false

// --- when a fact is true -----------------------------------------------------

/// The temporal anchors `FIELD_PROSE_STYLE` accepts, taken from the relay's own
/// Dim 8 `TEMPORAL_RE` rather than invented here.
type TimeWindow =
    | Tonight
    | ThisSeason
    | ThisSeries
    | ThisPostseason
    | ThisYear
    | OnTheYear
    | PerGame
    | Career
    | InThePlayoffs
    | InGame of number: int
    | InYear of year: int
    | SinceYear of year: int
    | LastNGames of games: int

/// THE registry, following `Desk.sportMeta` and `briefTypeName`. Adding a
/// `TimeWindow` case without naming it here does not compile, and the label is
/// the phrase `FIELD_PROSE_STYLE` accepts — so a consumer can render the window
/// back into prose rather than inventing wording for it.
let windowLabel (w: TimeWindow) : string =
    match w with
    | Tonight -> "tonight"
    | ThisSeason -> "this season"
    | ThisSeries -> "this series"
    | ThisPostseason -> "this postseason"
    | ThisYear -> "this year"
    | OnTheYear -> "on the year"
    | PerGame -> "per game"
    | Career -> "career"
    | InThePlayoffs -> "in the playoffs"
    | InGame n -> sprintf "in game %d" n
    | InYear y -> sprintf "in %d" y
    | SinceYear y -> sprintf "since %d" y
    | LastNGames n -> sprintf "last %d games" n

/// A number that means something, because it says when it was true.
///
/// Private, with a mandatory window. `{ Text = "23.2 points" }` is not a `Fact`
/// and cannot be made into one by leaving a field off.
type Fact = private { Claim: string; Window: TimeWindow }

let fact (claim: string) (window: TimeWindow) : Fact = { Claim = claim; Window = window }
let claimOf (f: Fact) = f.Claim
let windowOf (f: Fact) = f.Window

// --- the relay's Dim 8, reproduced -------------------------------------------
//
// Copied from `field-relay-nba/src/journalism-quality.js` `_temporalPrecision`.
// Note the sentence split here is `.filter(Boolean)` — NON-EMPTY — while
// `scoreProse` a few functions away filters `s.length > 3`. Two different
// tokenisations in one file. Reproduced rather than reconciled, because the
// agreement check below is worthless if this quietly computes something tidier.

// The relay writes the last alternative as `\+\/\-`. Fable emits regexes with
// the `u` flag, under which `\-` outside a character class is an invalid escape
// and the module fails to load at all. `\+/-` matches the identical three
// characters — the deviation is in the ESCAPING, not the language, and it is
// forced. Every other character is verbatim, and the corpus agreement check
// against the untouched JS original is what keeps that honest.
let private STAT_RE =
    Regex(@"\d+\.?\d*\s*(ppg|apg|rpg|pts?|points?|rebounds?|assists?|goals?|saves?|era|ops|mph|yards?|rbi|%|\+/-)",
          RegexOptions.IgnoreCase)

let private TEMPORAL_RE =
    Regex(@"\b(this series|this season|this postseason|in game \d|game \d|in \d{4}|since \d{4}|last \d+ games?|per game|on the year|this year|career|tonight|in the playoffs?|in these playoffs?)\b",
          RegexOptions.IgnoreCase)

let private dim8Sentences (text: string) =
    text.Split([| '.'; '!'; '?' |])
    |> Array.map (fun s -> s.Trim())
    |> Array.filter (fun s -> s <> "")

/// Sentences carrying a stat, and how many of those are time-anchored.
let anchoring (text: string) : int * int =
    let mutable stat = 0
    let mutable anchored = 0
    for s in dim8Sentences text do
        if STAT_RE.IsMatch s then
            stat <- stat + 1
            if TEMPORAL_RE.IsMatch s then anchored <- anchored + 1
    stat, anchored

/// Dim 8, weight 20. Returns the relay's neutral 10 when no sentence carries a
/// stat — an absence of stats is not an absence of anchoring.
let temporalPrecision (text: string) : int =
    let stat, anchored = anchoring text
    if stat = 0 then 10
    else int (System.Math.Round(float anchored / float stat * 20.0))

/// Sentences that carry a stat and no time window — the violations
/// `FIELD_PROSE_STYLE` forbids and nothing has counted.
let unanchoredStatSentences (text: string) : string list =
    dim8Sentences text
    |> Array.filter (fun s -> STAT_RE.IsMatch s && not (TEMPORAL_RE.IsMatch s))
    |> List.ofArray

// --- cross-sport contamination -----------------------------------------------
//
// A brief for one sport that names ANOTHER sport's league, or a metric that only
// exists there, is not commentary — it is a fact the desk should refuse to
// render as true. Observed on EPL, 2026-08-22, a `game_live` brief for Everton v
// Crystal Palace:
//
//   "Everton maintains a 107.7 DRTG, best in the NBA, despite playing soccer
//    tonight."
//
// DRTG (Defensive Rating, points allowed per 100 possessions) is a basketball
// metric; the NBA is a basketball league; the game is association football. The
// model even flags its own confusion ("despite playing soccer tonight") and the
// existing verdicts all pass: the scoreline "2-0" checks out, the one stat
// sentence carries a time window. Nothing was looking at whether the brief was
// about the right sport at all. This is that check.
//
// Grounded, not invented. The tokens are the non-soccer league labels the desk's
// own `Desk.Sport` registry already carries (MLB, WNBA, AFL, NFL, CFL) plus the
// two North-American majors the borrowed vocabulary comes from (NBA, NHL) and the
// basketball-only rating metrics (DRTG, ORTG). A soccer recap has no legitimate
// reason to name any of them, so a match is contamination, not a false positive.
let private soccerForeignTokens =
    [ "NBA"; "NHL"; "NFL"; "MLB"; "WNBA"; "AFL"; "CFL"; "DRTG"; "ORTG" ]

/// Foreign-sport tokens the brief names, given whether the game is association
/// football. Word-boundary matched, so "MLB" does not fire on "MLS" and a league
/// acronym is never caught inside a longer word.
///
/// Only the soccer direction is modelled, because it is the one observed. The
/// inverse — a soccer league named in a basketball or baseball brief — is a real
/// possibility, but writing it before seeing it would be exactly the invention
/// this module refuses elsewhere. It is added when a brief exhibits it, following
/// `BriefType.Unmodelled` and `Sport.Unrecognised`.
let crossSportTokens (isSoccer: bool) (text: string) : string list =
    if not isSoccer then []
    else
        soccerForeignTokens
        |> List.filter (fun tok ->
            Regex.IsMatch(text, @"\b" + Regex.Escape tok + @"\b", RegexOptions.IgnoreCase))

// --- generation --------------------------------------------------------------

/// What a brief is about. Private so a prompt cannot be re-pointed after it is
/// built.
type BriefContext = private { Kind: BriefType; Subject: string }

let briefContext (kind: BriefType) (subject: string) : BriefContext =
    { Kind = kind; Subject = subject }

let contextKind (c: BriefContext) = c.Kind
let contextSubject (c: BriefContext) = c.Subject

/// A prompt, carrying the context that produced it.
type Prompt = private { Instruction: string; Context: BriefContext }

let prompt (context: BriefContext) (instruction: string) : Prompt =
    { Instruction = instruction; Context = context }

let instructionOf (p: Prompt) = p.Instruction
let promptContext (p: Prompt) = p.Context

/// Generated text, carrying the prompt that produced it AND the provenance of
/// the model that wrote it.
///
/// Both are attached at construction. A draft that has lost track of either is
/// not representable, which is what makes "judge this draft against that context"
/// a compile error rather than a review comment.
type Draft = private { Body: string; Source: Prompt; Provenance: Answered }

let draft (source: Prompt) (provenance: Answered) (body: string) : Draft =
    { Body = body; Source = source; Provenance = provenance }

let bodyOf (d: Draft) = d.Body
let draftPrompt (d: Draft) = d.Source
let provenanceOf (d: Draft) = d.Provenance

type GenerationFailure =
    /// Primary failed AND the fallback failed. Must not be representable as a
    /// successful draft, which is why the generator returns a Result.
    | BothPathsFailed of primary: string * fallback: string
    | NoResponse of detail: string
    | EmptyBody

type Generator = Prompt -> Async<Result<Draft, GenerationFailure>>

/// A recorded proxy response — the three things the real call comes back with.
///
/// This is what a Phase 4 capture will hold. It exists now so the generator has
/// something to answer from that is not a live call.
type ProxyResponse =
    { Body: string
      XFieldModel: string option
      XFieldGeminiError: string option }

/// The ONLY implementation of `Generator` in this repository.
///
/// It answers from a recorded response. Laboratory makes no model call, holds no
/// credential that could spend tokens, and produces no model output — see
/// docs/JLAYER-PLAN.md, "What laboratory will not do".
///
/// It exists because the alternative is worse. Until now the fallback acceptance
/// test called `answeredFrom` directly, which tested the provenance rule while
/// leaving `Generator` an unimplemented type abbreviation — and I twice claimed
/// in writing that "Phase 3 already ships a stub Generator" when it did not.
/// A type with no implementation cannot be gotten wrong, and cannot be right
/// either.
///
/// The failure branch is the point. When the primary errored and no body came
/// back, both paths are gone and that MUST NOT be expressible as a `Draft` —
/// `Result` is what forces the caller to say which happened.
let stubGenerator (declaredFallback: FallbackModel) (response: ProxyResponse) : Generator =
    fun p ->
        async {
            let answered =
                answeredFrom declaredFallback response.XFieldModel response.XFieldGeminiError

            match response.Body, response.XFieldGeminiError with
            // Primary failed AND nothing usable came back.
            | "", Some e -> return Error(BothPathsFailed(e, "fallback returned no body"))
            | "", None -> return Error EmptyBody
            | body, _ -> return Ok(draft p answered body)
        }

// `Generator` stays ASYNC because real generation is. There is deliberately no
// F# helper here that converts it to a promise for the benefit of a test:
// `Async.StartAsPromise` does not exist in real .NET F#, and this project is
// compiled by `dotnet build` as well as Fable, so such a helper would only
// build half the time. `scripts/journalism-check.mjs` drives it through Fable's
// own `startAsPromise` runtime function instead — the same approach already
// used for `ofArray` in `weather-burst-check.mjs`.
//
// Simplifying `Generator` to a synchronous function would have made the test
// easier and the type a worse description of the thing.

// --- judging -----------------------------------------------------------------

type Verdict =
    | Held
    | Failed of reason: string
    | Unreadable

/// Judge a draft against a context.
///
/// The context argument is not decoration: `judge` requires the draft to have
/// been generated FROM the context it is judged against. Passing a different one
/// returns `Unreadable` rather than a verdict, because a verdict about the wrong
/// subject is worse than no verdict.
let judge (against: BriefContext) (d: Draft) : Verdict =
    if promptContext (draftPrompt d) <> against then
        Unreadable
    elif bodyOf d = "" then
        Failed "empty draft"
    else
        match unanchoredStatSentences (bodyOf d) with
        | [] -> Held
        | violations -> Failed(sprintf "%d stat sentence(s) with no time window" (List.length violations))
