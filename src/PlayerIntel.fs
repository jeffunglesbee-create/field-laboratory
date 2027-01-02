/// Player analyses (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md, step 5): what changed over a player's last five
/// matches, which way a figure went across the matches, how the player stands against others in the same position and
/// league, and what the player did in one match.
///
/// Everything is computed from player rows as the relay's `bsd_player_match` table stores them (the plan's step 3),
/// one row for a player in a match. A value that was not recorded is unknown, never 0, and a match where it is unknown
/// is left out of that figure. Only league, cup and playoff matches count; a match with nothing marking its
/// competition is left out and listed, never guessed.
///
/// The figures, the windows and the cutoff are fixed in this file, before any player is looked at. Every change,
/// direction and comparison has to beat chance. Whole matches are moved (which five are the latest, the order they
/// were played in, which player they belong to), so a match's figures stay together, and a figure passes only when at
/// most 1 arrangement in 60 moves ANY figure as far as that one really moved, each in units of its own spread. The 1
/// in 20 the laboratory uses elsewhere is split evenly across the three analyses. The order test and the cutoff are
/// the team trend's (`Trend.orders`, `Trend.leftToChance`).
///
/// What a match adds to a figure is counted against the rate of the whole set: shots above or below what the minutes
/// played would give at the set's own shots a minute. A window's sum of those is what moves when matches are
/// rearranged, so a figure per 90 minutes carries its minutes and a few minutes cannot swing it.
module PlayerIntel

open Intelligence
open Thoth.Json

// --- the rows ------------------------------------------------------------------

type Position =
    | Goalkeeper
    | Defender
    | Midfielder
    | Forward

/// What kind of match a row is of. The first three count.
type MatchKind =
    | League
    | Cup
    | Playoff
    | Preseason
    | Friendly
    /// Nothing marks the competition or the kind of match. Left out and listed, never guessed.
    | Unmarked

/// One player in one match, as `bsd_player_match` stores it. `None` is "not recorded".
type Row =
    { Event: int
      /// When the match was played, ISO-8601 UTC, so the earlier of two sorts first.
      Day: string
      Competition: string
      Kind: MatchKind
      /// When the row was written.
      ReadAt: string
      Minutes: float option
      Started: bool option
      Position: Position option
      Shots: float option
      OnTarget: float option
      Xg: float option
      Goals: float option
      Assists: float option
      Passes: float option
      Tackles: float option
      Interceptions: float option
      DuelsWon: float option
      DuelsLost: float option
      Yellow: float option
      Red: float option
      /// The opponent's points a match, when the caller knows it. Read by the evidence test only.
      OpponentPoints: float option
      /// Whether a player of either side was sent off, when the caller knows it. Read by the evidence test only.
      SendingOff: bool option }

/// One shot of the match `oneMatch` describes, already read by the relay's shot rules.
type Shot =
    { OfEvent: int
      Minute: int
      Added: int
      Worth: float option
      Target: bool
      Scored: bool }

type Input =
    { Player: Subject
      Rows: Row list
      /// The league the comparison is made in, and every other player's rows in it, by player id.
      League: string
      Others: (string * Row list) list
      Shots: Shot list
      /// Where the caller read the opponents' points and the sendings-off.
      Context: SourceRef option }

type Analysis =
    | LastFive
    | Direction
    | Against
    | InOneMatch

type Entry =
    { Analysis: Analysis
      /// The figure's key; empty for one match.
      Figure: string
      Outcome: Outcome
      /// How many matches the answer rests on.
      Matches: int
      /// The day of the last match it uses.
      LastMatch: string option
      /// What an `Insufficient` answer is short of: matches, minutes or players.
      Lacking: string }

type Read =
    { Entries: Entry list
      /// What was left out of every count, in words.
      LeftOut: string list }

// --- what is fixed before any player is looked at -------------------------------

/// The latest matches that are set against the ones before.
let latest = 5

/// The cutoff for each of the three analyses: the laboratory's 1 in 20, split evenly across them.
let oneIn = 60

/// The most ways of choosing matches that are all tried; past it, this many are drawn from the fixed start.
let private arrangements = 20000

/// The league minutes asked of the player and of everyone compared with.
let private enoughToCompare = 450.0

/// The fewest other players a comparison is made against.
let private fewestOthers = 10

/// Opponents count as about as strong when their points a match differ by less than this between the two sides.
let private alike = 0.25

/// A figure per 90 minutes rests on too little below this many minutes on either side.
let private enoughMinutes = 90.0

/// Each `Needs` is the smallest sample that can pass: 8 matches have 56 ways to choose five, fewer than 60; 4 matches
/// have 24 orders; and 450 minutes are five full matches.
let private changeMethod: Method = { Name = "the last five matches against the ones before"; Version = 1; Needs = 9 }
let private directionMethod: Method = { Name = "the direction across the matches"; Version = 1; Needs = 5 }
let private againstMethod: Method = { Name = "against the same position in the same league"; Version = 1; Needs = 5 }
let private matchMethod: Method = { Name = "one match, read off its row"; Version = 1; Needs = 1 }

/// The competitions the relay stores player rows for, and the kind of match each is.
let private kinds =
    [ "epl", League
      "mls", League
      "eflchamp", League
      "laliga", League
      "seriea", League
      "bundesliga", League
      "ligue1", League
      "eflcup", Cup
      "ucl", Cup
      "europa", Cup
      "conference", Cup ]

/// The kind of match a stored competition key stands for. A key that is not one of the eleven is `Unmarked`: the
/// provider has no field for friendly or preseason (the plan's step 1), so nothing else is assumed.
let kindOfCompetition (competition: string) : MatchKind =
    kinds
    |> List.tryFind (fun (key, _) -> key = competition)
    |> Option.map snd
    |> Option.defaultValue Unmarked

// --- words ---------------------------------------------------------------------

let private thousands (n: int) =
    if n < 1000 then string n
    elif n < 1000000 then sprintf "%d,%03d" (n / 1000) (n % 1000)
    else sprintf "%d,%03d,%03d" (n / 1000000) (n / 1000 % 1000) (n % 1000)

let private whole (v: float) = thousands (int (round v))

let private some (n: int) (one: string) (many: string) =
    sprintf "%s %s" (thousands n) (if n = 1 then one else many)

let private tenth (v: float) = sprintf "%.1f" v
let private hundredth (v: float) = sprintf "%.2f" v

let private dayOf (r: Row) =
    if r.Day.Length >= 10 then r.Day.Substring(0, 10) else r.Day

let private word (p: Position) =
    match p with
    | Goalkeeper -> "goalkeeper"
    | Defender -> "defender"
    | Midfielder -> "midfielder"
    | Forward -> "forward"

let private words (p: Position) = word p + "s"

/// Where a position sits on the line the position figure uses.
let private lineOf (p: Position) =
    match p with
    | Goalkeeper -> 0.0
    | Defender -> 1.0
    | Midfielder -> 2.0
    | Forward -> 3.0

// --- the figures ---------------------------------------------------------------

type private Figure =
    { Key: string
      Name: string
      Up: string
      Down: string
      /// Read by the direction and the comparison: the figures per 90 minutes and the share of duels won.
      Rate: bool
      /// What a match adds to the top of the figure and to the bottom, when both are recorded.
      Parts: Row -> (float * float) option
      Value: float -> float -> float
      /// The figure over some matches, in words, from its top and its bottom.
      Tell: float -> float -> string }

