module Scoreboard

open Browser
open Browser.Types
open Desk
open Units

// One desk card. Island-sized on purpose: it owns a single mount point and
// touches nothing around it, per FIELD's Solid island rubric.
//
// Reactive state uses Solid's own primitives (`Solid.createSignal`,
// `Solid.createMemo` — note `Fable.Solid` declares `namespace global`, so there
// is deliberately no `open` for it). The markup is plain typed DOM from
// Fable.Browser.Dom rather than JSX: the JSX view layer needs Feliz.JSX.Solid,
// a 2022 beta, and one card does not justify moving the whole compilation to
// JSX mode for it.

let private el (tag: string) (className: string) (text: string) : HTMLElement =
    let node = document.createElement tag
    if className <> "" then node.className <- className
    if text <> "" then node.textContent <- text
    node

/// The scoreline, in the same order as the team names. Both come from
/// `presentByMatchup`, so they cannot drift apart — see the note there.
///
/// Takes the whole row rather than its sport, because an event's score line is
/// not built from the two side-columns. `Game` was already in scope here.
let private scoreText (g: Game) (state: GameState) =
    // `Desk.eventScoreText`, not a second copy: the rule for reading these two
    // columns belongs beside `matchupText`, which makes the same decision about
    // the other two.
    let event () = eventScoreText g.Note g.HomeScore
    let line h a =
        match presentByMatchup g.Sport h a with
        | Contest(first, second) -> sprintf "%d–%d" first second
        // The state's two integers are a home/away pair, and for an event they
        // are not one: golf's `away_score` is null and `home_score` belongs to
        // a single player. So they are dropped here and the line is built from
        // the row instead.
        | Event LeaderboardSnapshot -> event ()
    match state with
    | Scheduled ->
        // An event with no score yet is still "—", but a FINALIZED event whose
        // scores never reached `GameState` must not be: golf's `away_score` is
        // null, so `gameState` cannot produce `Final` for it and every golf row
        // arrives here.
        (match (sportMeta g.Sport).Matchup with
         | NotAContest _ -> event ()
         | _ -> "—")
    | InProgress(h, a) -> line h a
    | Final(h, a, _) -> line h a

/// The status line, with "has the start time passed" given rather than read, so a test can say which.
///
/// `Scheduled` is what `gameStateAt` answers for any row with no score, INCLUDING a match that kicked off an hour ago
/// (CC-CMD fact 1, 2026-11-11: a hand-made row of that shape, start 16:30Z and no score, read `Scheduled` at a fixed 17:15Z, 45 minutes in, in a scratch Fable
/// build driven in Playwright; the archive's own row for Man Utd v Aston Villa got its score at `finalized_at` 18:45:25Z, CC-CMD fact 3). So a
/// `Scheduled` row whose start time has passed says that, in the words of what is known: the start time passed and no score
/// was served. It does not say the match kicked off (a postponed fixture is also a row whose start time has passed), and it
/// is not `Scheduled <time>`, which reads as a promise about the future.
///
/// Every other status string is unchanged byte for byte. The 2026-11-21 forecast probe parses `^Scheduled (\S+)` on a card
/// that is `Scheduled` with its kickoff AHEAD, and that text does not move.
/// docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 4.
let statusTextWith (startTimePassed: bool) (g: Game) (state: GameState) =
    match (sportMeta g.Sport).Matchup with
    // Before the contest state machine, not after it: that machine reports
    // every event as `Scheduled`, so reading `state` first would render a
    // finished round as scheduled. See `Desk.eventStatusText`.
    | NotAContest _ -> eventStatusText g.FinalizedAt
    | _ ->
    match state with
    | Scheduled when startTimePassed -> "Start time passed, no score served"
    | Scheduled ->
        match g.RawStartTime, g.StartTime with
        | Some raw, Some parsed -> sprintf "Scheduled %s (parsed %s)" raw (parsed.ToString "HH:mm")
        | Some raw, None -> sprintf "Scheduled %s (UNPARSED)" raw
        | None, _ -> "Scheduled — no start time"
    | InProgress _ -> "In progress"
    | Final(_, _, true) -> "Final / OT"
    | Final(_, _, false) -> "Final"

let private statusText (g: Game) (state: GameState) = statusTextWith (startTimePassed g) g state

/// A decode failure in the arc field. Reportable in any game state: this says
/// the payload was broken, which is a fact about the data, not a drama score.
let private arcFault (err: string) =
    sprintf "ARC MALFORMED: %s" (err.Substring(0, min 60 err.Length))

/// Post-game only, enforced by the compiler.
///
/// This function cannot be called for a live game. It needs an `AmnestyZone`,
/// and `Desk.amnestyZone` yields one for `Final` and nothing else — so there is
/// no live-state call site, and there cannot accidentally become one. That is
/// ADR-002's Defense 4 requirement ("a dedicated function with no live-state
/// call site, not a shared live+post function with a runtime conditional")
/// expressed as a type rather than as a review checklist.
///
/// The arc *length* is a count of samples, not a score, so it is factual and
/// not gated. The peak is the composite number, so it goes through
/// `formatDramaPeak`, which is the only thing that can unseal it.
let private postGameDramaText (zone: AmnestyZone) (g: Game) =
    match g.DramaArc with
    | NotPresent -> ""
    | Malformed err -> arcFault err
    | Decoded arc ->
        match g.DramaPeak with
        | Some(Scored peak) -> sprintf "arc %d pts, peak %s" (arcLength arc) (formatDramaPeak zone peak)
        | Some NotScored | None -> sprintf "arc %d pts" (arcLength arc)

