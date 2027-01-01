/// One player's run of matches, counted from each match's lineups and incidents, and what its latest matches changed
/// (the player half of docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md, section 12).
///
/// A match whose record cannot be read is left out and said to be left out; it is never counted as a match missed.
module PlayerRun

open Thoth.Json
open Intelligence

type Part =
    | Started
    | CameOn of at: int
    | Unused
    /// Not on the sheet. The reason is the provider's, when it gives one.
    | Absent of reason: string option

type MatchLine =
    { Day: string
      Part: Part
      /// The minute they were substituted or sent off.
      Left: int option
      Booked: bool
      SentOff: bool
      Goals: int
      Told: SourceRef }

type private Event =
    { Type: string
      Minute: int
      Text: string
      Live: bool
      Card: string
      GoalType: string
      Player: int option
      On: int option
      Off: int option
      /// Whose event it is, when it says: the provider's `is_home`. A substitution that does not say counts for both sides.
      HomeSide: bool option }

let private eventDecoder: Decoder<Event> =
    Decode.object (fun get ->
        let text (name: string) = get.Optional.Field name Decode.string |> Option.defaultValue ""

        { Type = text "type"
          Minute = get.Optional.Field "minute" Decode.int |> Option.defaultValue 0
          Text = text "text"
          Live = get.Optional.Field "is_live" Decode.bool |> Option.defaultValue false
          Card = (text "card_type").ToLowerInvariant()
          GoalType = (text "goal_type").ToLowerInvariant()
          Player = get.Optional.Field "player_id" Decode.int
          On = get.Optional.Field "player_in_id" Decode.int
          Off = get.Optional.Field "player_out_id" Decode.int
          // Never a reason to refuse the match: a value that is not true or false reads as no side said.
          HomeSide =
            get.Optional.Field "is_home" (Decode.oneOf [ Decode.map Some Decode.bool; Decode.succeed None ])
            |> Option.flatten })

/// The club's side in a match, when the caller knows it. The relay's reader (`parsePlayerMatchLine`) is given the side its archive row records, so that a player is
/// never counted for the club they played against; with no side, both sheets are searched.
[<RequireQualifiedAccess>]
type ClubSide =
    | Home
    | Away

