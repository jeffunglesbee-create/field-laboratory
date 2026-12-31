/// Trend analysis (docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md, section 7): which way did a measure go across every match?
///
/// It fits one straight line through all the matches, oldest first, and reports the direction only when the line moves
/// by the rule's `Move` and a shuffled match order seldom makes a line as steep. It says nothing about why, so what it
/// finds is measured. `Change.shift` asks a different question (the latest few against the ones before).
module Trend

open Intelligence

type Rule =
    { Method: Method
      /// The smallest rise or fall of the line, first match to last, that is reported.
      Move: float
      /// How a value of this measure is written.
      Say: float -> string
      /// How a size of change in this measure is written.
      Size: float -> string }

/// The match order is shuffled this many times.
let private shuffles = 10000

/// And a line as steep has to turn up in a smaller share of them than this.
let private odds = 0.05

/// The shuffles start from the same place every time, so the same matches always give the same answer.
let private seed = 20261231.0

let limits: string list =
    [ "One straight line through every match; it does not say when the move happened or why"
      "A direction that 1 shuffled order in 20 or more would match is not reported"
      "The chance test shuffles the match order, so opponents, venue and who was available are not accounted for"
      "The bar is for one subject; put to every team in a league, about 1 in 20 clears it by chance" ]

/// How far the values lean with the match order: the sum of each value times its distance from the middle match.
let private lean (values: float[]) =
    let mid = float (values.Length - 1) / 2.0
    let mutable sum = 0.0

    for i in 0 .. values.Length - 1 do
        sum <- sum + (float i - mid) * values.[i]

    sum

/// In how many shuffled orders the values lean at least as far, either way, as they do in the order played.
let private asSteep (values: float list) : int =
    let played = abs (lean (List.toArray values))
    let order = List.toArray values
    let mutable state = seed
    let mutable hits = 0

    for _ in 1 .. shuffles do
        for i in order.Length - 1 .. -1 .. 1 do
            // Park and Miller's generator; every product stays an exact whole number in a float.
            state <- (state * 16807.0) % 2147483647.0
            let j = int (floor (state / 2147483647.0 * float (i + 1)))
            let held = order.[i]
            order.[i] <- order.[j]
            order.[j] <- held

        if abs (lean order) >= played - 1e-9 then
            hits <- hits + 1

    hits

let private thousands (n: int) =
    if n < 1000 then string n else sprintf "%d,%03d" (n / 1000) (n % 1000)

let private capital (s: string) =
    if s = "" then s else s.Substring(0, 1).ToUpper() + s.Substring 1

let direction (rule: Rule) : Analysis<TrendInput> =
    fun input ->
        let need = max 2 rule.Method.Needs
        let matches = input.PerMatch |> List.map fst
        let values = input.PerMatch |> List.map (snd >> valueOf)
        let n = List.length values
        let measure = input.Scope.Measure

        if List.length (List.distinct matches) <> n then
            Unavailable "the same match is in the run twice"
        elif values |> List.exists (fun v -> System.Double.IsNaN v || System.Double.IsInfinity v) then
            Unavailable "a match's value is not a number"
        else
            match input.PerMatch with
            | (_, first) :: rest when n >= need ->
                let mid = float (n - 1) / 2.0
                let mean = List.sum values / float n
                let spread = List.init n (fun i -> (float i - mid) * (float i - mid)) |> List.sum
                let slope = lean (List.toArray values) / spread
                let total = slope * float (n - 1)

                if abs total < rule.Move then
                    NothingNotable(
                        sprintf
                            "%s: a straight line through %d matches moves %s from first to last"
                            measure
                            n
                            (rule.Size(abs total))
                    )
                else
                    let hits = asSteep values
                    let chance = float (hits + 1) / float (shuffles + 1)

                    if chance >= odds then
                        NothingNotable(
                            sprintf
                                "%s: the line moves %s over %d matches, and %d of %s shuffled orders are as steep"
                                measure
                                (rule.Size(abs total))
                                n
                                hits
                                (thousands shuffles)
                        )
                    else
                        let under = List.map snd rest

                        let asSteepSaid =
                            match hits with
                            | 0 -> "none was"
                            | 1 -> "1 was"
                            | several -> sprintf "%d were" several

                        conclude
                            rule.Method
                            n
                            { Subjects = input.Scope.About
                              Claim =
                                Measured(
                                    sprintf
                                        "%s for %s %s over %d matches, by about %s a match"
                                        (capital measure)
                                        (nameOf (fst input.Scope.About))
                                        (if slope > 0.0 then "rose" else "fell")
                                        n
                                        (rule.Size(abs slope))
                                )
                              Facts =
                                Computed(
                                    sprintf
                                        "A straight line through all %d runs from %s at the first to %s at the last"
                                        n
                                        (rule.Say(mean - slope * mid))
                                        (rule.Say(mean + slope * mid)),
                                    slope,
                                    "least-squares line over the match order",
                                    first,
                                    under
                                ),
                                [ Computed(
                                      sprintf
                                          "Of %s shuffled orders of the same %d results, %s as steep"
                                          (thousands shuffles)
                                          n
                                          asSteepSaid,
                                      chance,
                                      "the match order shuffled, from a fixed start",
                                      first,
                                      under
                                  ) ]
                              Window = input.Scope.Window
                              Limits = limits }
            | _ -> Insufficient(n, need)