let private per90 (key: string) (name: string) (rate: float -> string) (tally: float -> string) (count: Row -> float option) : Figure =
    { Key = key
      Name = name + " per 90 minutes"
      Up = "rose"
      Down = "fell"
      Rate = true
      Parts =
        fun r ->
            match r.Minutes, count r with
            | Some minutes, Some value -> Some(value, minutes)
            | _ -> None
      Value = fun top bottom -> 90.0 * top / bottom
      Tell =
        fun top bottom ->
            sprintf "%s %s per 90 minutes (%s in %s minutes)" (rate (90.0 * top / bottom)) name (tally top) (whole bottom) }

/// The thirteen figures, in the order they are checked. The keys are the definition's measures
/// (scripts/player-measures.mjs); chances created is not one of them, so it is not here.
let private figures: Figure list =
    [ { Key = "minutes"
        Name = "minutes a match"
        Up = "rose"
        Down = "fell"
        Rate = false
        Parts = fun r -> r.Minutes |> Option.map (fun minutes -> minutes, 1.0)
        Value = fun top bottom -> top / bottom
        Tell =
          fun top bottom ->
              sprintf "%.0f minutes a match (%s in %s)" (top / bottom) (whole top) (some (int bottom) "match" "matches") }
      { Key = "start"
        Name = "share of matches started"
        Up = "rose"
        Down = "fell"
        Rate = false
        Parts = fun r -> r.Started |> Option.map (fun started -> (if started then 1.0 else 0.0), 1.0)
        Value = fun top bottom -> top / bottom
        Tell = fun top bottom -> sprintf "%s of %s started" (whole top) (some (int bottom) "match" "matches") }
      { Key = "position"
        Name = "position"
        Up = "moved forward"
        Down = "moved back"
        Rate = false
        Parts = fun r -> r.Position |> Option.map (fun position -> lineOf position, 1.0)
        Value = fun top bottom -> top / bottom
        Tell =
          fun top bottom ->
              sprintf
                  "an average place of %.1f on a line where defence is 1, midfield 2 and attack 3 (%s)"
                  (top / bottom)
                  (some (int bottom) "match" "matches") }
      per90 "shot" "shots" tenth whole (fun r -> r.Shots)
      per90 "on_target" "shots on target" tenth whole (fun r -> r.OnTarget)
      per90 "xg" "expected goals" hundredth hundredth (fun r -> r.Xg)
      per90 "goal" "goals" hundredth whole (fun r -> r.Goals)
      per90 "assist" "assists" hundredth whole (fun r -> r.Assists)
      per90 "pass" "passes" tenth whole (fun r -> r.Passes)
      per90 "tackle" "tackles" tenth whole (fun r -> r.Tackles)
      per90 "interception" "interceptions" tenth whole (fun r -> r.Interceptions)
      per90 "card" "cards" hundredth whole (fun r ->
          match r.Yellow, r.Red with
          | Some yellow, Some red -> Some(yellow + red)
          | _ -> None)
      { Key = "duel"
        Name = "share of duels won"
        Up = "rose"
        Down = "fell"
        Rate = true
        Parts =
          fun r ->
              match r.DuelsWon, r.DuelsLost with
              | Some won, Some lost -> Some(won, won + lost)
              | _ -> None
        Value = fun top bottom -> top / bottom
        Tell = fun top bottom -> sprintf "%.0f%% of duels won (%s of %s)" (100.0 * top / bottom) (whole top) (whole bottom) } ]

/// The keys of the figures, in the order they are checked.
let figureKeys: string list = figures |> List.map (fun f -> f.Key)

/// The top and the bottom of a figure over some matches, and in how many of them it is recorded.
let private sumsOf (figure: Figure) (rows: Row list) : float * float * int =
    rows
    |> List.fold
        (fun (top, bottom, recorded) r ->
            match figure.Parts r with
            | Some(t, b) -> top + t, bottom + b, recorded + 1
            | None -> top, bottom, recorded)
        (0.0, 0.0, 0)

/// What each match adds above or below the rate of the whole set. A match where the figure is not recorded adds nothing.
let private excessOf (figure: Figure) (rows: Row[]) : float[] =
    let parts = rows |> Array.map (fun r -> figure.Parts r |> Option.defaultValue (0.0, 0.0))
    let top = parts |> Array.sumBy fst
    let bottom = parts |> Array.sumBy snd
    let rate = if bottom = 0.0 then 0.0 else top / bottom
    parts |> Array.map (fun (t, b) -> t - rate * b)

/// A figure that is the same in every match has nothing to rearrange and is not one of those checked together.
let private varies (values: float[]) =
    values |> Array.exists (fun v -> abs (v - values.[0]) > 1e-9)

// --- facts ---------------------------------------------------------------------

let private sourceOf (field: string) (r: Row) : SourceRef =
    { Provider = "bsd"
      From = sprintf "bsd_player_match, event %d" r.Event
      Field = field
      FetchedAt = r.ReadAt }

/// What one match's row says toward a figure.
let private told (figure: Figure) (r: Row) : Datum option =
    figure.Parts r
    |> Option.map (fun (top, bottom) ->
        Reported(sprintf "%s: %s over %s on %s" figure.Key (string top) (string bottom) (dayOf r), top, sourceOf figure.Key r))

/// A fact worked out from the matches it rests on. `None` when there is nothing under it.
let private worked (statement: string) (value: float) (how: string) (under: Datum list) : Datum option =
    match under with
    | first :: rest -> Some(Computed(statement, value, how, first, rest))
    | [] -> None

// --- which matches count -------------------------------------------------------

let private countsFor (r: Row) =
    match r.Kind with
    | League
    | Cup
    | Playoff -> true
    | Preseason
    | Friendly
    | Unmarked -> false

/// The day of the last match among some, oldest first.
let private lastDay (rows: Row list) : string option = rows |> List.tryLast |> Option.map dayOf

/// The rows that count, oldest first, and what was left out, in words.
let private counted (rows: Row list) : Row list * string list =
    let friendly = rows |> List.filter (fun r -> r.Kind = Preseason || r.Kind = Friendly)
    let unmarked = rows |> List.filter (fun r -> r.Kind = Unmarked)

    rows |> List.filter countsFor |> List.sortBy (fun r -> r.Day, r.Event),
    [ if not friendly.IsEmpty then
          sprintf
              "%s left out: only league, cup and playoff matches count"
              (some friendly.Length "preseason or friendly match" "preseason or friendly matches")
      if not unmarked.IsEmpty then
          sprintf
              "%s with no competition marked left out, not guessed: %s"
              (some unmarked.Length "match" "matches")
              (unmarked |> List.map (fun r -> sprintf "event %d" r.Event) |> String.concat ", ") ]

// --- the chance test for a choice of matches -------------------------------------

/// How many ways there are to choose `take` of `from`, or `None` past the most that are all tried.
let private waysToChoose (from: int) (take: int) : int option =
    let fewer = min take (from - take)
    let mutable ways = 1.0
    let mutable within = true

    for i in 1 .. fewer do
        if within then
            // Each step is itself a count of ways, so it is a whole number and only grows.
            ways <- ways * float (from - fewer + i) / float i

            if ways > float arrangements then
                within <- false

    if within then Some(int (round ways)) else None

