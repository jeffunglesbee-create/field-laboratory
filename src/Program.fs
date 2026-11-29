module Program

open Route
open Browser
open Fable.Core.JsInterop
open Fetch
open Thoth.Json
open Desk
open Units

// Entry point for the desk scoreboard experiment.
//
// Fetches a real /context/date payload, decodes it with real runtime decoders,
// and renders one card. No fixtures: data/context-2026-05-15.json is a verbatim
// capture of a live relay response — see data/PROVENANCE.md for how and when it
// was taken, and why it is served locally rather than fetched from the relay
// directly.

/// The live relay. A browser can fetch this directly — the relay sends
/// `access-control-allow-origin: *`, confirmed in FIELD's own session docs — so
/// the deployed page renders today's real slate rather than a frozen capture.
/// This sandbox cannot reach *.workers.dev, which is why the fallback below
/// exists and why the render checks pin themselves to committed captures.
let private RELAY_DATE = "https://field-relay-nba.jeffunglesbee.workers.dev/context/date/"

/// Served if the live fetch fails for any reason. A stale-but-real slate beats
/// an empty page; three blank artifacts in this project's history were shipped
/// on the strength of everything upstream looking healthy.
let private FALLBACK = "./data/context-2026-05-15.json"

/// Field's Pick lives on a different route from the slate: the analytics
/// newspaper bundle, whose `pick` field the relay side shipped on 2026-07-07.
/// Fetched separately and allowed to fail on its own.
let private RELAY_PICK = "https://field-relay-nba.jeffunglesbee.workers.dev/analytics/newspaper/"

/// The EPL table the model reads. The relay's ESPN standings route, probed
/// 2026-11-08: `access-control-allow-origin: *`, cached 15 minutes at the edge,
/// 20 entries. Read by the page directly — no hop, no relay change — and asked
/// for once per slate that has an EPL card on it.
let private RELAY_STANDINGS = "https://field-relay-nba.jeffunglesbee.workers.dev/espn-standings/soccer/eng.1/standings"

/// Reads a query parameter, or None. Deliberately not URLSearchParams — this
/// keeps the query handling in one place and identical across the params.
let private queryParam (name: string) =
    let search = window.location.search
    let marker = name + "="
    match search.IndexOf marker with
    | -1 -> None
    | i ->
        match search.Substring(i + marker.Length).Split('&').[0] with
        | "" -> None
        | value -> Some value

/// The date being viewed. `?date=YYYY-MM-DD` makes any day linkable and
/// reloadable; the FIELD-zone day otherwise.
///
/// Said "today in UTC" until 2026-10-16, which was wrong twice over: this line
/// has called `fieldToday ()` (ET) since `FieldDay` replaced `todayUtc()`, and
/// the relay it claimed to match does not key in UTC either. A comment naming
/// the exact zone the code below had stopped using survived because nothing
/// reads a comment. Checked against the relay's own data, not its source: of
/// 847 archive rows whose UTC and ET days differ, all 847 carry the ET day
/// (measured 2026-10-20). Until 2026-10-19, 13 CFL rows carried the UTC day,
/// from a writer since fixed.
let private viewedDate () =
    queryParam "date" |> Option.defaultValue (Desk.fieldDayIso (Desk.fieldToday ()))

/// Shifts a YYYY-MM-DD string by whole days.
///
/// Built from the three integer parts rather than parsed, which sidesteps
/// timezone interpretation entirely: a bare `DateTime.Parse` of a date-only
/// string is read in the viewer's LOCAL zone, so stepping a day for anyone west
/// of Greenwich could land on the wrong date. Same class of bug this repo
/// already hit on the seconds-less timestamps. Whole-day arithmetic on a
/// zoneless DateTime cannot drift.
let private shiftDate (iso: string) (days: int) =
    match iso.Split('-') with
    | [| y; m; d |] ->
        match System.Int32.TryParse y, System.Int32.TryParse m, System.Int32.TryParse d with
        | (true, yy), (true, mm), (true, dd) ->
            let shifted = System.DateTime(yy, mm, dd).AddDays(float days)
            sprintf "%04d-%02d-%02d" shifted.Year shifted.Month shifted.Day
        | _ -> iso
    | _ -> iso

/// Which payload to render. The viewed date's live slate by default;
/// `?data=<name>` pins to a committed capture in data/, which is what the
/// render checks use so their assertions stay deterministic.
let private dataUrl () =
    match queryParam "data" with
    | Some name -> sprintf "./data/%s.json" name
    | None -> RELAY_DATE + viewedDate ()

/// Where the table comes from. A page pinned to `?data=` renders a committed
/// capture and must not reach the network — that is what keeps every render
/// check free of a third-party request — so it reads the committed table, taken
/// through the route above (`data/PROVENANCE.md` records when). A live page reads
/// the relay, and NEVER falls back to the committed table: a failed live request
/// is a named refusal on the card, not last week's standings under today's date.
let private standingsUrl () =
    match queryParam "data" with
    | Some _ -> "./data/standings-eng1-2026-11-08.json"
    | None -> RELAY_STANDINGS

let private standingsUrlFor (sport: Sport) : string option =
    match sport with
    | Sport.EPL -> Some(standingsUrl ())
    | Sport.UEFAChampionsLeague ->
        match queryParam "data" with
        | Some _ -> None
        | None -> Some "https://field-relay-nba.jeffunglesbee.workers.dev/espn-standings/soccer/uefa.champions/standings"
    | Sport.UEFAEuropaLeague ->
        match queryParam "data" with
        | Some _ -> None
        | None -> Some "https://field-relay-nba.jeffunglesbee.workers.dev/espn-standings/soccer/uefa.europa/standings"
    | Sport.UEFAEuropaConferenceLeague ->
        match queryParam "data" with
        | Some _ -> None
        | None -> Some "https://field-relay-nba.jeffunglesbee.workers.dev/espn-standings/soccer/uefa.europa.conf/standings"
    | _ -> None

/// Fetches text, returning the failure as a value rather than throwing. A
/// rejected promise here would take the whole render down, which is precisely
/// the outcome the fallback exists to prevent.
let private tryFetchText (url: string) =
    promise {
        try
            let! res = fetch url []
            if res.Ok then
                let! body = res.text ()
                return Ok body
            else
                return Error(sprintf "HTTP %d" res.Status)
        with e ->
            return Error e.Message
    }

/// The same `AbortSignal.timeout` the weather panel uses (WeatherView.fs `timeoutSignal`), kept private to each module.
[<Fable.Core.Emit("AbortSignal.timeout($0)")>]
let private timeoutSignal (ms: int) : AbortSignal = Fable.Core.Util.jsNative