/// The 30-bar sparkline. Post-game only, for the same reason the peak is.
///
/// `barHeightStyle` needs an `AmnestyZone`, so this cannot be called for a live
/// game. Deleting the guard in `dramaText` would not leak a chart of a live
/// composite; it would stop compiling.
let private SPARK_BUCKETS = 30

let private renderSparkline (zone: AmnestyZone) (g: Game) : HTMLElement option =
    match g.DramaArc with
    | NotPresent | Malformed _ -> None
    | Decoded arc ->
        let bars = sparklineBars SPARK_BUCKETS arc
        if List.isEmpty bars then None
        else
            let wrap = el "div" "spark" ""
            let caption =
                match g.DramaPeak with
                | Some(Scored peak) -> sprintf "drama over time (peak %s)" (formatDramaPeak zone peak)
                | Some NotScored | None -> "drama over time"
            let row = el "div" "spark__row" ""
            // The chart is decorative on top of a caption that already states
            // the peak, so it is hidden from assistive tech rather than read out
            // as thirty unlabelled boxes.
            row.setAttribute ("aria-hidden", "true")
            for bar in bars do
                let b = el "div" "spark__bar" ""
                b.setAttribute ("style", barHeightStyle zone bar)
                row.appendChild b |> ignore
            wrap.appendChild row |> ignore
            wrap.appendChild (el "div" "spark__caption" caption) |> ignore
            // Named, never counted — and never silently clamped away. A sample
            // outside the stated 0-100 domain is upstream drift, and
            // `arcOutOfDomain` existed for a full day computing that answer with
            // nothing reading it: a value set without proof, which is exactly
            // what `unused-check` was written to find.
            match arcOutOfDomain arc with
            | [] -> ()
            | rogue ->
                let listed = rogue |> List.map string |> String.concat ", "
                wrap.appendChild (el "div" "spark__caption"
                                     (sprintf "outside the 0-100 domain: %s" listed)) |> ignore
            Some wrap

/// The drama slot, for whatever state the game is currently in.
///
/// Live and scheduled games get no drama number — not by a conditional that
/// could be flipped, but because this branch holds no `AmnestyZone` and so
/// literally cannot reach `postGameDramaText`. Deleting the guard does not
/// leak the number; it stops compiling.
let private dramaText (g: Game) (state: GameState) =
    match amnestyZone state with
    | Some zone -> postGameDramaText zone g
    | None ->
        match g.DramaArc with
        | Malformed err -> arcFault err
        | NotPresent
        | Decoded _ -> ""

let private priceText (o: Odds) =
    match o.MoneylineHome, o.MoneylineAway with
    | Some h, Some a -> sprintf "%+d / %+d" h a
    | _ -> "no moneyline"

/// The handicap and the total, with any shape anomaly stated rather than
/// smoothed over. Every branch here corresponds to a real modelled case; the
/// two "should not happen" ones say so on the card if they ever do.
let private linesText (o: Odds) =
    let spread =
        match spreadOf o with
        | None -> ""
        // "H" for the home handicap. Not sport-labelled (runline / spread /
        // handicap) because nothing in this repo evidences what FIELD calls
        // them per sport, and inventing a vocabulary is how the sport registry
        // got five disagreeing copies in production.
        | Some (Balanced h) -> sprintf " · H %+.1f" h
        | Some (Unbalanced(h, a)) -> sprintf " · SPREAD UNBALANCED (%+.1f / %+.1f)" h a
        // PICK'EM, stated rather than printed as "H +0.0". A zero handicap
        // reads on a card as a handicap of nothing, which is not what it means.
        | Some PickEm -> " · PICK'EM"
        // ONE SIDE ONLY. Named, because the alternative is a card showing half
        // a handicap as though it were a whole one.
        | Some (OneSidedSpread(Some h, None)) -> sprintf " · SPREAD HOME ONLY (%+.1f)" h
        | Some (OneSidedSpread(None, Some a)) -> sprintf " · SPREAD AWAY ONLY (%+.1f)" a
        | Some (OneSidedSpread(_, _)) -> " · SPREAD MALFORMED"
        // THE KEY WAS SERVED EMPTY. Not the same card as no spread at all
        // (which is the `None` above and prints nothing), because the relay
        // sending `{"home":null,"away":null}` is a fact about the relay.
        | Some EmptySpread -> " · SPREAD KEY EMPTY"
    let total =
        match totalOf o with
        | None -> ""
        | Some (OneLine line) -> sprintf " · O/U %.1f" line
        | Some (TwoNumbers(over, under)) -> sprintf " · TOTAL SPLIT (%.1f / %.1f)" over under
        | Some (OneSidedTotal(Some over, None)) -> sprintf " · TOTAL OVER ONLY (%.1f)" over
        | Some (OneSidedTotal(None, Some under)) -> sprintf " · TOTAL UNDER ONLY (%.1f)" under
        | Some (OneSidedTotal(_, _)) -> " · TOTAL MALFORMED"
        | Some EmptyTotal -> " · TOTAL KEY EMPTY"
    // THE PRICE BESIDE THE HANDICAP, and only where there IS a handicap: a
    // price with no line to price is not a market, and `NeitherPriced` is the
    // ordinary older shape (5 of 36 in the committed captures — corrected from
    // 6 on 2026-09-21: the sixth is the `{"home":null,"away":null}` row, which
    // is `EmptySpread` and reaches the branch above, not this one), not an
    // anomaly to shout about.
    let pricing =
        match spreadOf o, spreadPricingOf o with
        | None, _ -> ""
        // AN EMPTY KEY IS NOT A HANDICAP EITHER. `NeitherPriced` would print
        // nothing here anyway on today's data; this branch is what makes that
        // silence a decision rather than an accident of the observed shape.
        | Some EmptySpread, _ -> ""
        | Some _, BothPriced(h, a) -> sprintf " (%+.0f / %+.0f)" h a
        | Some _, NeitherPriced -> ""
        | Some _, OnlyOnePriced(_, _) -> " · SPREAD PRICED ONE SIDE"
    let agreement =
        match favouriteAgreement o with
        | Agrees
        | NotComparable -> ""
        | Disagrees(mlHome, spHome) ->
            sprintf " · FAVOURITE MISMATCH (ML says %s, handicap says %s)"
                (if mlHome then "home" else "away") (if spHome then "home" else "away")
    spread + pricing + total + agreement