/// For each figure: in how many ways of choosing as many matches some figure's chosen matches sum at least as far from
/// the set's own rate, in units of its own spread, as that figure's really chosen matches do. Every way is tried when
/// there are few enough, the one that happened among them; past that, ways are drawn from the fixed start.
let private chosenAsFar (values: float[][]) (chosen: int[]) : int[] * Trend.Tried =
    let total = values.[0].Length
    let take = chosen.Length
    let means = values |> Array.map (fun figure -> Array.sum figure / float total)

    let scales =
        Array.map2
            (fun (figure: float[]) mean ->
                let spread = figure |> Array.sumBy (fun v -> (v - mean) * (v - mean))
                sqrt (float take * float (total - take) / (float total * float (total - 1)) * spread))
            values
            means

    let far (k: int) (picked: int[]) =
        if scales.[k] = 0.0 then
            0.0
        else
            let mutable sum = 0.0

            for i in 0 .. take - 1 do
                sum <- sum + values.[k].[picked.[i]]

            abs (sum - float take * means.[k]) / scales.[k]

    let seen = Array.init values.Length (fun k -> far k chosen)
    let hits = Array.zeroCreate<int> values.Length
    let each = Array.zeroCreate<float> values.Length

    let count (picked: int[]) =
        let mutable farthest = 0.0

        for k in 0 .. values.Length - 1 do
            each.[k] <- far k picked

            if each.[k] > farthest then
                farthest <- each.[k]

        // The safeguard against many checks: a figure is set against the farthest ANY figure went, not its own place.
        for k in 0 .. values.Length - 1 do
            if farthest >= seen.[k] - 1e-9 then
                hits.[k] <- hits.[k] + 1

    match waysToChoose total take with
    | Some ways ->
        let picked = Array.init take id
        let mutable more = true

        while more do
            count picked
            // The next choice in order: move the last place that can still move, and line the later ones up behind it.
            let mutable i = take - 1

            while i >= 0 && picked.[i] = total - take + i do
                i <- i - 1

            if i < 0 then
                more <- false
            else
                picked.[i] <- picked.[i] + 1

                for j in i + 1 .. take - 1 do
                    picked.[j] <- picked.[j - 1] + 1

        hits, Trend.Every ways
    | None ->
        let below = Trend.draws ()
        let places = Array.init total id
        let picked = Array.zeroCreate<int> take

        for _ in 1 .. arrangements do
            for t in 0 .. take - 1 do
                let j = t + below (total - t)
                let held = places.[t]
                places.[t] <- places.[j]
                places.[j] <- held
                picked.[t] <- places.[t]

            count picked

        hits, Trend.Sampled arrangements

/// "one of the 13 figures", or "the figure" when it was checked alone.
let private anyOf (together: int) =
    if together = 1 then "the figure" else sprintf "one of the %d figures" together

/// The chance test's result in words. `ways` names what was rearranged: "ways to choose 5 of the 20 matches".
let private chanceWords (tried: Trend.Tried) (ways: string) (hits: int) (together: int) : string =
    match tried with
    | Trend.Every every ->
        sprintf
            "Of all %s %s, %s"
            (thousands every)
            ways
            (if hits <= 1 then
                 sprintf "only the one that happened moves %s as far" (anyOf together)
             else
                 sprintf "%s move %s as far, the one that happened among them" (thousands hits) (anyOf together))
    | Trend.Sampled drawn ->
        sprintf
            "Of %s %s, drawn from a fixed start, %s"
            (thousands drawn)
            ways
            (match hits with
             | 0 -> sprintf "none moves %s as far" (anyOf together)
             | 1 -> sprintf "1 moves %s as far" (anyOf together)
             | several -> sprintf "%s move %s as far" (thousands several) (anyOf together))

let private togetherNote (together: int) =
    if together = 1 then
        "1 figure was checked"
    else
        sprintf "%d figures of the same matches were checked together, and the bar is for all of them at once" together

let private squadOnly =
    "A match the player was not in the squad for has no row, so it is not one of the matches counted"

let private unrecordedNote (recorded: int) (n: int) : string list =
    [ if recorded < n then
          sprintf "Not recorded in %d of the %d matches; those are left out of this figure" (n - recorded) n ]

// --- the evidence test ---------------------------------------------------------

let private opponents = "the opponents in those matches were weaker or stronger"
let private role = "a different position on the pitch"
let private sentOff = "a sending-off changed one of the matches"
let private fewMinutes = "too few minutes to go on"
let private teamStrength = "the team's strength rather than the player's own play"

let private untested (explanation: string) : Alternative =
    { Explanation = explanation
      Test = Untested }

/// The other explanations a change or a direction in this figure is set beside. A change of position is not set
/// beside the position figure, and too few minutes only beside a figure that is counted per minute or per duel.
let private othersFor (figure: Figure) : Alternative * Alternative list =
    let all =
        [ yield opponents
          if figure.Key <> "position" then
              yield role
          yield sentOff
          if figure.Rate then
              yield fewMinutes ]

    untested (List.head all), List.map untested (List.tail all)

/// One side of what a claim sets against each other, and what it is called.
type private Side = { Of: Row list; Called: string }

/// The position a player played most minutes in. The earlier one when two are level.
let private mainPosition (rows: Row list) : Position option =
    rows
    |> List.choose (fun r ->
        match r.Position, r.Minutes with
        | Some position, Some minutes when minutes > 0.0 -> Some(position, minutes)
        | _ -> None)
    |> List.groupBy fst
    |> List.map (fun (position, played) -> position, played |> List.sumBy snd)
    |> List.sortByDescending snd
    |> List.tryHead
    |> Option.map fst

let private opponentsTest (context: SourceRef option) (near: Side) (far: Side) : Test =
    match context with
    | None -> Untested
    | Some from ->
        let pointsOf (side: Side) =
            side.Of
            |> List.choose (fun r ->
                r.OpponentPoints
                |> Option.map (fun points ->
                    Reported(
                        sprintf "The opponent on %s took %.2f points a match" (dayOf r) points,
                        points,
                        { from with Field = "points a match" }
                    )))

        let nearTold, farTold = pointsOf near, pointsOf far

        match nearTold @ farTold with
        | first :: rest when nearTold.Length = near.Of.Length && farTold.Length = far.Of.Length && not nearTold.IsEmpty && not farTold.IsEmpty ->
            let mean (under: Datum list) = (under |> List.sumBy valueOf) / float under.Length
            let gap = mean nearTold - mean farTold

            let fact =
                Computed(
                    sprintf "The opponents took %.2f points a match in %s and %.2f in %s" (mean nearTold) near.Called (mean farTold) far.Called,
                    gap,
                    "mean of the opponents' points a match on each side",
                    first,
                    rest
                )

            if abs gap < alike then RuledOut fact else StillPossible fact
        | _ -> Untested

let private roleTest (near: Side) (far: Side) : Test =
    let under =
        near.Of @ far.Of
        |> List.choose (fun r ->
            match r.Position, r.Minutes with
            | Some position, Some minutes when minutes > 0.0 ->
                Some(Reported(sprintf "%.0f minutes as a %s on %s" minutes (word position) (dayOf r), minutes, sourceOf "position" r))
            | _ -> None)

    match mainPosition near.Of, mainPosition far.Of, under with
    | Some here, Some there, first :: rest when here = there ->
        RuledOut(
            Computed(
                sprintf "Most minutes were played as a %s in %s and in %s" (word here) near.Called far.Called,
                lineOf here,
                "the position with the most minutes on each side",
                first,
                rest
            )
        )
    | Some here, Some there, first :: rest ->
        StillPossible(
            Computed(
                sprintf "Most minutes were played as a %s in %s and as a %s in %s" (word here) near.Called (word there) far.Called,
                lineOf here - lineOf there,
                "the position with the most minutes on each side",
                first,
                rest
            )
        )
    | _ -> Untested