/// `tryFetchText` with a deadline: a request that has not answered in `ms` is an `Error` ("signal timed out"), not a promise that
/// stays open for the life of the page. The live poll holds a key while its request is in flight, so without this one stalled
/// connection would stop that key being asked for good (review 2026-11-11, poll S4 and S18).
/// `fetch` is Fable.Fetch's CHECKED one: it rejects a non-2xx response itself, with a message that carries the status ("503 Service Unavailable for URL ..."), so a
/// refused answer ends up in the `with` below and there is no status branch to write. (An `if res.Ok ... else Error "HTTP %d"` here could never run: fix-review 2026-11-11,
/// poll F2 and card F15. `WeatherView.fs` records the same trap and uses `fetchUnsafe`, whose branch is live.)
let private tryFetchTextWithin (ms: int) (url: string) =
    promise {
        try
            let! res = fetch url [ Signal(timeoutSignal ms) ]
            let! body = res.text ()
            return Ok body
        with e ->
            return Error e.Message
    }

/// Disposal handle for the currently-rendered slate's Solid root. Date
/// navigation re-renders into the same mount, so each pass must dispose the
/// previous one or every day viewed leaves a live set of effects behind.
/// The slate's venue names, recorded at render time and read when the Weather
/// tab is first opened. Weather is the only surface with its own network call,
/// so it is the only one that earns a lazy load.
let mutable private weatherVenues : string list = []
let mutable private weatherLoaded = false

/// Fetch the weather once, the first time the tab is shown.
let private loadWeatherOnce () =
    if not weatherLoaded then
        weatherLoaded <- true
        match document.getElementById "panel-weather" with
        | null -> ()
        | mount ->
            // A pinned page marked this section "not fetched" for the one-page view; opening it fetches, so the mark goes.
            mount.removeAttribute "data-collapse"
            WeatherView.renderIdle mount
            WeatherView.fetchSlate weatherVenues
            |> Promise.iter (fun (outcome, unlocated) ->
                WeatherView.render mount outcome unlocated
                // The same readings, affixed to the scoreboard cards. One fetch
                // serves both surfaces; the panel explains, the chip glances.
                WeatherView.fillCards outcome)
            |> ignore

/// The relay's draw route.
///
/// THE PARAMETER IS `tournament`, NOT `tournament_id`. Measured on the relay
/// side 2026-09-06 with a control: `tournament` filters and returns 400 rows all
/// from one tournament; `tournament_id` and `tournament_ids` are both ACCEPTED,
/// silently dropped, and return 366 rows from every tournament at once. Written
/// here rather than remembered, because a draw built on the dropped spelling
/// looks like a draw.
let private RELAY_DRAW = "https://field-relay-nba.jeffunglesbee.workers.dev/bsd/tennis/draw"

/// Which draw the panel shows.
///
/// A COMMITTED CAPTURE BY DEFAULT, unlike every other surface here, and the
/// asymmetry is deliberate. The slate has one obviously-right answer — today —
/// and a draw does not: picking "the interesting tournament" would mean
/// reproducing the client's tier ladder in F#, which is a second implementation
/// of a rule that already exists and can already drift.
///
/// `data/tennis-draw.json` is a real Roland Garros WTA 2026, 127 matches, taken
/// through the relay route above; `data/PROVENANCE.md` records when and how. It
/// makes the default render deterministic, which is what the render checks pin
/// themselves to, and it is a real draw rather than a fixture shaped to pass.
///
/// `?draw=<tournament id>&season=<YYYY>` fetches a live one. Season is optional
/// at this end and load-bearing at the other: a BSD tournament id is a SERIES,
/// so an unscoped id joins every year at once, and the relay is where that is
/// handled.
let private drawUrl () =
    match queryParam "draw" with
    | None -> "./data/tennis-draw.json"
    | Some tid ->
        match queryParam "season" with
        | Some year -> sprintf "%s?tournament=%s&season=%s" RELAY_DRAW tid year
        | None -> sprintf "%s?tournament=%s" RELAY_DRAW tid

/// What each BSD live feed last said, by source. Written by the poll (the region below), read by the Live now line and by the draw panel.
let mutable private liveSourceStates : Map<LiveSources.Source, LiveSources.FeedState> = Map.empty

/// The tournament id `?draw=<id>` asks for, when it is a whole number. The id comes from the URL and is not read off the draw's payload.
let private drawTournamentId () : int option =
    match queryParam "draw" with
    | Some text ->
        match System.Int32.TryParse text with
        | true, n -> Some n
        | _ -> None
    | None -> None

/// Tell the draw panel whether its tournament has a match in play (Task 6c). Only for `?draw=<id>`: the panel's DEFAULT is a committed capture of a finished
/// tournament and has no live question to answer. A feed not yet heard from, or a page pinned to a capture, is UNKNOWN with that reason, never "not live".
let private applyDrawLiveness () =
    match drawTournamentId (), document.getElementById "panel-draw" with
    | Some tid, mount when not (isNull mount) ->
        let liveness =
            match Map.tryFind LiveSources.BsdTennis liveSourceStates with
            | Some state -> LiveSources.drawLiveness tid state
            | None ->
                if (queryParam "data").IsSome then LiveSources.DrawUnknown "this page is pinned to a capture and does not read the live feed"
                else LiveSources.DrawUnknown "the tennis feed has not answered yet"
        let word, text = LiveSources.drawLivenessLine liveness
        DrawView.setLiveness mount word text
    | _ -> ()

let mutable private drawLoaded = false

/// Fetch the draw once, the first time the tab is shown.
///
/// Lazy for the same reason Weather is: it is its own network call, and a
/// surface nobody opened should not have spent a request. Unlike Weather it
/// still loads when `?data=` pins the slate to a capture — the draw's own
/// default IS a capture, so there is no live call to suppress.
let private loadDrawOnce () =
    if not drawLoaded then
        drawLoaded <- true
        match document.getElementById "panel-draw" with
        | null -> ()
        | mount -> DrawView.load mount (drawUrl ()) |> Promise.iter (fun () -> applyDrawLiveness ())

/// The lineups route. `/bsd/events/<id>/lineups` on the relay, which forwards
/// BSD's shape unchanged and reports the state in response headers.
///
/// The headers are not read here. `?data=` and `?xi=predicted` pin this page to
/// a file, and a file has no headers — so `Lineups.fromString` derives the state
/// from the body, and `scripts/capture-lineups-fixture.mjs` refuses to write a
/// capture whose headers and body disagree. See `Lineups.fs`.
let private RELAY_LINEUPS = "https://field-relay-nba.jeffunglesbee.workers.dev/bsd/events/"

/// Where the Lineups panel gets its payload.
type private XiSource =
    | XiCapture of string
    | XiLive of string
    /// A `?xi=` this page cannot make sense of. NOT a fallback to a capture:
    /// quietly showing yesterday's predicted sheet under a parameter that asked
    /// for something else is the silent-wrongness shape this repository keeps
    /// finding.
    | XiRefused of string

