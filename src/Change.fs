/// Change detection (docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md, section 7): did a measure move at the pivot?
///
/// It compares two averages and says nothing about why, so what it finds is measured. A difference smaller than the
/// rule's `Move` is not reported, and neither side may hold fewer observations than the method needs.
module Change

open Intelligence

type Rule =
    { Method: Method
      /// The smallest difference between the two averages that is reported.
      Move: float
      /// How a value of this measure is written.
      Say: float -> string }

let private mean (xs: Observation list) =
    (xs |> List.sumBy (fun o -> o.Value)) / float (List.length xs)

let private side (statement: string) (value: float) (first: Observation) (rest: Observation list) =
    let reported (o: Observation) = Reported("one observation", o.Value, o.Seen)
    Computed(statement, value, "average", reported first, List.map reported rest)

let shift (rule: Rule) : Analysis<ChangeInput> =
    fun input ->
        let before, since =
            input.Series |> List.sortBy (fun o -> o.At) |> List.partition (fun o -> o.At < input.Pivot)

        let short = min (List.length before) (List.length since)

        match before, since with
        | first :: earlier, next :: later when short >= rule.Method.Needs ->
            let was, now = mean before, mean since
            let measure = input.Scope.Measure

            if abs (now - was) < rule.Move then
                NothingNotable(sprintf "%s: %s before, %s since" measure (rule.Say was) (rule.Say now))
            else
                conclude
                    rule.Method
                    short
                    { Subjects = input.Scope.About
                      Claim =
                        Measured(
                            sprintf
                                "%s's %s went from %s to %s over the last %d"
                                (nameOf (fst input.Scope.About))
                                measure
                                (rule.Say was)
                                (rule.Say now)
                                (List.length since)
                        )
                      Facts =
                        side (sprintf "Across the %d before, it was %s" (List.length before) (rule.Say was)) was first earlier,
                        [ side (sprintf "Across the last %d, it was %s" (List.length since) (rule.Say now)) now next later ]
                      Window = input.Scope.Window
                      Limits = [ "Two averages compared; nothing here says why they differ." ] }
        | _ -> Insufficient(short, rule.Method.Needs)