/// The desk slot: the four editorial fields.
///
/// Every one of them is null in every game of every capture taken so far, so
/// this renders nothing on the committed data. It is built anyway because the
/// fields are real columns with documented meanings, and because a field that
/// only ever appears in production is exactly the kind that gets rendered wrong
/// the first time it does.
///
/// `crew` follows production's own pattern — conditional on the value being
/// present, never a placeholder. Its execution log notes crew is populated on
/// postseason objects (NBA Finals, Stanley Cup Final), which is why neither
/// capture here carries one.
///
/// ADR-002 CLEAN: the archive spec's own status records these as "factual game
/// results, scores, teams, dates, editorial notes". No score, no threshold, no
/// recommendation.
let private deskText (g: Game) =
    let parts =
        [ match g.Crew with
          | Some crew -> yield sprintf "crew: %s" crew
          | None -> ()
          match g.Note with
          | Some note -> yield note
          | None -> ()
          match g.LocalNote with
          | Some note -> yield sprintf "local: %s" note
          | None -> ()
          match g.Tags with
          | NotPresent -> ()
          // The tag values themselves, which is the whole content of the field.
          | Decoded tags when not (List.isEmpty tags) -> yield String.concat " · " tags
          | Decoded _ -> ()
          | Malformed err ->
              yield sprintf "TAGS MALFORMED: %s" (err.Substring(0, min 40 err.Length)) ]
    String.concat "  |  " parts

/// The Odds Story slot.
///
/// Factual market description only. ADR-002's Rule F permits anything "a
/// neutral data vendor could plausibly publish" — a bookmaker's price is the
/// textbook case — and this renders no threshold, no tier and no
/// recommendation, so it is nowhere near the composite-interest-score line the
/// drama gate exists to hold.
let private oddsText (g: Game) =
    match g.OpeningOdds, g.ClosingOdds with
    | Malformed err, _
    | _, Malformed err -> sprintf "ODDS MALFORMED: %s" (err.Substring(0, min 60 err.Length))
    | _ ->
        match oddsStory g.OpeningOdds g.ClosingOdds with
        | NoPrices -> "no odds"
        // One capture only, so there is no pair to compare — but the price still
        // states WHEN it was taken, the same context the NOT SEQUENCED line
        // carries. A bare moneyline with no timestamp reads as a live or settled
        // price; on a finished game it is a single pre-kickoff capture, and the
        // timestamp is what says so. No open/close label is claimed, because with
        // one snapshot there is no sequence to name.
        | SingleSnapshot o ->
            sprintf "%s ML %s%s (one snapshot, %s)"
                o.Source (priceText o) (linesText o) (defaultArg o.RawCapturedAt "?")
        // Stated on the card, not swallowed. The relay labels these open and
        // close; the timestamps say they are not.
        | NotASequence(o, c) ->
            sprintf "%s ML %s%s — open/close NOT SEQUENCED (%s vs %s)"
                o.Source (priceText c) (linesText c)
                (defaultArg o.RawCapturedAt "?") (defaultArg c.RawCapturedAt "?")
        | Unmoved c -> sprintf "%s ML %s%s (line unmoved)" c.Source (priceText c) (linesText c)
        | Moved(o, c, shift) ->
            sprintf "%s ML %s -> %s (home %+.1f pts implied)"
                c.Source (priceText o) (priceText c) (float shift * 100.0)

/// A node whose text is a function of the game's live state. Creating it also
/// wires the effect that keeps it current — the two cannot be separated, which
/// is the point.
///
/// The previous version created each node with its text baked in and then wired
/// an effect for the score only. That shipped a real bug: a game reaching Final
/// updated its score and kept rendering the word "Scheduled" beside it, because
/// nothing drove the status node. Same mechanism as the ambient-panel skeleton
/// overlap — under fine-grained rendering, anything the reactive system does not
/// explicitly own is simply never updated again.
let private stateNode (className: string) (testId: string) (compute: unit -> string) =
    let node = el "div" className (compute ())
    node.setAttribute("data-testid", testId)
    Solid.createEffect (fun () -> node.textContent <- compute ())
    node