/// Which lineup the panel shows.
///
/// A COMMITTED CAPTURE BY DEFAULT, the same asymmetry `drawUrl` carries and for
/// an additional reason. There is no obviously-right event: the slate has one —
/// today — and a lineup does not, because the relay serves one event at a time
/// and picking "the interesting fixture" would mean reproducing a ranking rule
/// that already exists elsewhere.
///
/// The two captures are the real thing. `data/lineups-predicted.json` is event
/// 220230 pre-match and `data/lineups-confirmed.json` is event 5327 played, both
/// taken through the relay route above; `data/PROVENANCE.md` records when and
/// how. They make the default render deterministic AND they are the two states
/// the commissioning document's done condition 2 needs a screenshot of —
/// `confirmed` is not reachable on a pre-match event, so one page with one
/// parameter is the only way to photograph both on the same afternoon.
///
/// `?xi=<event id>` fetches that event live. Digits only: a URL assembled from
/// arbitrary query text is a request this page did not intend to make.
let private lineupsSource () =
    match queryParam "xi" with
    | None -> XiCapture "./data/lineups-predicted.json"
    | Some "predicted" -> XiCapture "./data/lineups-predicted.json"
    | Some "confirmed" -> XiCapture "./data/lineups-confirmed.json"
    | Some raw when raw <> "" && raw |> Seq.forall System.Char.IsDigit ->
        XiLive(sprintf "%s%s/lineups" RELAY_LINEUPS raw)
    | Some raw ->
        XiRefused(
            sprintf
                "?xi=%s is neither \"predicted\", \"confirmed\", nor an event id. Nothing was fetched."
                (Lineups.safeToken raw |> Option.defaultValue "<nothing printable>"))

let mutable private lineupsLoaded = false

/// Fetch the lineup ONCE, the first time the tab is shown.
///
/// Lazy for the reason the draw is: a surface nobody opened should not have
/// spent a request. Once, and never again — no interval, no retry, no
/// diff-on-change. The commissioning document's first stop condition is that
/// this is served on pull only, and `scripts/check-lineups-pull-only.mjs` fails
/// the build if a timer appears on this path.
let private loadLineupsOnce () =
    if not lineupsLoaded then
        lineupsLoaded <- true
        match document.getElementById "panel-lineups" with
        | null -> ()
        | mount ->
            match lineupsSource () with
            | XiCapture url -> LineupsView.load mount url |> Promise.start
            | XiLive url -> LineupsView.load mount url |> Promise.start
            | XiRefused why -> LineupsView.renderRefusal mount why

let mutable private verifyLoaded = false

/// Run the F# suite in the browser, once, the first time the tab is shown.
///
/// Lazy for a reason the other lazy surface does not have. Weather is lazy
/// because it is a network call nobody asked for; this is lazy because it FETCHES
/// THREE CAPTURES AND RUNS 146 CHECKS over them, including a 127-match draw
/// decoded by two separate decoders. That is work no reader of the scoreboard
/// should pay for.
let private loadVerifyOnce () =
    if not verifyLoaded then
        verifyLoaded <- true
        match document.getElementById "panel-verify" with
        | null -> ()
        | mount -> SuiteView.load mount |> Promise.start

let mutable private metricsLoaded = false

/// The Metrics tab, on its first selection only, as the Verify tab is loaded.
/// Nothing on it fetches at page load; inside it, the 1.8 MB Gravity capture
/// waits for its own section (MetricsView.fs).
let private loadMetricsOnce () =
    if not metricsLoaded then
        metricsLoaded <- true
        match document.getElementById "panel-metrics" with
        | null -> ()
        | mount -> MetricsView.load mount |> Promise.start

// ── the `Live now` line ─────────────────────────────────────────────────
// What the page says about anything being in play, by SOURCE (docs/CC-CMD-2026-11-26-single-page-composition.md, Task 6b). A count of the
// scoreboard cards whose reading is live, and each BSD live feed's own state. Nothing here fetches; the poll below fills `liveSourceStates`.
let private liveNowText (cardsLive: int) (states: Map<LiveSources.Source, LiveSources.FeedState>) : string =
    let part (source: LiveSources.Source) =
        match Map.tryFind source states with
        | None -> sprintf "%s: not read yet" (LiveSources.sourceName source)
        | Some state -> LiveSources.feedText source state
    "Live now — " + String.concat " · " [ sprintf "scoreboard cards: %d live" cardsLive; part LiveSources.BsdTennis; part LiveSources.BsdSoccer ]

/// Write the line, only when it changed: the element is a polite live region, and re-writing the same words every minute would be announced every minute.
let private showLiveNow (text: string) (kind: string) =
    match document.getElementById "live-now" with
    | null -> ()
    | el ->
        if el.textContent <> text then el.textContent <- text
        el.setAttribute ("data-kind", kind)

/// The tennis tournaments with a match in play, as links to their own draw, under the Live now line. Rewritten only when the set changed: a link being
/// read or focused is not replaced every minute. Names come from the vendor feed and are set as text, never as markup.
let private showLiveDraws () =
    match document.getElementById "live-now-draws" with
    | null -> ()
    | host ->
        let tournaments =
            match Map.tryFind LiveSources.BsdTennis liveSourceStates with
            | Some state -> LiveSources.liveTournaments state
            | None -> []
        let key = tournaments |> List.map (fun (tid, _, n) -> sprintf "%d:%d" tid n) |> String.concat ","
        if host.getAttribute "data-key" <> key then
            host.setAttribute ("data-key", key)
            host.innerHTML <- ""
            if not tournaments.IsEmpty then
                let label = document.createElement "span"
                label.textContent <- "Live tennis draws: "
                host.appendChild label |> ignore
                for (tid, name, n) in tournaments do
                    let link = document.createElement "a"
                    link.setAttribute ("href", sprintf "%s?draw=%d&tab=draw" window.location.pathname tid)
                    link.textContent <- sprintf "%s (%d live)" name n
                    host.appendChild link |> ignore