let private sentOffTest (context: SourceRef option) (near: Side) (far: Side) : Test =
    let rows = near.Of @ far.Of

    // Whether a player was sent off in the match, and who says so. The player's own red card is in the row.
    let known (r: Row) : (bool * SourceRef) option =
        match r.Red, r.SendingOff, context with
        | Some red, _, _ when red > 0.0 -> Some(true, sourceOf "red" r)
        | _, Some sent, Some from -> Some(sent, { from with Field = "sending-off" })
        | _ -> None

    let answers = rows |> List.map (fun r -> r, known r)

    let say (r: Row) (sent: bool) (from: SourceRef) =
        Reported(
            sprintf "%s in the match of %s" (if sent then "A player was sent off" else "No player was sent off") (dayOf r),
            (if sent then 1.0 else 0.0),
            from
        )

    let sent =
        answers
        |> List.choose (fun (r, answer) ->
            match answer with
            | Some(true, from) -> Some(r, say r true from)
            | _ -> None)

    match sent with
    | (_, first) :: rest ->
        StillPossible(
            Computed(
                sprintf
                    "A player was sent off in %d of the %d matches: %s"
                    sent.Length
                    rows.Length
                    (sent |> List.map (fst >> dayOf) |> String.concat ", "),
                float sent.Length,
                "the matches with a sending-off, counted",
                first,
                List.map snd rest
            )
        )
    | [] ->
        let clear =
            answers
            |> List.choose (fun (r, answer) ->
                match answer with
                | Some(false, from) -> Some(say r false from)
                | _ -> None)

        match clear with
        | first :: rest when clear.Length = rows.Length ->
            RuledOut(
                Computed(
                    sprintf "No player was sent off in any of the %d matches" rows.Length,
                    0.0,
                    "the matches with a sending-off, counted",
                    first,
                    rest
                )
            )
        | _ -> Untested

let private minutesTest (near: Side) (far: Side) : Test =
    let playedIn (side: Side) =
        side.Of
        |> List.choose (fun r ->
            r.Minutes
            |> Option.map (fun minutes -> Reported(sprintf "%.0f minutes on %s" minutes (dayOf r), minutes, sourceOf "minutes" r)))

    let nearTold, farTold = playedIn near, playedIn far

    match nearTold @ farTold with
    | first :: rest ->
        let nearSum = nearTold |> List.sumBy valueOf
        let farSum = farTold |> List.sumBy valueOf

        let fact =
            Computed(
                sprintf "%s minutes were played in %s and %s in %s" (whole nearSum) near.Called (whole farSum) far.Called,
                min nearSum farSum,
                "minutes summed over the matches on each side",
                first,
                rest
            )

        if nearSum >= enoughMinutes && farSum >= enoughMinutes then
            RuledOut fact
        else
            StillPossible fact
    | [] -> Untested

/// Evidence evaluation for a change or a direction: what the rows and the caller's context say about each other
/// explanation the claim is set beside. An explanation nothing can be said about stays not tested.
let private weighed (context: SourceRef option) (near: Side) (far: Side) (outcome: Outcome) : Outcome =
    match outcome with
    | Found finding ->
        finding
        |> testAlternative opponents (opponentsTest context near far)
        |> testAlternative role (roleTest near far)
        |> testAlternative sentOff (sentOffTest context near far)
        |> testAlternative fewMinutes (minutesTest near far)
        |> Found
    | other -> other

// --- the three analyses --------------------------------------------------------

let private entry (analysis: Analysis) (figure: Figure) (matches: int) (last: string option) (lacking: string) (outcome: Outcome) : Entry =
    { Analysis = analysis
      Figure = figure.Key
      Outcome = outcome
      Matches = matches
      LastMatch = last
      Lacking = lacking }

/// Change: the last five matches against the ones before, every figure.
let private lastFive (input: Input) (rows: Row list) : Entry list =
    let n = rows.Length
    let last = lastDay rows
    let need = changeMethod.Needs

    if n < need then
        figures |> List.map (fun f -> entry LastFive f n last "matches" (Insufficient(n, need)))
    else
        let all = Array.ofList rows
        let recent = rows |> List.skip (n - latest)
        let earlier = rows |> List.take (n - latest)
        let chosen = Array.init latest (fun i -> n - latest + i)
        let excess = figures |> List.map (fun f -> f, excessOf f all)
        let checkedTogether = excess |> List.filter (fun (_, values) -> varies values)
        let together = checkedTogether.Length

        let hits, tried =
            if checkedTogether.IsEmpty then
                [||], Trend.Every 1
            else
                chosenAsFar (checkedTogether |> List.map snd |> Array.ofList) chosen

        let near: Side =
            { Of = recent
              Called = sprintf "the last %d matches" latest }

        let far: Side =
            { Of = earlier
              Called = sprintf "the %d matches before" (n - latest) }

        excess
        |> List.map (fun (f, values) ->
            let _, bottom, recorded = sumsOf f rows
            let topNear, bottomNear, _ = sumsOf f recent
            let topFar, bottomFar, _ = sumsOf f earlier

            let outcome =
                if bottom = 0.0 then
                    Unavailable(sprintf "%s: not recorded in any of the %d matches" f.Name n)
                elif bottomNear = 0.0 || bottomFar = 0.0 then
                    NotApplicable(
                        sprintf "%s: nothing to count it from in %s" f.Name (if bottomNear = 0.0 then near.Called else far.Called)
                    )
                else
                    match checkedTogether |> List.tryFindIndex (fun (g, _) -> g.Key = f.Key) with
                    | None -> NothingNotable(sprintf "%s: no match differs from the others" f.Name)
                    | Some k ->
                        let chance = chanceWords tried (sprintf "ways to choose %d of the %d matches" latest n) hits.[k] together

                        if Trend.leftToChance oneIn tried hits.[k] then
                            NothingNotable(
                                sprintf "%s: %s in %s and %s in %s. %s" f.Name (f.Tell topNear bottomNear) near.Called (f.Tell topFar bottomFar) far.Called chance
                            )
                        else
                            let moved = chosen |> Array.sumBy (fun i -> values.[i])
                            let how = "summed over the matches where it is recorded"

                            match
                                worked (sprintf "In %s: %s" near.Called (f.Tell topNear bottomNear)) (f.Value topNear bottomNear) how (recent |> List.choose (told f)),
                                worked (sprintf "In %s: %s" far.Called (f.Tell topFar bottomFar)) (f.Value topFar bottomFar) how (earlier |> List.choose (told f)),
                                worked
                                    chance
                                    (Trend.shareAsFar tried hits.[k])
                                    "whole matches moved together, each figure in units of its own spread"
                                    (rows |> List.choose (told f))
                            with
                            | Some nearFact, Some farFact, Some chanceFact ->
                                let first, rest = othersFor f

                                conclude
                                    changeMethod
                                    n
                                    { Subjects = input.Player, []
                                      Claim =
                                        Inferred(
                                            sprintf
                                                "%s's %s %s over the last %d matches"
                                                (nameOf input.Player)
                                                f.Name
                                                (if moved > 0.0 then f.Up else f.Down)
                                                latest,
                                            "The last matches differ from the ones before by more than rearranging the same matches explains",
                                            first,
                                            rest
                                        )
                                      Facts = nearFact, [ farFact; chanceFact ]
                                      Window = Named Journalism.ThisSeason
                                      Limits =
                                        [ sprintf "The last %d matches against the ones before; it does not say when the change came or why" latest
                                          sprintf "A change that more than 1 arrangement of the same matches in %d would match is not reported" oneIn
                                          togetherNote together
                                          "The arrangements treat matches as interchangeable, so a run of weak opponents is not chance; that is for the evidence test"
                                          squadOnly ]
                                        @ unrecordedNote recorded n }
                                |> weighed input.Context near far
                            | _ -> Unavailable(sprintf "%s: nothing under the figure" f.Name)

            entry LastFive f n last "matches" outcome)