/// A node whose text comes from the immutable game record. Safe to set once,
/// because there is no state it could fall behind.
/// The matchup line, with each side in its club's tint where that is honest.
///
/// BOTH SIDES OR NEITHER, and never one. A coloured name beside a plain one
/// reads as EMPHASIS — it says this team matters more — which is a claim the
/// desk is not making. The coverage probe measured zero one-sided rows on a real
/// slate anyway, because resolution is per league; this rule is here for the
/// case that measurement did not contain.
///
/// PAIRWISE, NOT GLOBAL. Two clubs sharing a colour only confuse a reader when
/// they appear together, and `Palette.distinguishable` asks exactly that. The
/// alternative — dropping a club from every matchup — cost roughly a hundred
/// clubs their colour permanently to fix collisions most of them never had.
///
/// `SingleLine` is never tinted: "BMW Championship · R4" has no two clubs, and
/// colouring either half would invent a rivalry.
let private teamsNode (game: Game) =
    let node = el "div" "desk-card__teams" ""
    node.setAttribute ("data-testid", "teams")
    // LEAGUE FIRST, SPORT AS THE FALLBACK — and this is not defensive coding.
    // `league` is NULL on exactly the dash-scheme MLS rows, which are the whole
    // top of the desk, while `sport` carries "MLS" on all of them. Keying on
    // `League` alone rendered every MLS card plain and looked like a data gap.
    // The coverage probe already handled this and the handling was not carried
    // across — the third time in this session that reading the right field in
    // one place and the wrong one in another has cost a measurement.
    let league =
        if game.League <> "" && game.League <> null then game.League
        else (sportMeta game.Sport).Label
    let plain (t: string) = node.appendChild (document.createTextNode t) |> ignore
    let side (name: string) (tint: Palette.Token option) =
        match tint with
        | None -> plain name
        | Some t ->
            let span = document.createElement "span"
            span.className <- "desk-card__team"
            span.textContent <- name
            // The tint escapes as a CSS value and nowhere else — the seal on
            // Palette.Token means this is the only shape a colour can take here.
            span.setAttribute ("style", sprintf "color:%s" (Palette.cssValue t))
            // The hex is on the node so a check can read what actually rendered
            // rather than trust that it did.
            span.setAttribute ("data-tint", Palette.cssValue t)
            node.appendChild span |> ignore
    match matchupParts game.Sport game.Home game.Away with
    | SingleLine text -> plain text
    | TwoSides(first, sep, second) ->
        // The parts come back already ordered, so the tint has to be looked up
        // by NAME rather than by home/away — `first` is the away side in the
        // American convention and the home side elsewhere.
        // EVERY COLOUR EACH CLUB OFFERS, not just its primary.
        //
        // The three conditions are unchanged and still all bind — both sides
        // resolve, each tint reads as a colour rather than as the plain text it
        // replaces, and the two are tellable apart — but they are now asked of
        // each COMBINATION rather than of one. `Palette.choosePair` states the
        // order: fewest primaries changed wins, first-named side keeps its
        // primary on a tie.
        //
        // Thirty of the frozen capture's 78 cards rendered plain on colour
        // alone: twelve where one club's brand is white and so reads as this
        // page's own text, eighteen where both read but sit closer than the
        // separation floor. LAFC and D.C. United are both #000000, an exact
        // collision. Measured 2026-09-02, the club's own second colour recovers
        // 27 of the 30 — and the three it does not, like Angers v Auxerre with
        // the same two colours in opposite order, stay plain, which is correct.
        let both = Palette.choosePair (TeamColours.tryColours league first)
                                      (TeamColours.tryColours league second)
        match both with
        | Some(a, b) -> side first (Some a); plain sep; side second (Some b)
        | None -> plain (first + sep + second)
    node

let private staticNode (className: string) (testId: string) (text: string) =
    let node = el "div" className text
    if testId <> "" then node.setAttribute("data-testid", testId)
    node

// ── Forecast line ───────────────────────────────────────────────────────────
// docs/CC-CMD-2026-09-11-epl-forecaster-phase1.md. An EPL card carries the
// model's three-way under the market line. What is drawn, and when, is decided
// by `CardForecast.lineFor` and by nothing in this file: one decision, so the
// line and its refusals are worded in one place.
//
// PULL ONLY (ADR-002 Rule A). The line is a function of the card's own state and
// of one standings request made when the slate rendered. No timer, no interval,
// no event source, no notification. `scripts/check-forecast-pull-only.mjs` reads
// this region by its markers and fails if one appears.

/// The card's forecast line. A function of TWO signals, the game's state and the
/// standings, so it is a node that owns its effect — created together and never
/// apart, as `stateNode` is. A baked-in text would repeat the bug the status
/// node once had: a change the reactive system does not own is a change nothing
/// ever draws.
///
/// `data-forecast` is the line's state in the DOM and `data-method` the full
/// statement of the model that produced a number, so a check reads what
/// rendered instead of matching prose.
let private forecastNode (game: Game) (state: unit -> GameState) (table: unit -> CardForecast.TableState) =
    let node = el "div" "desk-card__forecast" ""
    node.setAttribute("data-testid", "forecast")
    let apply () =
        let line = CardForecast.lineFor System.DateTimeOffset.UtcNow game (state ()) (table ())
        node.textContent <- CardForecast.text game line
        node.setAttribute("data-forecast", CardForecast.kind line)
        match line with
        | CardForecast.ModelLine m -> node.setAttribute("data-method", m.Method)
        | CardForecast.NoLine -> node.removeAttribute "data-method"
        | CardForecast.NoModelLine _ -> node.removeAttribute "data-method"
    apply ()
    Solid.createEffect apply
    node