// ── live score poll: begin ──────────────────────────────────────────────
// docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 6. THE LABORATORY'S ONLY TIMER, and it is here on the owner's ruling of
// 2026-11-11 ("Auto-poll while a match is live"). Its conditions are NAMED, not implied, and `scripts/check-live-score-poll.mjs`
// reads this region by its markers and fails if one is not what is written here:
//   - ONE `setInterval`, every `LiveScore.LivePollMs` (60 s);
//   - a request only while the tab is visible, and only for a sport key that has a card inside its live window
//     (`LiveScore.liveKeysAt`: kickoff to three hours after it), at most ONE request per key per tick, and none while the previous
//     request for that key is still in flight (a request unanswered after `LiveScore.LivePollTimeoutMs`, one and a half periods, is an
//     `Error`, so its key is freed and the card names the failure);
//   - AMENDED BY THE OWNER, 2026-11-26 ("we should always know when anything is live"; docs/CC-CMD-2026-11-26-single-page-composition.md,
//     Task 6b): the same tick also asks the two BSD live feeds (`bsdFeeds`: every live tennis match, every live soccer game in any league,
//     including games that are on no card), through the SAME one fetch and the SAME in-flight guard. So the timer no longer stops when no card has
//     a window: it runs while the page is unpinned, and it stops when the slate is re-rendered (`disposePrevious`). A hidden tab asks nothing.
//     The answers are the `Live now` line (`showLiveNow`), by source: an unreadable feed is said to be unknown, never zero;
//   - none at all on a page pinned to a capture (`?data=`), which must not reach the network;
//   - no socket, no event source, no visibility listener: a tab that becomes visible waits for the next tick.
// What it asks is the relay's pull route (ADR-002 Rule A: a reader's page asks; nothing is pushed). What it does with the answer is
// `CardHandle.SetReading`; a failed or unreadable answer is said on the card ("live score unavailable", the reason as `data-why`), never a silent blank.
let private RELAY_BASE = "https://field-relay-nba.jeffunglesbee.workers.dev"

let mutable private livePollTimer : float option = None

/// The two BSD live feeds the tick asks besides the cards' sport keys. The key is the in-flight key and cannot be a `/v2/games` sport key (it has a colon).
let private bsdFeeds : (string * LiveSources.Source * string) list =
    [ ("bsd:tennis", LiveSources.BsdTennis, "/bsd/tennis/matches/live")
      ("bsd:soccer", LiveSources.BsdSoccer, "/bsd/events/live") ]

let private stopLivePoll () =
    match livePollTimer with
    | Some id ->
        window.clearInterval id
        livePollTimer <- None
    | None -> ()

let private startLivePoll (handles: ResizeArray<Scoreboard.CardHandle>) (etDay: string) =
    stopLivePoll ()
    let inFlight = System.Collections.Generic.HashSet<string>()
    // The cards still worth asking about: one the feed has said is over is not (`LiveScore.isSettled`), so a slate whose live games have all finished stops its timer without waiting for the archive.
    let games () = handles |> Seq.filter (fun h -> not (h.IsSettled())) |> Seq.map (fun h -> h.Game) |> List.ofSeq

    let refreshLiveNow () =
        let cardsLive = handles |> Seq.filter (fun h -> h.IsLive ()) |> Seq.length
        showLiveNow (liveNowText cardsLive liveSourceStates) "polled"
        showLiveDraws ()
        applyDrawLiveness ()

    let tick () =
        let now = System.DateTimeOffset.UtcNow
        // A card whose window has ended is no longer asked about and no longer told anything, so a live answer it holds is the last one it will hear: say so (CC-CMD Open question 1).
        // Outside the visibility test on purpose: a hidden tab's timer still runs and the card must not come back to a frozen clock. Pull only: this reads the clock the tick already reads.
        for h in handles do
            if LiveScore.windowEndedAt now h.Game then h.MarkStopped()
        if (string document?visibilityState) = "visible" then
            // The cards' sport keys that have a card in their window, then the two BSD live feeds: ONE list, ONE fetch below, ONE in-flight guard.
            let requests =
                [ for key in LiveScore.liveKeysAt now (games ()) -> (key, RELAY_BASE + LiveFeed.feedPath key etDay)
                  for (key, _, path) in bsdFeeds -> (key, RELAY_BASE + path) ]
            for (key, url) in requests do
                if inFlight.Add key then
                    tryFetchTextWithin LiveScore.LivePollTimeoutMs url
                    |> Promise.iter (fun result ->
                        inFlight.Remove key |> ignore
                        // Told at the instant the answer ARRIVES, not the instant the request left: a card whose window ended while the request was in flight has been marked stopped (above) and must not be told. A card the feed has finished is not told either: an answer for another game of the key (or a failed poll) must not
                        // rewrite a final score that `isSettled` stopped asking about.
                        let arrived = System.DateTimeOffset.UtcNow
                        match bsdFeeds |> List.tryFind (fun (k, _, _) -> k = key) with
                        | Some (_, source, _) ->
                            let state =
                                match result with
                                | Error why -> LiveSources.Unavailable(sprintf "the feed did not answer: %s" why)
                                | Ok body ->
                                    match source with
                                    | LiveSources.BsdTennis -> LiveSources.stateOf (LiveSources.decodeTennis body)
                                    | LiveSources.BsdSoccer -> LiveSources.stateOf (LiveSources.decodeSoccer body)
                            liveSourceStates <- Map.add source state liveSourceStates
                            refreshLiveNow ()
                        | None ->
                            let cards =
                                handles
                                |> Seq.filter (fun h -> not (h.IsSettled()) && LiveScore.answersTo key arrived h.Game)
                                |> List.ofSeq
                            match result with
                            | Error why ->
                                for h in cards do
                                    h.SetReading(LiveScore.LiveUnavailable(sprintf "the feed did not answer: %s" why))
                            | Ok body ->
                                match LiveFeed.decodeFeed body with
                                | Error why ->
                                    for h in cards do
                                        h.SetReading(LiveScore.LiveUnavailable("unreadable — " + why))
                                | Ok feed ->
                                    for h in cards do
                                        h.SetReading(LiveFeed.readingFor feed h.Game)
                            refreshLiveNow ())

    tick ()
    livePollTimer <- Some(window.setInterval ((fun () -> tick ()), LiveScore.LivePollMs))
// ── live score poll: end ────────────────────────────────────────────────

let mutable private disposeRoot : (unit -> unit) option = None

let private disposePrevious () =
    stopLivePoll ()
    match disposeRoot with
    | Some dispose ->
        dispose ()
        disposeRoot <- None
    | None -> ()

/// Write a status line AND say which kind it is.
///
/// THE STATE IS ALWAYS SET, NEVER ONLY ON FAILURE. A line that reaches `ok`
/// after a failure has to LOSE the failed marker, or the first error of a
/// session paints that line red for the rest of it — a stale status dressed as
/// a live one, which is the failure mode this whole page exists to catch.
///
/// `warn` is not decoration either. The fallback path currently folds "live
/// slate unreachable, showing committed capture" into the middle of an
/// otherwise successful sentence, at the same weight as the game count. That is
/// a page serving yesterday's data while looking like it is serving today's.
let private reportAs (state: string) (id: string) (text: string) =
    match document.getElementById id with
    | null -> ()
    | node ->
        node.textContent <- text
        node.setAttribute ("data-state", state)

let private report (id: string) (text: string) = reportAs "ok" id text
let private reportWarn (id: string) (text: string) = reportAs "warn" id text
let private reportFailed (id: string) (text: string) = reportAs "failed" id text

