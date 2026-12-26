/// Event analysis, the first of them: what happened to the balance of the shots when a side had a player sent off.
///
/// The input is the match as typed events (docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md): this module reads no
/// provider's bytes. Shots are passed with own goals and shootout kicks already left out, as `Flow` leaves them out.
module DismissalSwing

open Intelligence

/// What can happen in a football match, as far as this analysis needs to know.
type Happening =
    | Shot
    | Goal
    | Substitution
    | Dismissal
    /// The record reaches the end. Without it a stored copy that stopped during play reads like a whole match.
    | FullTime

/// Five shots either side is the fewest it will compare.
let swingMethod: Method =
    { Name = "share of the shots either side of a dismissal"
      Version = 2
      Needs = 5 }

/// A share has to move by this many points before it is reported.
let private points = 20

let private ordinal (minute: float) =
    let whole = int (floor minute)
    let added = int (round ((minute - floor minute) * 100.0))

    let suffix =
        match whole % 100, whole % 10 with
        | (11 | 12 | 13), _ -> "th"
        | _, 1 -> "st"
        | _, 2 -> "nd"
        | _, 3 -> "rd"
        | _ -> "th"

    if added > 0 then sprintf "%d+%d" whole added else sprintf "%d%s" whole suffix

/// `Minute` is the match minute plus added/100, so a fraction means added time.
let private inAddedTime (e: Occurrence<Happening>) = e.Minute - floor e.Minute > 0.001

let private percent (part: int) (whole: int) = int (round (100.0 * float part / float whole))

let private goalsBehind (n: int) =
    match n with
    | 1 -> "a goal"
    | 2 -> "two goals"
    | 3 -> "three goals"
    | n -> sprintf "%d goals" n

let private oldest (events: Occurrence<Happening> list) (otherwise: SourceRef) =
    match events with
    | [] -> otherwise
    | _ -> events |> List.map (fun e -> e.Told) |> List.minBy (fun t -> t.FetchedAt)

/// "A took k of the n shots", as a fact computed from the two counts.
let private taken (lead: string) (name: string) (side: Subject) (shots: Occurrence<Happening> list) (seen: SourceRef) =
    let own = shots |> List.filter (fun s -> s.By = Some side)
    let total = List.length shots
    let count = List.length own
    let source = oldest shots seen

    let statement =
        if total = 0 then
            sprintf "%s no shot was taken" lead
        else
            sprintf "%s %s took %d of the %d shots" lead name count total

    Computed(
        statement,
        (if total = 0 then 0.0 else float count / float total),
        "shots by the side / shots by both sides",
        Reported(sprintf "%d shots by %s" count name, float count, source),
        [ Reported(sprintf "%d shots by both sides" total, float total, source) ]
    )

/// Added time as a fact: what the gainer took of the shots after the card, inside added time and outside it.
let private inAndOutside
    (name: string)
    (side: Subject)
    (inside: Occurrence<Happening> list)
    (outside: Occurrence<Happening> list)
    (seen: SourceRef)
    =
    let own (xs: Occurrence<Happening> list) = xs |> List.filter (fun s -> s.By = Some side) |> List.length
    let source = oldest (inside @ outside) seen

    let counted (what: string) (count: int) =
        Reported(sprintf "%d %s" count what, float count, source)

    let rest =
        match outside with
        | [] -> "and no shot was taken outside it"
        | _ -> sprintf "and outside it %d of the %d" (own outside) (List.length outside)

    Computed(
        sprintf "In added time after the card %s took %d of the %d shots, %s" name (own inside) (List.length inside) rest,
        (if List.isEmpty outside then 0.0 else float (own outside) / float (List.length outside)),
        "shots by the side / shots by both sides, after the card and outside added time",
        counted (sprintf "shots by %s after the card outside added time" name) (own outside),
        [ counted "shots by both sides after the card outside added time" (List.length outside)
          counted (sprintf "shots by %s in added time after the card" name) (own inside)
          counted "shots by both sides in added time after the card" (List.length inside) ]
    )