/// Trend: which way each figure per 90 minutes went across the matches, by the team trend's order test.
let private direction (input: Input) (rows: Row list) : Entry list =
    let rates = figures |> List.filter (fun f -> f.Rate)
    let n = rows.Length
    let last = lastDay rows
    let need = directionMethod.Needs

    if n < need then
        rates |> List.map (fun f -> entry Direction f n last "matches" (Insufficient(n, need)))
    else
        let all = Array.ofList rows
        let half = n / 2
        let early = rows |> List.take half
        let late = rows |> List.skip half
        let excess = rates |> List.map (fun f -> f, excessOf f all)
        let checkedTogether = excess |> List.filter (fun (_, values) -> varies values)
        let together = checkedTogether.Length

        let hits, tried =
            if checkedTogether.IsEmpty then
                [], Trend.Every 1
            else
                Trend.orders (checkedTogether |> List.map snd)

        let near: Side =
            { Of = late
              Called = sprintf "the last %d matches" late.Length }

        let far: Side =
            { Of = early
              Called = sprintf "the first %d matches" early.Length }

        excess
        |> List.map (fun (f, values) ->
            let _, bottom, recorded = sumsOf f rows
            let topNear, bottomNear, _ = sumsOf f late
            let topFar, bottomFar, _ = sumsOf f early

            let outcome =
                if bottom = 0.0 then
                    Unavailable(sprintf "%s: not recorded in any of the %d matches" f.Name n)
                elif bottomNear = 0.0 || bottomFar = 0.0 then
                    NotApplicable(
                        sprintf "%s: nothing to count it from in %s" f.Name (if bottomNear = 0.0 then near.Called else far.Called)
                    )
                else
                    match checkedTogether |> List.tryFindIndex (fun (g, _) -> g.Key = f.Key) with
                    | None -> NothingNotable(sprintf "%s: no match differs from the others" f.Name)
                    | Some k ->
                        let own = List.item k hits
                        let chance = chanceWords tried (sprintf "orders of the %d matches" n) own together

                        if Trend.leftToChance oneIn tried own then
                            NothingNotable(
                                sprintf "%s: %s in %s and %s in %s. %s" f.Name (f.Tell topFar bottomFar) far.Called (f.Tell topNear bottomNear) near.Called chance
                            )
                        else
                            let mid = float (n - 1) / 2.0
                            let leaned = values |> Array.mapi (fun i v -> (float i - mid) * v) |> Array.sum
                            let how = "summed over the matches where it is recorded"

                            match
                                worked (sprintf "In %s: %s" far.Called (f.Tell topFar bottomFar)) (f.Value topFar bottomFar) how (early |> List.choose (told f)),
                                worked (sprintf "In %s: %s" near.Called (f.Tell topNear bottomNear)) (f.Value topNear bottomNear) how (late |> List.choose (told f)),
                                worked
                                    chance
                                    (Trend.shareAsFar tried own)
                                    "the match order rearranged, whole matches together, each figure in units of its own spread"
                                    (rows |> List.choose (told f))
                            with
                            | Some farFact, Some nearFact, Some chanceFact ->
                                let first, rest = othersFor f

                                conclude
                                    directionMethod
                                    n
                                    { Subjects = input.Player, []
                                      Claim =
                                        Inferred(
                                            sprintf
                                                "%s's %s %s across the %d matches"
                                                (nameOf input.Player)
                                                f.Name
                                                (if leaned > 0.0 then f.Up else f.Down)
                                                n,
                                            "The matches lean one way in the order they were played by more than rearranging that order explains",
                                            first,
                                            rest
                                        )
                                      Facts = farFact, [ nearFact; chanceFact ]
                                      Window = Named Journalism.ThisSeason
                                      Limits =
                                        Trend.limits oneIn together
                                        @ [ "The line is through what each match adds above or below the rate of all the matches for the minutes played"
                                            squadOnly ]
                                        @ unrecordedNote recorded n }
                                |> weighed input.Context near far
                            | _ -> Unavailable(sprintf "%s: nothing under the figure" f.Name)

            entry Direction f n last "matches" outcome)

let private minutesOf (rows: Row list) =
    rows |> List.sumBy (fun r -> r.Minutes |> Option.defaultValue 0.0)