// ── end forecast line ───────────────────────────────────────────────────────

// ── Lineup disclosure ───────────────────────────────────────────────────────
// docs/CC-CMD-2026-10-27-lineups-on-game-cards.md. A soccer card can open its own
// game's lineup. The sheet is drawn by `LineupsView.loadEvent` and by nothing in
// this file: one renderer, so the per-row mark and the five non-answers are
// drawn in one place.
//
// PULL ONLY. The lineup is requested when a reader opens the disclosure, once,
// and never again: no timer, no interval, no event source, no effect on this
// path. `scripts/check-lineups-pull-only.mjs` reads this region by its markers
// and fails if one appears.

/// Which of the card's three lineup states a game is in. `NotJoined` is a real
/// state with its own sentence, never an empty grid and never a guess: the relay
/// joins a game to a BSD event only when exactly one event fits.
type LineupState =
    /// A soccer game the relay joined to a BSD event.
    | Joined of eventId: string
    /// A soccer game with no joined event (a null, a missing field, a blank, or a
    /// competition the relay does not join). Nothing is fetched for it.
    | NotJoined
    /// Not a soccer game. No affordance and no attribute at all.
    | NotSoccer

let lineupStateOf (game: Game) : LineupState =
    if not (sportMeta game.Sport).IsSoccer then NotSoccer
    else
        match game.BsdEventId with
        | Some id when id.Trim() <> "" -> Joined(id.Trim())
        | _ -> NotJoined

/// The card's lineup element, or none. `data-lineup` is its state in the DOM, so
/// a check can read it without matching prose.
let private lineupAffordance (game: Game) : HTMLElement option =
    match lineupStateOf game with
    | NotSoccer -> None
    | NotJoined ->
        let line = el "p" "desk-card__lineup desk-card__lineup--none" "No lineup source for this game"
        line.setAttribute("data-lineup", "not-joined")
        Some line
    | Joined eventId ->
        let details = document.createElement "details"
        details.className <- "desk-card__lineup"
        details.setAttribute("data-lineup", "joined")
        details.setAttribute("data-lineup-event", eventId)
        let summary = el "summary" "desk-card__lineup-summary" "Show lineup"
        details.appendChild summary |> ignore
        let body = el "div" "desk-card__lineup-body" ""
        details.appendChild body |> ignore
        // Asked once. A second open, or a close and a re-open, is not a second
        // request.
        let asked = ref false
        details.addEventListener("toggle", fun _ ->
            let isOpen = details.hasAttribute "open"
            summary.textContent <- if isOpen then "Hide lineup" else "Show lineup"
            if isOpen && not asked.Value then
                asked.Value <- true
                LineupsView.loadEvent body eventId |> Promise.start)
        // The card around this may itself be a disclosure (the brief flip), and a
        // click or a key on the lineup is not a click on the card.
        details.addEventListener("click", fun e -> e.stopPropagation())
        details.addEventListener("keydown", fun e -> e.stopPropagation())
        Some details
// ── end lineup disclosure ───────────────────────────────────────────────────

/// What the page can do to ONE card after it is drawn. The poll finds a card by what the feed says (its ESPN event id, joined to the
/// `Game` the handle holds) and not by where it sits in a list.
type CardHandle =
    { Game: Game
      /// The archive's answer, set from outside the page's data (the test affordance).
      SetState: GameState -> unit
      /// What the live feed said about this game. `NoReading` puts the card back as the archive leaves it.
      SetReading: LiveScore.LiveReading -> unit
      /// Has the feed said this game is over (`FullTime`, `GameOver`)? The poll does not ask about a settled card.
      IsSettled: unit -> bool
      /// Is the feed's reading for this game in play right now (`LiveNow`, `HalfTime`)? The page's `Live now` line counts these.
      IsLive: unit -> bool
      /// The card's window has ended: a live answer it holds becomes `LiveStopped` (`LiveScore.stoppedFrom`). Any other reading, and no reading, is left alone, so calling it again changes nothing.
      MarkStopped: unit -> unit }