let private swing
    (input: EventInput<Happening>)
    (carded: Subject)
    (opponent: Subject)
    : Outcome =
    let at = input.Around.Minute
    let inSpan (e: Occurrence<Happening>) = abs (e.Minute - at) <= input.Span
    let shots = input.Events |> List.filter (fun e -> e.What = Shot && inSpan e)

    if shots |> List.exists (fun s -> s.By <> Some carded && s.By <> Some opponent) then
        Unavailable "a shot with no side"
    else
        let before = shots |> List.filter (fun s -> s.Minute < at)
        let after = shots |> List.filter (fun s -> s.Minute > at)
        let sample = min (List.length before) (List.length after)

        if sample < swingMethod.Needs then
            Insufficient(sample, swingMethod.Needs)
        else
            let shareOf (side: Subject) (xs: Occurrence<Happening> list) =
                percent (xs |> List.filter (fun s -> s.By = Some side) |> List.length) (List.length xs)

            let moved = shareOf opponent after - shareOf opponent before

            if abs moved < points then
                NothingNotable(
                    sprintf "%s's share of the shots moved by %d points" (nameOf opponent) (abs moved)
                )
            else
                let gainer, other = if moved > 0 then opponent, carded else carded, opponent
                let name = nameOf gainer
                let goals = input.Events |> List.filter (fun e -> e.What = Goal && e.Minute < at)
                let goalsOf (side: Subject) = goals |> List.filter (fun g -> g.By = Some side) |> List.length
                let behind = goalsOf other - goalsOf gainer

                let chasing =
                    if behind <= 0 then
                        []
                    else
                        let lastGoal = goals |> List.map (fun g -> g.Minute) |> List.max
                        let spell = before |> List.filter (fun s -> s.Minute > lastGoal)

                        [ { Explanation = sprintf "%s were %s behind and chasing the game" name (goalsBehind behind)
                            Test =
                              StillPossible(
                                  taken "Between the last goal and the card" name gainer spell input.Around.Told
                              ) } ]

                let changes =
                    let later =
                        input.Events |> List.filter (fun e -> e.What = Substitution && e.Minute > at)

                    match later with
                    | [] -> []
                    | _ ->
                        let first = later |> List.map (fun e -> e.Minute) |> List.min

                        let by =
                            later
                            |> List.filter (fun e -> e.Minute = first)
                            |> List.choose (fun e -> e.By |> Option.map nameOf)
                            |> List.distinct

                        let spell = after |> List.filter (fun s -> s.Minute < first)
                        let fact = taken "Between the card and those changes" name gainer spell input.Around.Told

                        let already =
                            List.length spell >= swingMethod.Needs
                            && shareOf gainer spell - shareOf gainer before >= points

                        [ { Explanation =
                              sprintf
                                  "the changes %s made in the %s minute"
                                  (String.concat " and " by)
                                  (ordinal first)
                            Test = (if already then RuledOut fact else StillPossible fact) } ]

                // The swing has to show without added time too, on as few shots as anything else here.
                let added =
                    match after |> List.partition inAddedTime with
                    | [], _ -> []
                    | inside, outside ->
                        let fact = inAndOutside name gainer inside outside input.Around.Told

                        let without =
                            List.length outside >= swingMethod.Needs
                            && shareOf gainer outside - shareOf gainer before >= points

                        [ { Explanation = "the run of play in added time"
                            Test = (if without then RuledOut fact else StillPossible fact) } ]

                // Added time is a check on the reading, not a rival to chance: it never takes chance's place.
                let others =
                    (match chasing @ changes with
                     | [] ->
                         [ { Explanation = "chance, on this few shots"
                             Test = Untested } ]
                     | found -> found)
                    @ added

                let ownShots (xs: Occurrence<Happening> list) =
                    xs |> List.filter (fun s -> s.By = Some gainer) |> List.length

                let statement =
                    if gainer = carded then
                        sprintf "The shooting swung to %s although they were a player down" name
                    else
                        sprintf "The shooting swung to %s once %s were a player down" name (nameOf carded)

                let reasoning =
                    sprintf
                        "%s's share of the shots moved from %d of %d to %d of %d at the dismissal"
                        name
                        (ownShots before)
                        (List.length before)
                        (ownShots after)
                        (List.length after)

                conclude
                    swingMethod
                    sample
                    { Subjects = input.Scope.About
                      Claim = Inferred(statement, reasoning, List.head others, List.tail others)
                      Facts =
                        (Reported(
                            sprintf
                                "%s had a player sent off in the %s minute"
                                (nameOf carded)
                                (ordinal at),
                            at,
                            input.Around.Told
                         ),
                         [ taken "Before it" name gainer before input.Around.Told
                           taken "After it" name gainer after input.Around.Told ])
                      Window = input.Scope.Window
                      Limits =
                        [ "Shots only: an attack that ended without a shot is not counted"
                          "Shots in the minute of the card are left out: the order inside a minute is unknown"
                          "One match: a handful of shots can move a share a long way"
                          sprintf "A move of fewer than %d points is not reported" points ] }

/// Did the balance of the shots move when the player was sent off?
let analyse: Analysis<EventInput<Happening>> =
    fun input ->
        let teams =
            (fst input.Scope.About :: snd input.Scope.About) |> List.filter (fun s -> kindOf s = Team)

        if input.Around.What <> Dismissal then
            NotApplicable "the event is not a dismissal"
        elif not (input.Events |> List.exists (fun e -> e.What = FullTime)) then
            Unavailable "the record of this match does not reach full time"
        else
            match teams, input.Around.By with
            | [ a; b ], Some carded when carded = a -> swing input carded b
            | [ a; b ], Some carded when carded = b -> swing input carded a
            | _ -> Unavailable "which of the two sides the card was shown to"