/// Comparison: the player's league matches against the matches of the others in the same position and league with
/// 450 minutes or more, each figure on its own.
let private against (input: Input) (rows: Row list) : Entry list =
    let rates = figures |> List.filter (fun f -> f.Rate)
    let mine = rows |> List.filter (fun r -> r.Competition = input.League)
    let m = mine.Length
    let last = lastDay mine
    let answer (lacking: string) (outcome: Outcome) = rates |> List.map (fun f -> entry Against f m last lacking outcome)

    if m = 0 then
        answer "matches" (NotApplicable "no league match to compare in")
    else
        match mainPosition mine with
        | None -> answer "matches" (Unavailable "no position is recorded for the league matches")
        | Some position ->
            let minutes = minutesOf mine

            if minutes < enoughToCompare then
                answer "minutes" (Insufficient(int minutes, int enoughToCompare))
            else
                let ownId = (idsOf input.Player |> List.head).Id

                let others =
                    input.Others
                    |> List.filter (fun (id, _) -> id <> ownId)
                    |> List.map (fun (id, theirs) -> id, theirs |> List.filter (fun r -> countsFor r && r.Competition = input.League))
                    |> List.filter (fun (_, theirs) -> mainPosition theirs = Some position && minutesOf theirs >= enoughToCompare)

                if others.Length < fewestOthers then
                    answer "players" (Insufficient(others.Length, fewestOthers))
                else
                    let theirs = others |> List.collect snd
                    let all = Array.ofList (mine @ theirs)
                    let chosen = Array.init m id
                    let excess = rates |> List.map (fun f -> f, excessOf f all)
                    let checkedTogether = excess |> List.filter (fun (_, values) -> varies values)
                    let together = checkedTogether.Length

                    let dealt, tried =
                        if checkedTogether.IsEmpty then
                            [||], Trend.Every 1
                        else
                            chosenAsFar (checkedTogether |> List.map snd |> Array.ofList) chosen

                    let group = some others.Length ("other " + word position) ("other " + words position)

                    let played =
                        mine
                        |> List.choose (fun r ->
                            r.Minutes
                            |> Option.map (fun played -> Reported(sprintf "%.0f minutes on %s" played (dayOf r), played, sourceOf "minutes" r)))

                    excess
                    |> List.map (fun (f, values) ->
                        let topMine, bottomMine, recorded = sumsOf f mine
                        let topTheirs, bottomTheirs, _ = sumsOf f theirs

                        let outcome =
                            if bottomMine = 0.0 || bottomTheirs = 0.0 then
                                NotApplicable(sprintf "%s: nothing to count it from on one side" f.Name)
                            else
                                match checkedTogether |> List.tryFindIndex (fun (g, _) -> g.Key = f.Key) with
                                | None -> NothingNotable(sprintf "%s: no match differs from the others" f.Name)
                                | Some k ->
                                    let chance =
                                        chanceWords
                                            tried
                                            (sprintf "ways to deal %d of the %s player-matches to one player" m (thousands all.Length))
                                            dealt.[k]
                                            together

                                    if Trend.leftToChance oneIn tried dealt.[k] then
                                        NothingNotable(
                                            sprintf "%s: %s against %s for the %s. %s" f.Name (f.Tell topMine bottomMine) (f.Tell topTheirs bottomTheirs) group chance
                                        )
                                    else
                                        let moved = chosen |> Array.sumBy (fun i -> values.[i])
                                        let own = f.Value topMine bottomMine

                                        let each =
                                            others
                                            |> List.choose (fun (_, one) ->
                                                let top, bottom, _ = sumsOf f one
                                                if bottom > 0.0 then Some(f.Value top bottom) else None)

                                        let under = each |> List.filter (fun v -> v < own) |> List.length
                                        let over = each |> List.filter (fun v -> v > own) |> List.length
                                        let how = "summed over the league matches where it is recorded"
                                        let theirTold = theirs |> List.choose (told f)

                                        match
                                            worked (sprintf "%s: %s" (nameOf input.Player) (f.Tell topMine bottomMine)) own how (mine |> List.choose (told f)),
                                            worked (sprintf "The %s with %.0f minutes or more: %s" group enoughToCompare (f.Tell topTheirs bottomTheirs)) (f.Value topTheirs bottomTheirs) how theirTold,
                                            worked
                                                (sprintf "Above %d and below %d of the %d the figure can be counted for" under over each.Length)
                                                (float under)
                                                "each player's own figure, set beside this one"
                                                theirTold,
                                            worked
                                                chance
                                                (Trend.shareAsFar tried dealt.[k])
                                                "whole matches dealt between players, each figure in units of its own spread"
                                                theirTold,
                                            played
                                        with
                                        | Some mineFact, Some theirFact, Some rankFact, Some chanceFact, firstPlayed :: restPlayed ->
                                            conclude
                                                againstMethod
                                                m
                                                { Subjects = input.Player, []
                                                  Claim =
                                                    Inferred(
                                                        sprintf
                                                            "%s stands %s the other %s in the league on %s"
                                                            (nameOf input.Player)
                                                            (if moved > 0.0 then "above" else "below")
                                                            (words position)
                                                            f.Name,
                                                        "The player's matches differ from the others' by more than dealing the same matches out between players explains",
                                                        untested teamStrength,
                                                        [ { Explanation = fewMinutes
                                                            Test =
                                                              RuledOut(
                                                                  Computed(
                                                                      sprintf
                                                                          "%s played %s minutes in the league, and each of those compared played %.0f or more"
                                                                          (nameOf input.Player)
                                                                          (whole minutes)
                                                                          enoughToCompare,
                                                                      minutes,
                                                                      "minutes summed over the league matches",
                                                                      firstPlayed,
                                                                      restPlayed
                                                                  )
                                                              ) } ]
                                                    )
                                                  Facts = mineFact, [ theirFact; rankFact; chanceFact ]
                                                  Window = Named Journalism.ThisSeason
                                                  Limits =
                                                    [ sprintf "Compared with %s in the same league with %.0f minutes or more" group enoughToCompare
                                                      "Positions are the provider's broad ones, so wide and central players are compared together"
                                                      sprintf "A gap that more than 1 dealing of the same matches in %d would match is not reported" oneIn
                                                      togetherNote together
                                                      "The dealings treat every player's matches as interchangeable, so the team around a player is not accounted for" ]
                                                    @ unrecordedNote recorded m }
                                        | _ -> Unavailable(sprintf "%s: nothing under the figure" f.Name)

                        entry Against f m last "matches" outcome)

// --- one match -----------------------------------------------------------------

/// What the player did in one match, read off its row, with the shots the shot map gives them. A value that was not
/// recorded is not stated; a player who did not come on gets no account.
let oneMatch (player: Subject) (row: Row) (shots: Shot list) : Outcome =
    match row.Minutes with
    | None -> Unavailable "the minutes are not recorded for this match"
    | Some minutes when minutes <= 0.0 -> NotApplicable "the player did not come on in this match"
    | Some minutes ->
        let day = dayOf row
        let fact (field: string) (statement: string) (value: float) = Reported(statement, value, sourceOf field row)

        let minutesFact =
            fact
                "minutes"
                (sprintf
                    "%.0f minutes%s%s"
                    minutes
                    (match row.Started with
                     | Some true -> ", from the start"
                     | Some false -> ", off the bench"
                     | None -> "")
                    (match row.Position with
                     | Some position -> ", as a " + word position
                     | None -> ""))
                minutes

        let counts =
            [ (match row.Shots, row.OnTarget with
               | Some shot, Some onTarget -> Some(fact "shot" (sprintf "%s, %s on target" (some (int shot) "shot" "shots") (whole onTarget)) shot)
               | Some shot, None -> Some(fact "shot" (some (int shot) "shot" "shots") shot)
               | None, _ -> None)
              row.Xg |> Option.map (fun v -> fact "xg" (sprintf "%.2f expected goals" v) v)
              row.Goals |> Option.map (fun v -> fact "goal" (some (int v) "goal" "goals") v)
              row.Assists |> Option.map (fun v -> fact "assist" (some (int v) "assist" "assists") v)
              row.Passes |> Option.map (fun v -> fact "pass" (some (int v) "pass" "passes") v)
              row.Tackles |> Option.map (fun v -> fact "tackle" (some (int v) "tackle" "tackles") v)
              row.Interceptions |> Option.map (fun v -> fact "interception" (some (int v) "interception" "interceptions") v)
              (match row.DuelsWon, row.DuelsLost with
               | Some won, Some lost -> Some(fact "duel_won" (sprintf "%s of %s won" (whole won) (some (int (won + lost)) "duel" "duels")) won)
               | _ -> None)
              row.Yellow |> Option.map (fun v -> fact "yellow" (some (int v) "yellow card" "yellow cards") v)
              (match row.Red with
               | Some red when red > 0.0 -> Some(fact "red" "Sent off" red)
               | _ -> None) ]
            |> List.choose id

        let mapped =
            shots
            |> List.filter (fun s -> s.OfEvent = row.Event)
            |> List.sortBy (fun s -> s.Minute, s.Added)
            |> List.map (fun s ->
                Reported(
                    sprintf
                        "A shot at %s%s: %s"
                        (if s.Added > 0 then sprintf "%d+%d'" s.Minute s.Added else sprintf "%d'" s.Minute)
                        (match s.Worth with
                         | Some worth -> sprintf ", worth %.2f expected goals" worth
                         | None -> "")
                        (if s.Scored then "a goal"
                         elif s.Target then "on target"
                         else "not on target"),
                    float s.Minute + float s.Added / 100.0,
                    { Provider = "bsd"
                      From = sprintf "bsd shot map, event %d" row.Event
                      Field = "shotmap"
                      FetchedAt = row.ReadAt }
                ))

        let unrecorded =
            [ if row.Shots.IsNone then
                  "shots"
              if row.OnTarget.IsNone then
                  "shots on target"
              if row.Xg.IsNone then
                  "expected goals"
              if row.Goals.IsNone then
                  "goals"
              if row.Assists.IsNone then
                  "assists"
              if row.Passes.IsNone then
                  "passes"
              if row.Tackles.IsNone then
                  "tackles"
              if row.Interceptions.IsNone then
                  "interceptions"
              if row.DuelsWon.IsNone || row.DuelsLost.IsNone then
                  "duels"
              if row.Yellow.IsNone || row.Red.IsNone then
                  "cards" ]

        let rowCount =
            match row.Shots with
            | Some shot when int shot <> mapped.Length -> Some(int shot)
            | _ -> None

        conclude
            matchMethod
            1
            { Subjects = player, []
              Claim = Measured(sprintf "%s played %.0f minutes on %s" (nameOf player) minutes day)
              Facts = minutesFact, counts @ mapped
              Window = WithinMatch day
              Limits =
                [ "Read off one match's row; it says nothing about any other match"
                  if not unrecorded.IsEmpty then
                      sprintf "Not recorded for this match, so not stated: %s" (String.concat ", " unrecorded)
                  if rowCount.IsSome && mapped.IsEmpty then
                      sprintf "The row counts %s and none was supplied from this match's shot map" (some rowCount.Value "shot" "shots")
                  if rowCount.IsSome && not mapped.IsEmpty then
                      sprintf "The shot map lists %d and the row counts %d" mapped.Length rowCount.Value ] }