/// Builds the card and mounts it. Returns its handle so scores can be pushed
/// reactively without re-rendering the card — the whole point of an island.
let render (mount: HTMLElement) (game: Game) (briefOpt: Brief option) (table: unit -> CardForecast.TableState) : CardHandle =
    let state, setState = Solid.createSignal (gameState game)
    // The feed's reading, and what the card SHOWS: the archive's state with the reading folded over it. The archive's `Final`
    // always wins and a reading never makes a game Final (LiveScore.foldReading), so the amnesty zone stays closed until the
    // archive says the game is over.
    let reading, setReading = Solid.createSignal LiveScore.NoReading
    let shown = Solid.createMemo (fun () -> LiveScore.foldReading (state ()) (reading ()))
    // A count of how many times the page has been told anything about this game. The card's text depends on the WALL CLOCK (a started
    // row with no score reads `Start time passed`; the forecast is drawn only before kickoff), and a reading that leaves the state as
    // the archive has it (`NoReading`, `LiveUnavailable`) makes `shown` return the very same object, which a memo does not announce.
    // So a card drawn before kickoff kept `Scheduled <iso>` and its forecast after kickoff, beside a note saying the score was
    // unavailable (review 2026-11-11, semantics F1; reproduced against the compiled card). Everything that reads the clock reads
    // `shownNow`, which also reads this, so every answer from the feed re-reads it. Pull only: this is a count, not a timer.
    let heard, setHeard = Solid.createSignal 0
    let shownNow () =
        heard () |> ignore
        shown ()

    // Derived values that recompute reactively rather than being baked in at
    // render time.
    let display = Solid.createMemo (fun () -> scoreText game (shownNow ()))
    let status = Solid.createMemo (fun () -> statusText game (shownNow ()))
    // Drama is state-derived now, not immutable: the number is permitted only
    // once the game is final, so the slot has to appear at the moment the game
    // ends and must never be present before it.
    let drama = Solid.createMemo (fun () -> dramaText game (shownNow ()))

    let card = el "div" "desk-card" ""
    card.setAttribute("data-game-id", game.Id)
    // The join key for weather. The card already shows the venue; this makes it
    // machine-readable so the weather fill does not have to parse the header.
    match game.Venue with
    | Some v -> card.setAttribute("data-venue", v)
    | None -> ()

    let children =
        // The sport is the group heading now, so the card header carries the
        // venue alone rather than repeating it on every card in the section.
        [ staticNode "desk-card__header" "" (defaultArg game.Venue "—")
          teamsNode game
          stateNode "desk-card__score" "score" display
          stateNode "desk-card__status" "status" status
          // The feed's clock, `Full time`, or why there is no score. Only a card of a sport the feed is asked about has the node,
          // so every other card keeps its structure byte for byte.
          if (LiveScore.liveSportKey game.Sport).IsSome then
              let liveNode = stateNode "desk-card__live" "live" (fun () -> LiveScore.liveNoteFor (state ()) (reading ()))
              // The reason behind `live score unavailable`, as an attribute: the words on the card stay the same (CC-CMD: a named state).
              Solid.createEffect (fun () ->
                  match LiveScore.liveWhyFor (state ()) (reading ()) with
                  | "" -> liveNode.removeAttribute "data-why"
                  | why -> liveNode.setAttribute("data-why", why))
              liveNode
          stateNode "desk-card__drama" "drama" drama
          // Empty at render. Weather is asynchronous and the card is not, so
          // this is a slot rather than a value — filled by WeatherView.fillCards
          // when a reading arrives, and left empty when none does. An empty slot
          // is the honest state for "not asked yet" and "no reading", and the
          // panel is where the difference between those is stated.
          staticNode "desk-card__wx" "weather" ""
          staticNode "desk-card__odds" "odds" (oddsText game)
          // Win probability in the shape the market actually has, through
          // Market.fs — two-way for most sports, three-way for soccer, and an
          // explicit "no draw price served" rather than a two-way complement
          // when a soccer market lacks the draw.
          staticNode "desk-card__winprob" "winprob" (winProbabilityText game)
          // The model's line, under the market's and in its layout. Only modelled
          // cards (EPL and the three UEFA league-phase competitions) carry the
          // node, so every other card keeps its old structure byte for byte.
          if CardForecast.isModelledSport game.Sport then
              forecastNode game shownNow table
          staticNode "desk-card__desk" "desk" (deskText game)
          // Where an AFLW card's data came from (Desk.sourceLineFor). Only an AFLW card has the node, so every other card keeps its structure byte for byte.
          match sourceLineFor game.Sport with
          | Some line -> staticNode "desk-card__source" "source" line
          | None -> () ]

    // Where the front-face children are hosted. For a card with no brief this is
    // the card itself, byte-for-byte the old structure so nothing that queries a
    // `.desk-card__*` descendant changes. For a flippable card it is the front
    // face of a flip container, one level deeper — still a descendant of
    // `.desk-card`, so those same queries, the weather fill, and the score
    // setters all keep resolving.
    // The join is the single authority on "is there a brief to show": `briefsByGame`
    // only ever yields a brief with non-whitespace text, so a `Some` here already
    // means there is prose to reveal. Re-checking the text at this layer would be
    // a second guard defending the same claim, which lets a mutation break one
    // and survive on the other — exactly what the gate caught when this had two.
    let flippable = briefOpt.IsSome

    let contentHost =
        if flippable then el "div" "desk-card__front" "" else card

    // odds is a staticNode deliberately, not by omission: it derives from the
    // immutable Game record, not from GameState, so it cannot go stale.
    // Anything that reads `state ()` must be a stateNode — which now includes
    // drama, because ADR-002 makes its visibility a function of game state.
    for child in children do
        contentHost.appendChild child |> ignore

    // The sparkline is appended only when the game is already final AT RENDER
    // TIME, which is deliberately narrower than the text drama slot.
    //
    // The text slot is a `stateNode`: it recomputes when the state signal
    // changes, so a game finishing while the page is open starts showing its
    // peak. The chart does not do that yet — a game that goes final in front of
    // you gets its caption and no bars until the next render. Stated because it
    // is a real gap, not a design: the honest fix is a reactive chart node, and
    // that is more machinery than one row of divs deserves until someone has
    // watched a game end on this page.
    match amnestyZone (gameState game) with
    | Some zone ->
        match renderSparkline zone game with
        | Some spark -> contentHost.appendChild spark |> ignore
        | None -> ()
    | None -> ()

    // The flip. A card with a joined brief becomes a disclosure that turns to
    // reveal the prose production wrote for this game — the first place any of
    // the journalism work is visible, and it renders text the desk was already
    // decoding and throwing away (`payload.Briefs`, read once, in the decoder).
    //
    // Semantically this is the WAI-ARIA disclosure pattern, not a decorative
    // effect: the card is a `button` with `aria-expanded`, the brief a region it
    // controls. The rotateY is how it looks; `aria-expanded` is what it means,
    // so a screen reader announces "expanded/collapsed" rather than "flipped".
    //
    // Nothing is generated. The desk shows the brief that arrived or no brief at
    // all — a card with no joined prose is not a button and offers no affordance,
    // which is the honest state, not a disabled-looking one.
    match briefOpt with
    | Some brief when flippable ->
        let text = (defaultArg brief.Text "").Trim()
        // id must be a valid token and must match aria-controls exactly. game.Id
        // can carry spaces ("La Liga_…"), so both sides read from one sanitised
        // value rather than two that could drift.
        let safeId =
            game.Id
            |> Seq.map (fun c -> if System.Char.IsLetterOrDigit c then c else '-')
            |> Seq.toArray
            |> System.String
        let panelId = "brief-" + safeId

        let front = contentHost
        // A quiet marker on the front face so a reader knows the card turns.
        // Not a control of its own — the whole card is the control — just a hint.
        front.appendChild (staticNode "desk-card__flip-hint" "" "brief ›") |> ignore

        let back = el "div" "desk-card__brief" ""
        back.id <- panelId
        (match brief.BriefType with
         | Some t when t.Trim() <> "" ->
             back.appendChild (el "div" "desk-card__brief-kind" (t.Trim())) |> ignore
         | _ -> ())
        // A5: when the brief is from, only if it is older than the next cron tick
        // (the owner's ruling, 2026-12-18). The clock is read here, once, at the draw:
        // the page is pull only, so the label is the age at the pull and does not tick.
        (match BriefAge.asOfText System.DateTimeOffset.UtcNow brief.BriefType brief.UpdatedAt with
         | Some label -> back.appendChild (el "div" "desk-card__brief-asof" label) |> ignore
         | None -> ())
        back.appendChild (el "p" "desk-card__brief-text" text) |> ignore

        // Stage 2: the scoreline verdict, on the brief that made the claim.
        //
        // A scoreline in the prose is checked against the one fact the game row
        // settles — the final — by dominance, not equality: a mid-game "leads
        // 4-2" is CONSISTENT with a final of 8-6 because scores do not decrease.
        // The whole relation and the extractor are in `Scoreline.fs`; this reads
        // its verdict and says nothing when the brief makes no scoreline claim.
        //
        // `Unsettled` is the honest state for a game with no final yet — the
        // common case on a live scheduled slate — and it is NOT dressed up as a
        // pass. `verdictFor` uses the immutable final from the game row, so the
        // badge does not depend on the reactive score signal.
        match Scoreline.verdictFor (Scoreline.final game.HomeScore game.AwayScore) text with
        | Some verdict ->
            let cls, label =
                match verdict with
                | Scoreline.Consistent -> "desk-card__verdict desk-card__verdict--ok", "scoreline checks out"
                | Scoreline.Impossible -> "desk-card__verdict desk-card__verdict--bad", "scoreline exceeds the final"
                | Scoreline.Unsettled -> "desk-card__verdict desk-card__verdict--wait", "scoreline — final not in yet"
            back.appendChild (el "div" cls label) |> ignore
        | None -> ()

        // Stage 3: provenance and time-anchoring, per brief.
        //
        // PROVENANCE. A stored brief carries no `X-FIELD-Model` header — nothing
        // in the write path reads it — so `answeredFrom` returns `ProxySilent`
        // for every archived brief, and that is not a bug to hide: it is the
        // finding that `AnsweringModel` is unconstructible from stored data. The
        // card says "not recorded" rather than naming the request-body model as
        // though it answered, which is the exact silent-substitution the J-layer
        // types exist to refuse.
        let provenance =
            Journalism.answeredFrom
                (Journalism.fallbackModel (defaultArg brief.Model "unknown"))
                None
                None
        let provText =
            match provenance with
            | Journalism.ProxySilent -> "answering model not recorded (proxy silent)"
            | Journalism.By m -> "answered by " + Journalism.answeringName m
            | Journalism.Unexpected(_, m) -> "answered by an unexpected model: " + Journalism.answeringName m
            | Journalism.Unusable(_, detail) -> "provenance unusable: " + detail
        back.appendChild (el "div" "desk-card__brief-prov" provText) |> ignore
        (match brief.Model with
         | Some m when m.Trim() <> "" ->
             back.appendChild (el "div" "desk-card__brief-fallback" ("declared fallback: " + m.Trim())) |> ignore
         | _ -> ())

        // ANCHORING. How many of the brief's stat sentences carry a time window,
        // by the relay's own Dim 8 rule. 45.5% of the corpus's stat sentences
        // carry none; this is that measure on the one brief in front of you.
        let stat, anchored = Journalism.anchoring text
        let anchorText =
            if stat = 0 then "no stat sentences to anchor"
            else sprintf "%d of %d stat sentence(s) carry a time window" anchored stat
        back.appendChild (el "div" "desk-card__brief-anchor" anchorText) |> ignore

        // Stage 4: cross-sport contamination.
        //
        // A brief for one sport that names another sport's league or a metric
        // that only exists there is a falsehood the desk should catch, not
        // relay. Observed on EPL: "107.7 DRTG, best in the NBA, despite playing
        // soccer tonight" — every earlier verdict passed it because none of them
        // asked whether the brief was about the right sport. `crossSportTokens`
        // reads the game's own `IsSoccer` from the registry, so the check moves
        // with the model rather than a hard-coded league list here.
        match Journalism.crossSportTokens (sportMeta game.Sport).IsSoccer text with
        | [] -> ()
        | tokens ->
            let label =
                sprintf "cross-sport reference — this soccer brief names %s"
                    (String.concat ", " tokens)
            back.appendChild (el "div" "desk-card__verdict desk-card__verdict--bad" label)
            |> ignore

        // Stage 5: internal contradiction — a stated lead and a "stalemate" in
        // one brief. Decidable from the brief alone, so it fires on a live game
        // whose final is not in and the scoreline verdict above could only say
        // "final not in yet". Observed on Brentford v Spurs: "leads 3-0 … remains
        // a 0-0-0 stalemate" — where 0-0-0 is a record, not a score, and the 3-0
        // is the only real scoreline.
        match Scoreline.contradictoryLevelClaim text with
        | [] -> ()
        | words ->
            let label =
                sprintf "contradiction — states a lead yet calls the game a %s"
                    (String.concat ", " words)
            back.appendChild (el "div" "desk-card__verdict desk-card__verdict--bad" label)
            |> ignore

        let flip = el "div" "desk-card__flip" ""
        flip.appendChild front |> ignore
        flip.appendChild back |> ignore
        card.appendChild flip |> ignore

        card.classList.add "desk-card--flippable"
        card.setAttribute("role", "button")
        card.setAttribute("tabindex", "0")
        card.setAttribute("aria-expanded", "false")
        card.setAttribute("aria-controls", panelId)

        let toggle () =
            let open_ = card.classList.contains "is-flipped"
            if open_ then card.classList.remove "is-flipped"
            else card.classList.add "is-flipped"
            card.setAttribute("aria-expanded", if open_ then "false" else "true")

        card.addEventListener("click", fun _ -> toggle ())
        card.addEventListener("keydown", fun (e: Event) ->
            let ke = e :?> KeyboardEvent
            match ke.key with
            // Enter and Space are the button-activation keys the disclosure
            // pattern requires; Space would otherwise scroll the page.
            | "Enter" | " " -> e.preventDefault (); toggle ()
            | _ -> ())
    | _ -> ()

    // The lineup disclosure sits below both faces of a flippable card, so it is
    // there whichever face is showing.
    (match lineupAffordance game with
     | Some node -> card.appendChild node |> ignore
     | None -> ())

    mount.appendChild card |> ignore

    { Game = game
      SetState = setState
      SetReading =
        fun r ->
            setReading r
            setHeard (heard () + 1)
      IsSettled = fun () -> LiveScore.isSettled (reading ())
      IsLive =
        fun () ->
            match reading () with
            | LiveScore.LiveNow _
            | LiveScore.HalfTime _ -> true
            | _ -> false
      MarkStopped =
        fun () ->
            match reading () with
            | LiveScore.LiveNow _
            | LiveScore.HalfTime _ ->
                setReading (LiveScore.stoppedFrom (reading ()))
                setHeard (heard () + 1)
            | _ -> () }

