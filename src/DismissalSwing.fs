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
      Version = 3
      Needs = 5 }

/// A share has to move by this many points before it is reported.
let private points = 20

/// And chance has to make a split that uneven less often than this.
let private odds = 0.05

/// Fisher's exact test, two-sided: how often a split of the shots at least this uneven comes up when a side's share did
/// not depend on which side of the card a shot fell. It takes the shots as independent, which they are not quite.
let private byChance (ownBefore: int) (before: int) (ownAfter: int) (after: int) : float =
    let choose (n: int) (k: int) =
        List.fold (fun acc i -> acc * float (n - k + i) / float i) 1.0 [ 1 .. k ]

    let own = ownBefore + ownAfter
    let table (x: int) = choose before x * choose after (own - x) / choose (before + after) own
    let seen = table ownBefore

    [ max 0 (own - after) .. min before own ]
    |> List.map table
    |> List.filter (fun p -> p <= seen * (1.0 + 1e-9))
    |> List.sum

/// What any answer from these counts cannot say, and the bar a reading has to pass. A page that shows counts without a
/// reading shows these beside them.
let limits: string list =
    [ "Shots only: an attack that ended without a shot is not counted"
      "Shots in the minute of the card are left out: the order inside a minute is unknown"
      "One match: a handful of shots can move a share a long way"
      sprintf "A move of fewer than %d points is not reported" points
      "A move chance would make 1 time in 20 or more is not reported"
      "The chance test takes shots as independent, so spells of pressure make chance likelier than it says" ]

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

/// All `n` of a spell's shots, in words.
let private every (n: int) =
    match n with
    | 1 -> "the only shot"
    | 2 -> "both shots"
    | n -> sprintf "all %d shots" n

/// Who took what of a spell's shots, for a spell that has one. A side that took none is told from the other side,
/// which took them all, so no sentence reads "0 of the 3" or "1 of the 1".
let private whoTook (name: string) (side: Subject) (shots: Occurrence<Happening> list) =
    let total = List.length shots
    let own = shots |> List.filter (fun s -> s.By = Some side) |> List.length

    if own = total then
        name, every total
    elif own > 0 then
        name, sprintf "%d of the %d shots" own total
    else
        (shots |> List.pick (fun s -> s.By |> Option.map nameOf)), every total

/// One player swapped is a change; more than one, changes.
let private changeWord (made: int) = if made = 1 then "change" else "changes"