// --- the record ----------------------------------------------------------------

/// Every analysis for one player: the change, the direction and the comparison for each figure, and the latest match
/// the player came on in.
let read (input: Input) : Read =
    let rows, leftOut = counted input.Rows
    let events = rows |> List.map (fun r -> r.Event)
    let rates = figures |> List.filter (fun f -> f.Rate)

    if (List.distinct events).Length <> events.Length then
        let refuse (analysis: Analysis) (asked: Figure list) =
            asked
            |> List.map (fun f -> entry analysis f rows.Length None "matches" (Unavailable "the same match is in the rows twice"))

        { Entries = refuse LastFive figures @ refuse Direction rates @ refuse Against rates
          LeftOut = leftOut }
    else
        let played =
            rows
            |> List.filter (fun r ->
                match r.Minutes with
                | Some minutes -> minutes > 0.0
                | None -> false)
            |> List.tryLast

        let one =
            match played with
            | Some r ->
                { Analysis = InOneMatch
                  Figure = ""
                  Outcome = oneMatch input.Player r input.Shots
                  Matches = 1
                  LastMatch = Some(dayOf r)
                  Lacking = "matches" }
            | None ->
                { Analysis = InOneMatch
                  Figure = ""
                  Outcome = NotApplicable "no match the player came on in"
                  Matches = 0
                  LastMatch = None
                  Lacking = "matches" }

        { Entries = lastFive input rows @ direction input rows @ against input rows @ [ one ]
          LeftOut = leftOut }

// --- JSON in -------------------------------------------------------------------

let private positionOf: Decoder<Position> =
    Decode.string
    |> Decode.andThen (fun letter ->
        match letter with
        | "G" -> Decode.succeed Goalkeeper
        | "D" -> Decode.succeed Defender
        | "M" -> Decode.succeed Midfielder
        | "F" -> Decode.succeed Forward
        | other -> Decode.fail (sprintf "a position that is not G, D, M or F: %s" other))

/// The table stores yes and no as 1 and 0.
let private yesOrNo: Decoder<bool> =
    Decode.oneOf [ Decode.bool; Decode.float |> Decode.map (fun v -> v <> 0.0) ]

/// A row under the table's own column names. `kind` is the caller's, for a match the competition key does not settle.
let private rowOf: Decoder<Row> =
    Decode.object (fun get ->
        let competition = get.Optional.Field "competition" Decode.string |> Option.defaultValue ""

        { Event = get.Required.Field "event_id" Decode.int
          Day = get.Required.Field "event_date" Decode.string
          Competition = competition
          Kind =
            (match get.Optional.Field "kind" Decode.string with
             | None -> kindOfCompetition competition
             | Some "league" -> League
             | Some "cup" -> Cup
             | Some "playoff" -> Playoff
             | Some "preseason" -> Preseason
             | Some "friendly" -> Friendly
             | Some _ -> Unmarked)
          ReadAt = get.Required.Field "written_at" Decode.string
          Minutes = get.Optional.Field "minutes" Decode.float
          Started = get.Optional.Field "start" yesOrNo
          Position = get.Optional.Field "position" positionOf
          Shots = get.Optional.Field "shot" Decode.float
          OnTarget = get.Optional.Field "on_target" Decode.float
          Xg = get.Optional.Field "xg" Decode.float
          Goals = get.Optional.Field "goal" Decode.float
          Assists = get.Optional.Field "assist" Decode.float
          Passes = get.Optional.Field "pass" Decode.float
          Tackles = get.Optional.Field "tackle" Decode.float
          Interceptions = get.Optional.Field "interception" Decode.float
          DuelsWon = get.Optional.Field "duel_won" Decode.float
          DuelsLost = get.Optional.Field "duel_lost" Decode.float
          Yellow = get.Optional.Field "yellow" Decode.float
          Red = get.Optional.Field "red" Decode.float
          OpponentPoints = get.Optional.Field "opponent_points" Decode.float
          SendingOff = get.Optional.Field "sending_off" yesOrNo })

let private shotOf: Decoder<Shot> =
    Decode.object (fun get ->
        { OfEvent = get.Required.Field "event_id" Decode.int
          Minute = get.Required.Field "minute" Decode.int
          Added = get.Optional.Field "added" Decode.int |> Option.defaultValue 0
          Worth = get.Optional.Field "xg" Decode.float
          Target = get.Required.Field "on_target" Decode.bool
          Scored = get.Required.Field "goal" Decode.bool })

let private sourceFrom: Decoder<SourceRef> =
    Decode.object (fun get ->
        { Provider = get.Required.Field "provider" Decode.string
          From = get.Required.Field "from" Decode.string
          Field = get.Optional.Field "field" Decode.string |> Option.defaultValue ""
          FetchedAt = get.Required.Field "fetched_at" Decode.string })

let private othersOf: Decoder<string * Row list> =
    Decode.object (fun get -> string (get.Required.Field "player_id" Decode.int), get.Required.Field "rows" (Decode.list rowOf))

let private whoOf: Decoder<int * string> =
    Decode.object (fun get -> get.Required.Field "id" Decode.int, get.Required.Field "name" Decode.string)

let private playerOf (id: int, name: string) : Subject option =
    subject
        Player
        name
        ByProviderId
        { Provider = "bsd"; Id = string id }
        []