/// Renders the whole slate, grouped by sport, and returns the card handles in
/// DOM order so index 0 always addresses the first card on screen.
///
/// Groups are ordered by size descending then name, so a 20-game MLB slate leads
/// and a single cup tie does not. Deterministic either way — no reliance on the
/// order the relay happened to return.
///
/// Cards keep their `.desk-card` class and are merely nested one level deeper,
/// so every existing check that counts or queries cards is unaffected by the
/// grouping.
///
/// `table` is the standings, ONE accessor for the whole slate. A card reads it
/// and never fetches: the request is made once by the caller, so thirty cards
/// cannot become thirty requests.
let renderSlate (mount: HTMLElement) (games: Game list) (briefs: Brief list) (tableFor: Sport -> CardForecast.TableState) =
    let handles = ResizeArray<CardHandle>()

    // game.Id -> its brief, resolved once for the whole slate. Empty when the
    // payload carried no briefs, which is the common case on a scheduled slate
    // and leaves every card in its old flat form.
    let byGame = briefsByGame games briefs

    // Ordering is by the registry's label, not by the raw relay string, so it
    // stays stable even if the relay renames a competition it already serves.
    let groups =
        games
        |> List.groupBy (fun g -> g.Sport)
        |> List.sortBy (fun (sport, gs) -> (-(List.length gs), (sportMeta sport).Label))

    for (sport, gs) in groups do
        let meta = sportMeta sport
        let section = el "section" "sport-group" ""
        section.setAttribute("data-sport", meta.Label)

        // An unmodelled sport is stated on the page rather than rendered as
        // though it were understood. The convention for its fixtures is unknown,
        // so saying nothing would be claiming knowledge the registry lacks.
        if not meta.Modelled then
            section.setAttribute("data-unmodelled", "true")

        let heading =
            if meta.Modelled then sprintf "%s · %d" meta.Label (List.length gs)
            else sprintf "%s · %d · UNMODELLED SPORT" meta.Label (List.length gs)

        let title = el "h2" "sport-group__title" heading
        section.appendChild title |> ignore

        let grid = el "div" "sport-group__grid" ""
        for game in gs do
            handles.Add(render grid game (Map.tryFind game.Id byGame) (fun () -> tableFor sport))
        section.appendChild grid |> ignore

        mount.appendChild section |> ignore

    handles