/// The player's part in one match, on the sheet of the side asked (both sheets when none is). `Error` says why the match cannot be counted.
///
/// The four refusals about a player the provider does not identify are the relay reader's, in its words and its order (player plan step 2, 2026-12-31): what cannot be
/// known is not said. `scripts/check-player-run-parity.mjs` runs both readers over the same real matches and fails on any difference.
let lineOfSide
    (side: ClubSide option)
    (day: string)
    (playerId: int)
    (lineups: string)
    (incidents: string)
    (told: SourceRef)
    : Result<MatchLine, string> =
    let reply = Lineups.fromString lineups

    match reply.Answer, Decode.fromString (Decode.field "incidents" (Decode.list eventDecoder)) incidents with
    | _, Error _ -> Error "its match events did not decode"
    | Lineups.Sheet(Lineups.Standing.Confirmed, home, away), Ok events ->
        if not (events |> List.exists (fun e -> e.Type = "period" && e.Text = "FT" && not e.Live)) then
            Error "its record does not reach full time"
        else
            let mine (p: Lineups.Player) = p.Id = Some playerId

            // The sheets asked about, each with whether it is the home one.
            let asked =
                match side with
                | Some ClubSide.Home -> [ true, home ]
                | Some ClubSide.Away -> [ false, away ]
                | None -> [ true, home; false, away ]

            let named = asked |> List.collect (fun (_, s) -> s.Players)
            let bench = asked |> List.collect (fun (_, s) -> s.Substitutes)

            // Which side carries them: a starter on any sheet asked comes before a substitute on any.
            let sideOf (listed: Lineups.SideSheet -> Lineups.Player list) =
                asked |> List.tryFind (fun (_, s) -> List.exists mine (listed s)) |> Option.map fst

            let starterSide = sideOf (fun s -> s.Players)
            let benchSide = if Option.isSome starterSide then None else sideOf (fun s -> s.Substitutes)
            let mySide = Option.orElse benchSide starterSide

            let cameOn =
                events |> List.tryFind (fun e -> e.Type = "substitution" && e.On = Some playerId) |> Option.map (fun e -> e.Minute)

            let cards = events |> List.filter (fun e -> e.Type = "card" && e.Player = Some playerId)
            let dismissal = cards |> List.tryFind (fun e -> e.Card = "red" || e.Card = "yellowred")

            let substituted =
                events |> List.tryFind (fun e -> e.Type = "substitution" && e.Off = Some playerId) |> Option.map (fun e -> e.Minute)

            let namedByEvents =
                events
                |> List.exists (fun e ->
                    (e.Type = "card" || e.Type = "goal" || e.Type = "substitution")
                    && (e.Player = Some playerId || e.On = Some playerId || e.Off = Some playerId))

            let unnamedOnSheet = named @ bench |> List.exists (fun p -> Option.isNone p.Id)

            // A substitution on their side that does not say who. One that names no side counts for both.
            let blind (who: Event -> int option) =
                events
                |> List.exists (fun e ->
                    e.Type = "substitution"
                    && Option.isNone (who e)
                    && (e.HomeSide |> Option.forall (fun isHome -> isHome = (mySide = Some true))))

            // What cannot be known is not said: the relay reader's four refusals, in its order.
            let refusal =
                if Option.isNone mySide && namedByEvents then
                    Some "the match events name them but the team sheet does not"
                elif Option.isNone mySide && unnamedOnSheet then
                    Some "the team sheet has an unnamed player, so their absence cannot be confirmed"
                elif Option.isSome benchSide && Option.isNone cameOn && blind (fun e -> e.On) then
                    Some "a substitution on their side does not say who came on"
                elif
                    (Option.isSome starterSide || (Option.isSome benchSide && Option.isSome cameOn))
                    && Option.isNone substituted
                    && Option.isNone dismissal
                    && blind (fun e -> e.Off)
                then
                    Some "a substitution on their side does not say who went off"
                else
                    None

            let part =
                if List.exists mine named then
                    Started
                elif List.exists mine bench then
                    match cameOn with
                    | Some at -> CameOn at
                    | None -> Unused
                else
                    (match side with
                     | Some ClubSide.Home -> reply.UnavailableHome
                     | Some ClubSide.Away -> reply.UnavailableAway
                     | None -> reply.UnavailableHome @ reply.UnavailableAway)
                    |> List.tryFind (fun u -> u.Id = Some playerId)
                    |> Option.bind (fun u -> u.Reason)
                    |> Absent

            let line =
                { Day = day
                  Part = part
                  Left = Option.orElse (dismissal |> Option.map (fun e -> e.Minute)) substituted
                  Booked = not (List.isEmpty cards)
                  SentOff = Option.isSome dismissal
                  Goals =
                    events
                    |> List.filter (fun e -> e.Type = "goal" && e.Player = Some playerId && e.GoalType <> "owngoal")
                    |> List.length
                  Told = told }

            match refusal with
            | Some why -> Error why
            | None -> Ok line
    | _ -> Error "its lineups are not confirmed"

/// The player's part in one match when the caller gives no side: both sheets are searched.
let lineOf (day: string) (playerId: int) (lineups: string) (incidents: string) (told: SourceRef) : Result<MatchLine, string> =
    lineOfSide None day playerId lineups incidents told

let appeared (line: MatchLine) =
    match line.Part with
    | Started
    | CameOn _ -> true
    | Unused
    | Absent _ -> false

/// Minutes on the pitch, taking a match as ninety.
let minutes (line: MatchLine) : int =
    let until = line.Left |> Option.defaultValue 90 |> min 90

    match line.Part with
    | Started -> until
    | CameOn at -> max 0 (until - at)
    | Unused
    | Absent _ -> 0

type RunInput =
    { Player: Subject
      Team: Subject
      Lines: Result<MatchLine, string> list }

/// Five appearances is the fewest it counts.
let runMethod: Method =
    { Name = "a player's matches counted from lineups and match events"
      Version = 1
      Needs = 5 }

let private dayWords (day: string) =
    let months =
        [| "January"; "February"; "March"; "April"; "May"; "June"; "July"; "August"; "September"; "October"
           "November"; "December" |]

    match day.Split '-' with
    | [| _; m; d |] -> sprintf "%d %s" (int d) months.[int m - 1]
    | _ -> day

let private read (lines: Result<MatchLine, string> list) =
    lines
    |> List.choose (function
        | Ok line -> Some line
        | Error _ -> None)
    |> List.sortBy (fun l -> l.Day)