/// Test affordance, wired only when `?simulate=1` is present.
///
/// The reactive path went unverified until it was probed by hand, and that is
/// exactly how the stale-status bug survived a passing 6/6 render check: the
/// check only ever saw the initial paint. Driving a real state transition needs
/// a way in from outside the page, so the setters are exposed deliberately —
/// behind a flag, never in a normal load.
let private exposeForTesting (handles: ResizeArray<Scoreboard.CardHandle>) =
    let named name =
        match name with
        | "scheduled" -> Scheduled
        | "inprogress" -> InProgress(1, 2)
        | "final" -> Final(7, 4, true)
        | _ -> Scheduled

    // System.Func, NOT a tupled lambda. Fable compiles `fun (a, b) -> ...` to a
    // function taking ONE tuple array, so window.__labSetState(0, 'final') would
    // arrive as tupledArg = 0 with tupledArg[1] undefined — silently selecting
    // the fallback case instead of the one asked for. Verified in the emitted
    // JS; System.Func emits a genuine two-parameter function.
    window?__labSetState <- System.Func<int, string, unit>(fun index name ->
        if index >= 0 && index < handles.Count then handles.[index].SetState (named name))

    // The same affordance for the live feed's reading (docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 6): a render check
    // drives a card through `SetReading` without a feed. System.Func for the reason above. `kind` is live, halftime, fulltime,
    // unavailable, or anything else for no reading; `clock` is the feed's text, empty for none.
    window?__labSetReading <- System.Func<int, string, int, int, string, unit>(fun index kind home away clock ->
        let reading =
            match kind with
            | "live" -> LiveScore.LiveNow(home, away, (if clock = "" then None else Some clock))
            | "halftime" -> LiveScore.HalfTime(home, away)
            | "fulltime" -> LiveScore.FullTime(home, away)
            | "unavailable" -> LiveScore.LiveUnavailable "test"
            | _ -> LiveScore.NoReading
        if index >= 0 && index < handles.Count then handles.[index].SetReading reading)

/// The tab title says which day and which surface.
///
/// It never changed. Every open tab read "FIELD Laboratory — desk scoreboard",
/// so three days of this page side by side were indistinguishable in the tab
/// strip — and comparing days across tabs is the thing this page is for.
///
/// The surface name is read from the selected button rather than mapped from
/// the slug, so the tab strip stays the single place a surface is named.
let private syncTitle () =
    let surface =
        match document.querySelector "[role=\"tab\"][aria-selected=\"true\"]" with
        | null -> ""
        | t -> t.textContent.Trim() + " · "
    // A pinned capture is not a date. Printing `viewedDate ()` here would put
    // today in the title of a page showing a committed fixture from August.
    let where =
        if (queryParam "data").IsSome then "committed capture" else viewedDate ()
    document.title <- sprintf "%s%s — FIELD Laboratory" surface where