let private thoseChanges (made: int) = if made = 1 then "that change" else "those changes"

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
            let who, what = whoTook name side shots
            sprintf "%s %s took %s" lead who what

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

    // `inside` has a shot in it: the caller raises this only when one was taken in added time.
    let statement =
        let whoIn, tookIn = whoTook name side inside
        let first = sprintf "In added time after the card %s took %s" whoIn tookIn

        match outside with
        | [] -> first + ", and no shot was taken outside it"
        | _ ->
            let whoOut, tookOut = whoTook name side outside
            let ownOut = own outside

            // "and outside it" leans on the first half's subject, so a different side gets its own sentence.
            if whoOut <> whoIn then
                sprintf "%s. Outside it %s took %s" first whoOut tookOut
            elif ownOut > 0 && ownOut < List.length outside then
                sprintf "%s, and outside it %d of the %d" first ownOut (List.length outside)
            else
                sprintf "%s, and outside it %s" first tookOut

    Computed(
        statement,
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
            let ownOf (side: Subject) (xs: Occurrence<Happening> list) =
                xs |> List.filter (fun s -> s.By = Some side) |> List.length

            let shareOf (side: Subject) (xs: Occurrence<Happening> list) =
                percent (ownOf side xs) (List.length xs)

            let chanceOf (side: Subject) (spell: Occurrence<Happening> list) =
                byChance (ownOf side before) (List.length before) (ownOf side spell) (List.length spell)

            // The bar a spell clears before it shows anything: enough shots, the move, and one chance seldom makes.
            let shows (side: Subject) (spell: Occurrence<Happening> list) =
                List.length spell >= swingMethod.Needs
                && shareOf side spell - shareOf side before >= points
                && chanceOf side spell < odds

            let moved = shareOf opponent after - shareOf opponent before

            if abs moved < points then
                let shift =
                    match abs moved with
                    | 0 -> "moved by less than 1 point"
                    | 1 -> "moved by 1 point"
                    | n -> sprintf "moved by %d points" n

                NothingNotable(sprintf "%s's share of the shots %s" (nameOf opponent) shift)
            elif chanceOf opponent after >= odds then
                NothingNotable(
                    sprintf
                        "%s's share of the shots moved by %d points, which chance can do on counts like these"
                        (nameOf opponent)
                        (abs moved)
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

                        let made = later |> List.filter (fun e -> e.Minute = first) |> List.length
                        let spell = after |> List.filter (fun s -> s.Minute < first)
                        let lead = "Between the card and " + thoseChanges made
                        let fact = taken lead name gainer spell input.Around.Told

                        let already = shows gainer spell

                        [ { Explanation =
                              sprintf
                                  "the %s %s made in the %s minute"
                                  (changeWord made)
                                  (String.concat " and " by)
                                  (ordinal first)
                            Test = (if already then RuledOut fact else StillPossible fact) } ]

                // The swing has to show without added time too, over the same bar as anything else here.
                let added =
                    match after |> List.partition inAddedTime with
                    | [], _ -> []
                    | inside, outside ->
                        let fact = inAndOutside name gainer inside outside input.Around.Told

                        let without = shows gainer outside

                        [ { Explanation = "the run of play in added time"
                            Test = (if without then RuledOut fact else StillPossible fact) } ]

                // Passing the test makes chance unlikely, not impossible: every reported swing still names it.
                let chance =
                    let counted (what: string) (shots: Occurrence<Happening> list) (count: int) =
                        Reported(sprintf "%d %s" count what, float count, oldest shots input.Around.Told)

                    { Explanation = "chance"
                      Test =
                        StillPossible(
                            Computed(
                                "By chance alone, counts this uneven come up less than 1 time in 20",
                                chanceOf gainer after,
                                "two-sided Fisher exact test on each side's shots before and after the card",
                                counted (sprintf "shots by %s before the card" name) before (ownOf gainer before),
                                [ counted "shots by both sides before the card" before (List.length before)
                                  counted (sprintf "shots by %s after the card" name) after (ownOf gainer after)
                                  counted "shots by both sides after the card" after (List.length after) ]
                            )
                        ) }

                let others = chasing @ changes @ added @ [ chance ]

                let statement =
                    if gainer = carded then
                        sprintf "The shooting swung to %s although they were a player down" name
                    else
                        sprintf "The shooting swung to %s once %s were a player down" name (nameOf carded)

                let reasoning =
                    sprintf
                        "%s's share of the shots moved from %d of %d to %d of %d at the dismissal"
                        name
                        (ownOf gainer before)
                        (List.length before)
                        (ownOf gainer after)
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
                      Limits = limits }

/// Did the balance of the shots move when the player was sent off?
let analyse: Analysis<EventInput<Happening>> =
    fun input ->
        let teams =
            (fst input.Scope.About :: snd input.Scope.About) |> List.filter (fun s -> kindOf s = Team)

        if input.Around.What <> Dismissal then
            NotApplicable "the event is not a dismissal"
        elif not (input.Events |> List.exists (fun e -> e.What = FullTime)) then
            Unavailable "the record of this match does not reach full time"
        elif not (input.Events |> List.exists (fun e -> e.What = Shot)) then
            // A record with no shot in it is missing them: "too few" would count a match that nobody shot in.
            Unavailable "the record of this match holds no shot-by-shot data"
        else
            match teams, input.Around.By with
            | [ a; b ], Some carded when carded = a -> swing input carded b
            | [ a; b ], Some carded when carded = b -> swing input carded a
            | _ -> Unavailable "which of the two sides the card was shown to"

/// The match as counted, for a dismissal the analysis draws nothing from: who was sent off, the shots either side of it
/// taken by the side with the extra player, and what else was going on. Counts only; nothing here is a reading.
type Account =
    { Card: Datum
      Before: Datum
      After: Datum
      Also: Datum list
      /// The fewer of the shots before the card and after it, as a finding's sample is.
      Sample: int }

let private shareOfTime (chance: float) =
    match int (round (100.0 * chance)) with
    | 0 -> "less than 1%"
    | n -> sprintf "about %d%%" n

let private counted (input: EventInput<Happening>) (carded: Subject) (opponent: Subject) (home: Subject) (away: Subject) =
    let at = input.Around.Minute
    let name = nameOf opponent
    let near = input.Events |> List.filter (fun e -> e.What = Shot && abs (e.Minute - at) <= input.Span)
    let shotsBefore = near |> List.filter (fun s -> s.Minute < at)
    let shotsAfter = near |> List.filter (fun s -> s.Minute > at)
    let ownOf (xs: Occurrence<Happening> list) = xs |> List.filter (fun s -> s.By = Some opponent) |> List.length

    let score =
        let scored = input.Events |> List.filter (fun e -> e.What = Goal && e.Minute < at)

        let of_ (side: Subject) =
            let count = scored |> List.filter (fun g -> g.By = Some side) |> List.length
            count, Reported(sprintf "%d goals by %s before the card" count (nameOf side), float count, oldest scored input.Around.Told)

        let h, homeGoals = of_ home
        let a, awayGoals = of_ away

        Computed(
            sprintf "The score before the minute of the card was %s %d, %s %d" (nameOf home) h (nameOf away) a,
            float (h - a),
            "goals credited to each side before the minute of the card",
            homeGoals,
            [ awayGoals ]
        )

    let changes =
        match input.Events |> List.filter (fun e -> e.What = Substitution && e.Minute > at) with
        | [] -> []
        | later ->
            let first = later |> List.map (fun e -> e.Minute) |> List.min

            let by =
                later
                |> List.filter (fun e -> e.Minute = first)
                |> List.choose (fun e -> e.By |> Option.map nameOf)
                |> List.distinct

            let made = later |> List.filter (fun e -> e.Minute = first) |> List.length

            let said =
                match by with
                | [] -> sprintf "The first %s after the card came in the %s minute" (changeWord made) (ordinal first)
                | _ ->
                    sprintf
                        "%s made the first %s after the card, in the %s minute"
                        (String.concat " and " by)
                        (changeWord made)
                        (ordinal first)

            [ Reported(said, first, oldest later input.Around.Told)
              taken
                  ("Between the card and " + thoseChanges made)
                  name
                  opponent
                  (shotsAfter |> List.filter (fun s -> s.Minute < first))
                  input.Around.Told ]

    let added =
        match List.partition inAddedTime shotsAfter with
        | [], _ -> [] // nothing was shot in added time
        | inside, outside -> [ inAndOutside name opponent inside outside input.Around.Told ]

    // The same test, and the same fewest shots, as the analysis itself.
    let chance =
        if min (List.length shotsBefore) (List.length shotsAfter) < swingMethod.Needs then
            []
        else
            let p = byChance (ownOf shotsBefore) (List.length shotsBefore) (ownOf shotsAfter) (List.length shotsAfter)

            let count (what: string) (xs: Occurrence<Happening> list) (n: int) =
                Reported(sprintf "%d %s" n what, float n, oldest xs input.Around.Told)

            [ Computed(
                  sprintf "By chance alone, counts at least this uneven come up %s of the time" (shareOfTime p),
                  p,
                  "two-sided Fisher exact test on each side's shots before and after the card",
                  count (sprintf "shots by %s before the card" name) shotsBefore (ownOf shotsBefore),
                  [ count "shots by both sides before the card" shotsBefore (List.length shotsBefore)
                    count (sprintf "shots by %s after the card" name) shotsAfter (ownOf shotsAfter)
                    count "shots by both sides after the card" shotsAfter (List.length shotsAfter) ]
              ) ]

    // A record that stops short says so in the sentence that counts what came after.
    let afterLead =
        if input.Events |> List.exists (fun e -> e.What = FullTime) then
            "After it"
        else
            "After it, as far as the record goes,"

    { Card =
        Reported(
            sprintf "%s had a player sent off in the %s minute" (nameOf carded) (ordinal at),
            at,
            input.Around.Told
        )
      Before = taken "Before it" name opponent shotsBefore input.Around.Told
      After = taken afterLead name opponent shotsAfter input.Around.Told
      Also = score :: changes @ added @ chance
      Sample = min (List.length shotsBefore) (List.length shotsAfter) }

/// The counts beside a dismissal, whatever `analyse` answers. `None` where the sides of the card or of a shot are unknown.
let account (input: EventInput<Happening>) : Account option =
    let teams =
        (fst input.Scope.About :: snd input.Scope.About) |> List.filter (fun s -> kindOf s = Team)

    match input.Around.What, teams, input.Around.By with
    | Dismissal, [ a; b ], Some carded when carded = a || carded = b ->
        let opponent = if carded = a then b else a

        let shots = input.Events |> List.filter (fun e -> e.What = Shot)

        // A record with no shot in it is missing them. Counting it would say nobody shot.
        if List.isEmpty shots then
            None
        elif shots |> List.exists (fun s -> s.By <> Some a && s.By <> Some b) then
            None
        else
            Some(counted input carded opponent a b)
    | _ -> None