/// The record of the run. Every figure in it is a count, so the finding is measured.
let run: Analysis<RunInput> =
    fun input ->
        let lines = read input.Lines
        let unread = List.length input.Lines - List.length lines
        let played = lines |> List.filter appeared

        match lines with
        | [] -> Unavailable "none of these matches could be read"
        | first :: rest ->
            let count (keep: MatchLine -> bool) (of': MatchLine list) = of' |> List.filter keep |> List.length

            let fact (statement: string) (value: int) =
                let reported (l: MatchLine) = Reported("one match", 1.0, l.Told)
                Computed(statement, float value, "count", reported first, List.map reported rest)

            let starts = count (fun l -> l.Part = Started) played
            let dismissed = count (fun l -> l.SentOff) played
            let goals = played |> List.sumBy (fun l -> l.Goals)
            let booked = count (fun l -> l.Booked) played
            let missed = List.length lines - List.length played
            let banned = count (fun l -> l.Part = Absent(Some "red_card_suspension")) lines
            let who = nameOf input.Player

            let since = sprintf "for %s since %s" (nameOf input.Team) (dayWords first.Day)

            let claim =
                if booked = 0 then
                    sprintf "%s has not been booked in any of their %d appearances %s" who (List.length played) since
                else
                    sprintf "%s has been booked in %d of their %d appearances %s" who booked (List.length played) since

            let extra =
                [ if dismissed > 0 then
                      fact (sprintf "They were sent off in %d of them" dismissed) dismissed
                  if goals > 0 then
                      fact (sprintf "They scored %d %s" goals (if goals = 1 then "goal" else "goals")) goals
                  if missed > 0 then
                      let ban = if banned > 0 then sprintf ", %d of those suspended after a red card" banned else ""
                      fact (sprintf "They did not play in %d of the %d matches%s" missed (List.length lines) ban) missed ]

            conclude
                runMethod
                (List.length played)
                { Subjects = input.Player, [ input.Team ]
                  Claim = Measured claim
                  Facts =
                    fact
                        (sprintf "They started %d of them and came on in %d" starts (List.length played - starts))
                        starts,
                    extra
                  Window = Named Journalism.ThisSeason
                  Limits =
                    [ sprintf "Counted over %d matches held for them; any other is not counted." (List.length lines)
                      if unread > 0 then
                          sprintf "%d more could not be read and are left out." unread
                      "Minutes take a match as ninety." ] }

/// The last five appearances beside the ones before them.
let private latest = 5

let private rule (move: float) (say: float -> string) : Change.Rule =
    { Method =
        { Name = "a player's last five appearances beside the earlier ones"
          Version = 1
          Needs = latest }
      Move = move
      Say = say }

/// Minutes per appearance, reported when it moves by twenty.
let minutesRule = rule 20.0 (fun v -> sprintf "%d minutes" (int (round v)))

/// The share of appearances with a card, reported when it moves by thirty points.
let bookingsRule = rule 0.30 (fun v -> sprintf "%d%% of them" (int (round (100.0 * v))))

let private change (rule: Change.Rule) (measure: string) (value: MatchLine -> float) (input: RunInput) : Outcome =
    let played = read input.Lines |> List.filter appeared

    Change.shift
        rule
        { Scope =
            { About = input.Player, [ input.Team ]
              Measure = measure
              Window = Named(Journalism.LastNGames latest) }
          Series = played |> List.mapi (fun i l -> { At = float i; Value = value l; Seen = l.Told })
          Pivot = float (List.length played - latest) }

let minutesChange: Analysis<RunInput> =
    change minutesRule "minutes per appearance" (fun l -> float (minutes l))

let bookingsChange: Analysis<RunInput> =
    change bookingsRule "share of appearances with a card" (fun l -> if l.Booked then 1.0 else 0.0)

/// What the latest matches changed, in words. Nothing when either measure could not be looked at.
let lately (minutes: Outcome) (bookings: Outcome) : string option =
    match minutes, bookings with
    | NothingNotable _, NothingNotable _ ->
        Some "Over their last 5 appearances neither the minutes nor the bookings moved enough to report."
    | Found m, NothingNotable _ -> Some(paragraph m)
    | NothingNotable _, Found b -> Some(paragraph b)
    | Found m, Found b -> Some(paragraph m + " " + paragraph b)
    | _ -> None

/// The paragraph about the player: the record of the run, then what changed lately, both from the same matches.
let story (input: RunInput) : string option =
    match run input with
    | Found finding ->
        lately (minutesChange input) (bookingsChange input)
        |> Option.map (fun recent -> paragraph finding + " " + recent)
    | _ -> None