let private start () =
    promise {
        let primaryUrl = dataUrl ()
        let! primary = tryFetchText primaryUrl

        // Fall back to the committed capture if the live slate is unreachable,
        // and say so on the page rather than silently serving stale data as
        // though it were today's.
        let! attempt =
            promise {
                match primary with
                | Ok body -> return Ok(body, "")
                | Error liveErr when primaryUrl <> FALLBACK ->
                    let! backup = tryFetchText FALLBACK
                    match backup with
                    | Ok body ->
                        return Ok(body, sprintf " — live slate unreachable (%s), showing committed capture" liveErr)
                    | Error backupErr ->
                        return Error(sprintf "live: %s; fallback: %s" liveErr backupErr)
                | Error liveErr -> return Error liveErr
            }

        match attempt with
        | Error err ->
            reportFailed "decode-status" (sprintf "FETCH FAILED: %s" err)
        | Ok(body, note) ->

        match decodePayload body with
        | Error err ->
            reportFailed "decode-status" (sprintf "DECODE FAILED: %s" err)
        | Ok payload ->
            // One match under two ids is one card. The archive holds some matches twice, a row with an ESPN event id and a stub in the provider's own
            // scheme with no start time and no score (Desk.withoutShadowedRows, owner ruling 2026-11-22: CC-CMD-2026-11-11-soccer-live-scores, Open
            // question 3). The stub is dropped HERE, once, so the cards, the picks, the stats, the briefs and the poll all see the same slate, and the
            // count below is of the rows drawn, which is what every check compares to the cards.
            let games, notDrawnAsTwins =
                Desk.withoutShadowedRows
                    (match payload.Briefs with
                     | Present rows -> rows
                     | Absent | EmptyOrFailed -> [])
                    (payload.Regular @ payload.Postseason)

            // The unnamed count is APPENDED, never folded into the game count.
            // `decoded N` is what every check parses, and a payload where one
            // row could not be drawn must still report the number that were —
            // otherwise the fix for a blank page becomes a wrong number, which
            // is harder to notice than the blank page was.
            let unnamed =
                if payload.Unnamed = 0 then ""
                else sprintf " · %d row(s) not drawn — sides not named" payload.Unnamed

            // The same rule for the second count: appended, never folded in. A stub is not an error, so it is said in its own words.
            let twinsNote =
                match List.length notDrawnAsTwins with
                | 0 -> ""
                | n -> sprintf " · %d row(s) not drawn — the same match is drawn from its ESPN id" n

            // `note` is non-empty ONLY on the fallback path, where the live
            // slate was unreachable and a committed capture is being served
            // instead. Same sentence, same game count, entirely different
            // claim about what the page is showing — so it gets its own state
            // rather than the same weight as a normal load.
            (if note = "" then report else reportWarn)
                "decode-status"
                (sprintf "decoded %d game(s) for %s%s%s%s" (List.length games) payload.Date note unnamed twinsNote)
            if (queryParam "data").IsNone then
                report "viewed-date" (viewedDate ())
                // A live region announcing an unparseable string is half a fix.
                // `datetime` is what makes the visible text a DATE to anything
                // that is not a person reading pixels.
                match document.getElementById "viewed-date" with
                | null -> ()
                | node -> node.setAttribute ("datetime", viewedDate ())
            syncTitle ()

            match document.getElementById "desk" with
            | null -> ()
            | mount ->
                // Tear the previous slate down BEFORE building the next one.
                // Date navigation re-renders into the same mount, and leaving
                // the old cards in place is precisely the ambient-panel skeleton
                // failure: under fine-grained rendering nothing clears what the
                // reactive system does not explicitly own. Disposing the Solid
                // root first also stops the previous slate's effects, which
                // would otherwise accumulate one dead set per date viewed.
                disposePrevious ()
                mount.innerHTML <- ""

                // Briefs travel in the same payload the slate came from. A card
                // join needs the rows or nothing, and Absent / EmptyOrFailed both
                // mean "no brief to reveal here"; the Briefs tab collapses them
                // the same way, since at the tab level both read as "none".
                let briefs =
                    match payload.Briefs with
                    | Present rows -> rows
                    | Absent | EmptyOrFailed -> []

                // ── Standings request ───────────────────────────────────────────
                // docs/CC-CMD-2026-09-11-epl-forecaster-phase1.md. PULL ONLY
                // (ADR-002 Rule A): `scripts/check-forecast-pull-only.mjs` reads
                // this region by its markers and fails if a timer, a socket, a
                // listener, a second request or a push API appears in it.
                //
                // The standings, as ONE signal for the whole slate, keyed by
                // competition. Created here rather than per card so thirty EPL
                // or UEFA cards are one request per competition, and outside the
                // root because a signal owns no effect: the cards' effects, made
                // inside it, are what the root disposes.
                let tables, setTables = Solid.createSignal Map.empty<Sport, CardForecast.TableState>
                let tableFor (sport: Sport) =
                    tables () |> Map.tryFind sport |> Option.defaultValue CardForecast.Pending
                let setTableFor (sport: Sport) (state: CardForecast.TableState) =
                    setTables (Map.add sport state (tables ()))

                let cardHandles = ref (ResizeArray<Scoreboard.CardHandle>())

                Solid.createRoot (fun dispose ->
                    disposeRoot <- Some(fun () -> dispose.Invoke())
                    let handles = Scoreboard.renderSlate mount games briefs tableFor
                    cardHandles.Value <- handles
                    if window.location.search.Contains "simulate=1" then
                        exposeForTesting handles)

                // The live score. A page pinned to a capture never polls: it must not reach the network.
                // The day asked is the day of the cards just drawn (`payload.Date`), not the URL's: `start()` has no generation guard, so two
                // overlapping navigations can render one day's slate under another's URL (review 2026-11-11, poll S5).
                if (queryParam "data").IsNone && payload.Date <> "" then startLivePoll cardHandles.Value payload.Date
                if (queryParam "data").IsSome then showLiveNow "Live now — not read on a pinned capture (a capture must not reach the network)" "pinned"

                // The model's forecast needs the table; nothing else on the page
                // does, so a slate with no modelled card spends no request. ONE
                // request per modelled competition on the slate, made now,
                // answered once. No timer and no retry: a failure is drawn on
                // the card and the next date navigation asks again, which is a
                // reader's action and not a clock's (ADR-002 Rule A).
                for sport in games |> List.map (fun g -> g.Sport) |> List.distinct |> List.filter CardForecast.isModelledSport do
                    match standingsUrlFor sport with
                    | None -> setTableFor sport (CardForecast.Unavailable "pinned capture has no table for this competition")
                    | Some url ->
                        tryFetchText url
                        |> Promise.iter (fun result ->
                            match result with
                            | Error why -> setTableFor sport (CardForecast.Unavailable why)
                            | Ok body ->
                                match Standings.fromString body with
                                | Ok rows -> setTableFor sport (CardForecast.Loaded rows)
                                | Error why -> setTableFor sport (CardForecast.Unavailable("unreadable — " + why)))
                // ── end standings request ───────────────────────────────────────

            // Scout's Pick runs on the SAME payload the slate came from — its
            // gates read game fields, not a separate endpoint.
            match document.getElementById "panel-scout-pick" with
            | null -> ()
            | mount ->
                let seriesEntries =
                    match payload.Series with
                    | Present rows -> List.length rows
                    | Absent | EmptyOrFailed -> 0
                PickView.renderScoutPick mount games seriesEntries

            // Deep Cuts: the same payload, one Scout's choice per window of the day.
            match document.getElementById "panel-deep-cuts" with
            | null -> ()
            | mount ->
                let seriesEntries =
                    match payload.Series with
                    | Present rows -> List.length rows
                    | Absent | EmptyOrFailed -> 0
                PickView.renderDeepCuts mount payload.Date games seriesEntries

            // Field's Pick comes from a DIFFERENT route — the analytics
            // newspaper bundle, not /context/date — so it is fetched separately
            // and its failure must not take the slate down with it.
            match document.getElementById "panel-field-pick" with
            | null -> ()
            | mount ->
                let pickUrl =
                    match queryParam "data" with
                    | Some _ -> "./data/pick-2026-07-07.json"
                    | None -> RELAY_PICK + payload.Date
                tryFetchText pickUrl
                |> Promise.iter (fun result ->
                    let outcome =
                        match result with
                        | Error _ ->
                            // Unreachable is not the same as "no pick", and
                            // saying "no pick tonight" when the fetch failed is
                            // the exact class of quiet wrongness this repo keeps
                            // finding. NoPickSection renders as "no section in
                            // this payload", which is true either way.
                            Pick.NoPickSection
                        | Ok body ->
                            // Try the bare pick object first (the committed
                            // fixture), then the whole bundle (the live route).
                            match Pick.decodePick body with
                            | Ok (Pick.NoPickSection) ->
                                match Pick.decodeBundle body with
                                | Ok outcome -> outcome
                                | Error _ -> Pick.NoPickSection
                            | Ok outcome -> outcome
                            | Error _ ->
                                match Pick.decodeBundle body with
                                | Ok outcome -> outcome
                                | Error _ -> Pick.NoPickSection
                    PickView.renderFieldPick mount outcome)

            // Pick'em runs on the same slate, and needs the date for storage
            // keying — the viewer's picks belong to the day they were made.
            match document.getElementById "panel-pickem" with
            | null -> ()
            | mount -> PickemView.render mount payload.Date games None

            // Weather. Its own fetch, to Open-Meteo directly — the relay's
            // /weather/today route 403s and is dead in production, so there is
            // nothing to hop through. Rendered when it resolves; the panel is
            // never left blank, because every SlateWeather case has a rendering
            // and the union has no fourth state to fall through.
            // Weather does NOT fetch here. It records the slate's venues and
            // waits for the tab to be opened.
            //
            // The first version fetched on every render. That put an
            // unconditional third-party request on page load, and every render
            // check in the repo failed on "no page or console errors" —
            // correctly, because a viewer who never opens this tab was being
            // charged 30-odd Open-Meteo requests on every date navigation.
            //
            // Playground runs its own 45s interval to prove two poll loops
            // coexist. That is a different goal; this one is the cheaper and
            // more honest behaviour, and it is why this is not a port.
            // Stats needs no fetch — every row it can fill comes from the slate
            // already decoded, and every row it cannot is named rather than
            // dropped. So it renders eagerly, unlike Weather.
            // Stats renders EAGERLY with an empty schedule, then again when the
            // schedule resolves. Not "wait for the fetch then render once": a
            // slow or dead third-party call would leave the panel blank, and a
            // blank panel is one of the three failure shapes this repo has
            // already shipped green.
            //
            // Every row that comes from the slate is there immediately; the two
            // that need the schedule appear when it lands, and never appear at
            // all if it does not. Absent, never invented.
            let renderStats (schedule: Schedule.ScheduledGame list) =
                match document.getElementById "panel-stats" with
                | null -> ()
                | mount -> StatsView.render mount schedule games

            renderStats []

            // Briefs tab: the aggregate over the same briefs the cards flip to
            // reveal. Renders eagerly from the payload — no fetch, same source as
            // the flip — and states "no briefs on this slate" when the payload
            // carried none, which is the usual live case. Re-derived from
            // `payload.Briefs` here because the desk's `briefs` binding is scoped
            // to the desk mount above.
            let slateBriefs =
                match payload.Briefs with
                | Present rows -> rows
                | Absent | EmptyOrFailed -> []
            match document.getElementById "panel-briefs" with
            | null -> ()
            | mount -> BriefsView.render mount slateBriefs games

            // statsapi is CORS-open — production's own source registry records
            // `corsAvailable: true` for it, and production calls it from the
            // client directly. So there is no relay hop to add.
            //
            // Same rule as the weather chip, for the same reason: a page pinned
            // to `?data=` is rendering a committed capture and must not reach
            // the network, which is what keeps every render check free of a
            // third-party request.
            if (queryParam "data").IsNone && payload.Date <> "" then
                Schedule.fetchSlate payload.Date
                |> Promise.iter (fun outcome ->
                    match outcome with
                    | Ok [] -> report "schedule" "no MLB games scheduled for this date"
                    | Ok scheduled ->
                        report "schedule" (sprintf "%d scheduled game(s) decoded" (List.length scheduled))
                        renderStats scheduled
                    // Named, not swallowed. The six undefined weather functions
                    // were invisible for three days because a try/catch ate the
                    // error; a schedule that cannot be read says so.
                    | Error e -> reportFailed "schedule" (sprintf "schedule unavailable — %s" e))

            weatherVenues <- games |> List.choose (fun g -> g.Venue) |> List.distinct
            weatherLoaded <- false

            // Affixing weather to the CARD means loading it without waiting for
            // the tab — otherwise the chip appears only for viewers who happen
            // to click Weather, which is worse than not having it.
            //
            // But a page pinned to `?data=` is rendering a committed capture,
            // and a fixture render must not reach the network. That distinction
            // already exists in this file for the date controls, and it is the
            // right one here: the render checks all pin a capture, so they stay
            // free of a third-party request, while a real viewer gets the chips.
            if (queryParam "data").IsNone then loadWeatherOnce ()
            else
                // Said, not left blank: the one-page view would otherwise show an empty Weather section on a pinned capture, which is
                // indistinguishable from a broken one. Opening the Weather tab still fetches (loadWeatherOnce clears this).
                match document.getElementById "panel-weather" with
                | null -> ()
                | mount when not weatherLoaded -> mount.setAttribute ("data-collapse", "not fetched on a pinned capture")
                | _ -> ()

            // Prove the units are live, not just declared: a real probability
            // formatted through the only sanctioned conversion.
            let openingWinProbability = 0.62<prob>
            report "units-demo" (sprintf "home win probability: %s"
                                          (formatWinProbability openingWinProbability))
    }