/// The input for one player, from JSON: `player` {id, name}, `rows` under the table's column names, and optionally
/// `league` with `others` [{player_id, rows}], `shots` and `context` {provider, from, fetched_at}.
let inputOf (json: string) : Result<Input, string> =
    let decoder =
        Decode.object (fun get ->
            get.Required.Field "player" whoOf,
            get.Required.Field "rows" (Decode.list rowOf),
            get.Optional.Field "league" Decode.string |> Option.defaultValue "",
            get.Optional.Field "others" (Decode.list othersOf) |> Option.defaultValue [],
            get.Optional.Field "shots" (Decode.list shotOf) |> Option.defaultValue [],
            get.Optional.Field "context" sourceFrom)

    match Decode.fromString decoder json with
    | Error message -> Error message
    | Ok(who, rows, league, others, shots, context) ->
        match playerOf who with
        | None -> Error "the player has no name"
        | Some player ->
            if context.IsNone && rows |> List.exists (fun r -> r.OpponentPoints.IsSome || r.SendingOff.IsSome) then
                Error "the rows carry opponents' points or sendings-off, and the input names no source for them"
            else
                Ok
                    { Player = player
                      Rows = rows
                      League = league
                      Others = others
                      Shots = shots
                      Context = context }

// --- JSON out ------------------------------------------------------------------

let private analysisWord (analysis: Analysis) =
    match analysis with
    | LastFive -> "change"
    | Direction -> "trend"
    | Against -> "comparison"
    | InOneMatch -> "match"

let private factJson (fact: Datum) : JsonValue =
    Encode.object
        [ "statement", Encode.string (statementOf fact)
          "value", Encode.float (valueOf fact)
          "how",
          Encode.string (
              match fact with
              | Computed(_, _, how, _, _) -> how
              | Reported _ -> "reported"
          )
          "rests_on", Encode.int (sourcesOf fact).Length ]

let private alternativeJson (other: Alternative) : JsonValue =
    Encode.object
        [ "explanation", Encode.string other.Explanation
          "test",
          Encode.string (
              match other.Test with
              | Untested -> "not tested"
              | RuledOut _ -> "ruled out"
              | StillPossible _ -> "still possible"
          )
          "by",
          (match other.Test with
           | Untested -> Encode.nil
           | RuledOut fact
           | StillPossible fact -> Encode.string (statementOf fact)) ]

let private entryJson (e: Entry) : JsonValue =
    let common =
        [ "analysis", Encode.string (analysisWord e.Analysis)
          "figure", Encode.string e.Figure
          "matches", Encode.int e.Matches
          "last_match",
          (match e.LastMatch with
           | Some day -> Encode.string day
           | None -> Encode.nil) ]

    match e.Outcome with
    | Found finding ->
        let evidence = evidenceOf finding
        let used = methodOf finding

        let claim, reasoning, others =
            match evidence.Claim with
            | Measured statement -> statement, "", []
            | Inferred(statement, reasoning, first, rest) -> statement, reasoning, first :: rest

        Encode.object (
            common
            @ [ "outcome", Encode.string "found"
                "claim", Encode.string claim
                "reasoning", Encode.string reasoning
                "facts", Encode.list ((fst evidence.Facts :: snd evidence.Facts) |> List.map factJson)
                "alternatives", Encode.list (others |> List.map alternativeJson)
                "standing",
                Encode.string (
                    match standingOf finding with
                    | Counted -> "counted"
                    | AlternativesRuledOut -> "alternatives ruled out"
                    | Open _ -> "open"
                )
                "unsettled",
                Encode.int (
                    match standingOf finding with
                    | Open unsettled -> unsettled
                    | Counted
                    | AlternativesRuledOut -> 0
                )
                "period",
                Encode.string (
                    match evidence.Window with
                    | Named _ -> "this season"
                    | WithinMatch day -> day
                )
                "method",
                Encode.object
                    [ "name", Encode.string used.Name
                      "version", Encode.int used.Version
                      "needs", Encode.int used.Needs ]
                "as_of", Encode.string (asOf finding)
                "limits", Encode.list (evidence.Limits |> List.map Encode.string)
                "paragraph", Encode.string (paragraph finding) ]
        )
    | NothingNotable why -> Encode.object (common @ [ "outcome", Encode.string "nothing notable"; "why", Encode.string why ])
    | Insufficient(have, need) ->
        Encode.object (
            common
            @ [ "outcome", Encode.string "insufficient"
                "have", Encode.int have
                "need", Encode.int need
                "of", Encode.string e.Lacking ]
        )
    | Unavailable what -> Encode.object (common @ [ "outcome", Encode.string "unavailable"; "why", Encode.string what ])
    | NotApplicable why -> Encode.object (common @ [ "outcome", Encode.string "not applicable"; "why", Encode.string why ])

let private failed (message: string) : string =
    Encode.toString 0 (Encode.object [ "error", Encode.string message ])

/// The record for one player as JSON text, from the input as JSON text. What the laboratory saves, and what the
/// relay's answer is compared with in the plan's step 6. A refusal is `{"error": ...}`.
let recordJson (json: string) : string =
    match inputOf json with
    | Error message -> failed message
    | Ok input ->
        let result = read input
        let who = idsOf input.Player |> List.head

        Encode.toString
            1
            (Encode.object
                [ "player", Encode.object [ "id", Encode.string who.Id; "name", Encode.string (nameOf input.Player) ]
                  "rules",
                  Encode.object
                      [ "latest", Encode.int latest
                        "one_in", Encode.int oneIn
                        "arrangements", Encode.int arrangements
                        "compare_minutes", Encode.float enoughToCompare
                        "fewest_others", Encode.int fewestOthers
                        "figures", Encode.list (figureKeys |> List.map Encode.string) ]
                  "left_out", Encode.list (result.LeftOut |> List.map Encode.string)
                  "entries", Encode.list (result.Entries |> List.map entryJson) ])

/// For a chance run: many players against one group, and which of them are given a claim by each analysis. The input
/// is `league`, `others` [{player_id, rows}] and `players` [{player: {id, name}, rows}].
let claimsJson (json: string) : string =
    let one: Decoder<(int * string) * Row list> =
        Decode.object (fun get -> get.Required.Field "player" whoOf, get.Required.Field "rows" (Decode.list rowOf))

    let decoder =
        Decode.object (fun get ->
            get.Required.Field "league" Decode.string,
            get.Required.Field "others" (Decode.list othersOf),
            get.Required.Field "players" (Decode.list one))

    match Decode.fromString decoder json with
    | Error message -> failed message
    | Ok(league, others, players) ->
        let claimed (analysis: Analysis) (result: Read) =
            result.Entries
            |> List.exists (fun e ->
                e.Analysis = analysis
                && (match e.Outcome with
                    | Found _ -> true
                    | _ -> false))

        let reads =
            players
            |> List.choose (fun (who, rows) ->
                playerOf who
                |> Option.map (fun player ->
                    fst who,
                    read
                        { Player = player
                          Rows = rows
                          League = league
                          Others = others
                          Shots = []
                          Context = None }))

        let by (analysis: Analysis) = reads |> List.filter (fun (_, result) -> claimed analysis result) |> List.length

        let any =
            reads
            |> List.filter (fun (_, result) -> claimed LastFive result || claimed Direction result || claimed Against result)

        Encode.toString
            0
            (Encode.object
                [ "players", Encode.int reads.Length
                  "with_claim", Encode.int any.Length
                  "change", Encode.int (by LastFive)
                  "trend", Encode.int (by Direction)
                  "comparison", Encode.int (by Against)
                  "who", Encode.list (any |> List.map (fst >> Encode.int)) ])