/// Set by `wireTabs`, called by the boot and by `popstate`. A hook rather than
/// a direct call because the tablist is wired after the date nav that needs it.
let mutable private applyTabFromUrl : unit -> unit = fun () -> ()

/// Wires the date toolbar. Navigation rewrites the URL and re-renders in place
/// rather than reloading, so the viewed day is linkable and the back button
/// works, without a full page fetch per step.
let private wireDateNav () =
    let pinned = (queryParam "data").IsSome

    let goTo (date: string) =
        // The tab rides along. Stepping a day while reading Briefs and landing
        // back on the Scoreboard would be the page undoing a choice the reader
        // did not revisit.
        let tab = tabOf window.location.search
        let baseQuery =
            if window.location.search.Contains "simulate=1" then
                sprintf "?date=%s&simulate=1" date
            else
                sprintf "?date=%s" date
        window.history.pushState (null, "", window.location.pathname + withTab baseQuery tab)
        // BACK TO THE TOP, and only here. Stepping a day from deep in a long
        // slate otherwise leaves the reader at the same pixel offset inside a
        // different day's cards, which reads as the page not having responded.
        //
        // Deliberately NOT on popstate: the browser restores scroll position
        // for history navigation, and overriding that would throw away the
        // place a reader pressed Back to return to.
        window.scrollTo (0.0, 0.0)
        start () |> Promise.start

    let bind (id: string) (handler: unit -> unit) =
        match document.getElementById id with
        | null -> ()
        | node ->
            if pinned then node.setAttribute("disabled", "true")
            else node.addEventListener ("click", fun _ -> handler ())

    bind "prev-day" (fun () -> goTo (shiftDate (viewedDate ()) -1))
    bind "next-day" (fun () -> goTo (shiftDate (viewedDate ()) 1))
    bind "today" (fun () -> goTo (Desk.fieldDayIso (Desk.fieldToday ())))

    // The back/forward buttons change the URL without a load, so the slate has
    // to be re-rendered explicitly or the page would show the previous day's
    // cards under the new date.
    window.addEventListener ("popstate", fun _ ->
        applyTabFromUrl ()
        start () |> Promise.start)

    if pinned then
        report "viewed-date" "pinned to a committed capture"
    else
        report "viewed-date" (viewedDate ())

/// Wires the tablist.
///
/// Follows the WAI-ARIA tabs pattern rather than approximating it: exactly one
/// tab is in the tab order at a time (`tabindex` 0/-1), arrows move selection,
/// Home/End jump to the ends. A row of buttons that merely toggles `hidden` is
/// not a tablist to a screen reader, and this page has three surfaces that say
/// contradictory things — knowing which one you are on is load-bearing.
let private wireTabs () =
    let ids = [ "tab-tonight"; "tab-scoreboard"; "tab-field-pick"; "tab-scout-pick"; "tab-deep-cuts"; "tab-pickem"; "tab-weather"; "tab-stats"; "tab-lineups"; "tab-briefs"; "tab-draw"; "tab-metrics"; "tab-verify" ]

    let tabs () =
        ids |> List.choose (fun id ->
            match document.getElementById id with
            | null -> None
            | node -> Some node)

    /// THE STRIP SCROLLS SIDEWAYS, AND NOW SAYS SO.
    ///
    /// At 390px the eleven tabs are 917px wide in a 351px strip: Metrics sits at
    /// x=790 and Verify past it. The scroller is the Viewport spec's prescribed
    /// treatment (see `.tabs` in index.html), but its scrollbar is hidden, so
    /// nothing said the row went on. On 2026-10-21 the owner reported Metrics
    /// as "non-selectable" on a phone. `data-more-left` / `data-more-right` mark
    /// which edges have tabs past them, and the CSS fades those edges.
    let markEdges () =
        match document.querySelector ".tabs" with
        | null -> ()
        | node ->
            let s = node :?> Browser.Types.HTMLElement
            let mark name on =
                if on then s.setAttribute (name, "") else s.removeAttribute name
            // 1px of slack: scrollLeft is fractional at non-integer zoom.
            mark "data-more-left" (s.scrollLeft > 1.0)
            mark "data-more-right" (s.scrollLeft + s.clientWidth < s.scrollWidth - 1.0)

    /// Bring the selected tab fully into the strip's view, clear of the fade.
    ///
    /// HORIZONTAL ONLY, by setting `scrollLeft` on the strip. `scrollIntoView`
    /// would also move the page vertically, and tab-check asserts that stepping
    /// tabs leaves `scrollY` alone. `.tabs` is sticky, so it is the offsetParent
    /// of its buttons and `offsetLeft` is measured from its own edge.
    let reveal (target: Browser.Types.HTMLElement) =
        match document.querySelector ".tabs" with
        | null -> ()
        | node ->
            let s = node :?> Browser.Types.HTMLElement
            // The width of the fade in index.html (2.5rem at 16px).
            let fade = 40.0
            let left = target.offsetLeft
            let right = left + target.offsetWidth
            if left - fade < s.scrollLeft then s.scrollLeft <- max 0.0 (left - fade)
            elif right + fade > s.scrollLeft + s.clientWidth then s.scrollLeft <- right + fade - s.clientWidth
            markEdges ()

    /// TONIGHT lazy load of the draw. The draw makes its own network call and is opened only from its tab, so the one-page view loads it
    /// when its section first comes within two screens of the viewport. Weather needs nothing here: an unpinned render already calls
    /// loadWeatherOnce itself (see the `queryParam "data"` gate in `start`), and a pinned one must not touch the network. A scroll listener
    /// and getBoundingClientRect, not a new binding.
    let mutable lazyWired = false
    let lazyInView () =
        if not (isNull (document.body.getAttribute "data-view")) then
            let near (id: string) =
                match document.getElementById id with
                | null -> false
                | el -> el.getBoundingClientRect().top < window.innerHeight * 2.0
            if near "panel-draw" then loadDrawOnce ()

    let setTonight (on: bool) =
        if on then document.body.setAttribute ("data-view", "tonight")
        else document.body.removeAttribute "data-view"
        let stacked = document.querySelectorAll "[data-stack]"
        for i in 0 .. stacked.length - 1 do
            let panel = stacked.[i] :?> Browser.Types.HTMLElement
            // Stacked together they are labelled regions, not tabpanels: a tabpanel is the one panel its tab controls.
            panel.setAttribute ("role", (if on then "region" else "tabpanel"))
            if on then panel.removeAttribute "hidden"
        if on then
            if not lazyWired then
                lazyWired <- true
                window.addEventListener ("scroll", fun _ -> lazyInView ())
            lazyInView ()

    /// `focusIt` is false when the selection comes from the URL rather than
    /// from the user — on boot, and on back/forward. Focusing then would steal
    /// focus from wherever the reader actually is and scroll the tab strip,
    /// which is a page that grabs at you for no reason you initiated.
    let selectWith (focusIt: bool) (target: Browser.Types.HTMLElement) =
        for tab in tabs () do
            let selected = tab.id = target.id
            tab.setAttribute ("aria-selected", (if selected then "true" else "false"))
            tab.setAttribute ("tabindex", (if selected then "0" else "-1"))
            if selected && tab.id = "tab-weather" then loadWeatherOnce ()
            if selected && tab.id = "tab-draw" then loadDrawOnce ()
            if selected && tab.id = "tab-lineups" then loadLineupsOnce ()
            if selected && tab.id = "tab-metrics" then loadMetricsOnce ()
            if selected && tab.id = "tab-verify" then loadVerifyOnce ()
            match document.getElementById (tab.getAttribute "aria-controls") with
            | null -> ()
            | panel ->
                if selected then panel.removeAttribute "hidden"
                else panel.setAttribute ("hidden", "true")
        setTonight (target.id = "tab-tonight")
        // REPLACE, NEVER PUSH. Arrow keys move selection on every press, so a
        // pushState here would put seven entries in the history for one sweep
        // of the tab strip and leave the back button unable to reach the
        // previous DATE, which is the only navigation on this page a reader
        // actually means. The tab is view state: addressable, not a step.
        window.history.replaceState (null, "", window.location.pathname + withTab window.location.search (slugOf target.id))
        syncTitle ()
        reveal target
        if focusIt then target.focus ()

    let select = selectWith true

    let step (from: Browser.Types.HTMLElement) (delta: int) =
        let all = tabs ()
        match all |> List.tryFindIndex (fun t -> t.id = from.id) with
        | None -> ()
        // Wraps, per the pattern. Clamping would leave the last arrow press
        // doing nothing, which reads as a broken control rather than an edge.
        | Some i -> select all.[((i + delta) % all.Length + all.Length) % all.Length]

    // Applied on boot and on every back/forward. `start ()` re-renders the
    // slate but does not touch the tab strip, so without this the URL and the
    // visible surface drift apart after a single Back press.
    applyTabFromUrl <-
        fun () ->
            let want = tabIdOf (tabOf window.location.search)
            match tabs () |> List.tryFind (fun t -> t.id = want) with
            | Some t -> selectWith false t
            | None -> ()   // an unknown slug leaves the current surface alone

    // The edges change when the strip scrolls, when the viewport resizes, and
    // when the web font lands and the tabs change width.
    match document.querySelector ".tabs" with
    | null -> ()
    | strip -> strip.addEventListener ("scroll", fun _ -> markEdges ())
    window.addEventListener ("resize", fun _ -> markEdges ())
    window.addEventListener ("load", fun _ -> markEdges ())
    markEdges ()

    for tab in tabs () do
        tab.addEventListener ("click", fun _ -> select tab)
        tab.addEventListener ("keydown", fun ev ->
            let key = (ev :?> Browser.Types.KeyboardEvent).key
            match key with
            | "ArrowRight" -> ev.preventDefault (); step tab 1
            | "ArrowLeft" -> ev.preventDefault (); step tab -1
            | "Home" -> ev.preventDefault (); select (List.head (tabs ()))
            | "End" -> ev.preventDefault (); select (List.last (tabs ()))
            | _ -> ())

wireTabs ()
wireDateNav ()
// After both, because it needs the tablist wired and the hook set. Without
// focus: a page that grabs focus on load is a page fighting the reader.
applyTabFromUrl ()
start () |> Promise.start
