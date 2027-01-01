/// Trend analysis (docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md, section 7): which way did a measure go across every match?
///
/// It fits one straight line through all the matches, oldest first, and reports the direction only when the line moves
/// by the rule's `Move` and a shuffled match order seldom moves a measure as far. It says nothing about why, so what it
/// finds is measured. `Change.shift` asks a different question (the latest few against the ones before).
///
/// Several measures of the same matches are checked together (`directions`): a shuffle moves whole matches, so a
/// match's measures stay together, and a measure passes only when few shuffles move ANY measure as far as that one
/// really moved, each in units of its own spread. The cutoff is the rule's (`OneIn`).
module Trend

open Intelligence

type Rule =
    { Method: Method
      /// The smallest rise or fall of the line, first match to last, that is reported.
      Move: float
      /// The cutoff: reported when at most 1 shuffled order in this many moves a measure as far.
      OneIn: int
      /// How a value of this measure is written.
      Say: float -> string
      /// How a size of change in this measure is written.
      Size: float -> string }

/// The match order is shuffled this many times.
let private shuffles = 10000

/// The shuffles start from the same place every time, so the same matches always give the same answer.
let private seed = 20261231.0

/// What every finding carries: the cutoff it cleared and how many measures were checked together.
let limits (oneIn: int) (together: int) : string list =
    [ "One straight line through every match; it does not say when the move happened or why"
      sprintf "A direction that more than 1 shuffled order in %d would match is not reported" oneIn
      "The chance test shuffles the match order, so opponents, venue and who was available are not accounted for"
      (if together = 1 then
           sprintf "The bar is for one measure of one subject; put to many, about 1 in %d clears it by chance" oneIn
       else
           sprintf "%d measures of the same matches were checked together, and the bar is for all of them at once" together) ]

/// How far the values lean with the match order: the sum of each value, taken in `order`, times its distance from the
/// middle match.
let private lean (values: float[]) (order: int[]) =
    let mid = float (values.Length - 1) / 2.0
    let mutable sum = 0.0

    for i in 0 .. values.Length - 1 do
        sum <- sum + (float i - mid) * values.[order.[i]]

    sum

/// The sum of squared distances of the match positions from the middle one.
let private spreadOf (n: int) =
    let mid = float (n - 1) / 2.0
    List.init n (fun i -> (float i - mid) * (float i - mid)) |> List.sum

/// What turns a lean into units of the measure's own spread. Nothing for a measure that never varies.
let private scaleOf (values: float[]) =
    let mean = Array.sum values / float values.Length
    sqrt (spreadOf values.Length * (values |> Array.sumBy (fun v -> (v - mean) * (v - mean))))

let private inOwnSpread (scale: float) (leaned: float) =
    if scale = 0.0 then 0.0 else abs leaned / scale

/// For each measure, in how many shuffled orders some measure leans at least as far, either way and in units of its own
/// spread, as that measure does in the order played. One shuffle moves every measure's matches alike.
let private asFar (measures: float[] list) : int list =
    let n = (List.head measures).Length
    let played = Array.init n id
    let scales = measures |> List.map scaleOf
    let seen = List.map2 (fun values scale -> inOwnSpread scale (lean values played)) measures scales
    let order = Array.init n id
    let hits = Array.zeroCreate<int> (List.length measures)
    let mutable state = seed

    for _ in 1 .. shuffles do
        for i in order.Length - 1 .. -1 .. 1 do
            // Park and Miller's generator; every product stays an exact whole number in a float.
            state <- (state * 16807.0) % 2147483647.0
            let j = int (floor (state / 2147483647.0 * float (i + 1)))
            let held = order.[i]
            order.[i] <- order.[j]
            order.[j] <- held

        let farthest = List.map2 (fun values scale -> inOwnSpread scale (lean values order)) measures scales |> List.max

        seen |> List.iteri (fun k own -> if farthest >= own - 1e-9 then hits.[k] <- hits.[k] + 1)

    List.ofArray hits

let private thousands (n: int) =
    if n < 1000 then string n else sprintf "%d,%03d" (n / 1000) (n % 1000)

let private capital (s: string) =
    if s = "" then s else s.Substring(0, 1).ToUpper() + s.Substring 1

/// What can be said before any shuffle: the run cannot be read, or is too short.
let private refused (rule: Rule, input: TrendInput) : Outcome option =
    let need = max 2 rule.Method.Needs
    let values = input.PerMatch |> List.map (snd >> valueOf)
    let n = List.length values

    if List.length (List.distinct (List.map fst input.PerMatch)) <> n then
        Some(Unavailable "the same match is in the run twice")
    elif values |> List.exists (fun v -> System.Double.IsNaN v || System.Double.IsInfinity v) then
        Some(Unavailable "a match's value is not a number")
    elif n < need then
        Some(Insufficient(n, need))
    else
        None

/// Trend for several measures of the same matches, checked together. One outcome per measure, in the order given. A
/// measure that cannot be read or is too short is answered on its own and is not one of those checked together; every
/// other measure counts, the ones that find nothing included.
let directions (checks: (Rule * TrendInput) list) : Outcome list =
    let early = checks |> List.map refused
    let run = List.zip checks early |> List.choose (fun (check, e) -> if e.IsNone then Some check else None)
    let matchesOf (_, input: TrendInput) = input.PerMatch |> List.map fst

    if run |> List.map matchesOf |> List.distinct |> List.length > 1 then
        early |> List.map (Option.defaultValue (Unavailable "the measures are not of the same matches in the same order"))
    else
        let together = List.length run

        let hitsOf =
            if run.IsEmpty then
                []
            else
                asFar (run |> List.map (fun (_, input) -> input.PerMatch |> List.map (snd >> valueOf) |> List.toArray))

        let found (rule: Rule, input: TrendInput) (hits: int) : Outcome =
            let measure = input.Scope.Measure
            let values = input.PerMatch |> List.map (snd >> valueOf) |> List.toArray
            let n = values.Length
            let mid = float (n - 1) / 2.0
            let mean = Array.sum values / float n
            let slope = lean values (Array.init n id) / spreadOf n
            let total = slope * float (n - 1)
            let others = if together = 1 then "" else sprintf " one of the %d measures" together

            if abs total < rule.Move then
                NothingNotable(
                    sprintf "%s: a straight line through %d matches moves %s from first to last" measure n (rule.Size(abs total))
                )
            elif float (hits + 1) * float rule.OneIn > float (shuffles + 1) then
                NothingNotable(
                    if together = 1 then
                        sprintf
                            "%s: the line moves %s over %d matches, and %d of %s shuffled orders are as steep"
                            measure
                            (rule.Size(abs total))
                            n
                            hits
                            (thousands shuffles)
                    else
                        sprintf
                            "%s: the line moves %s over %d matches, and %d of %s shuffled orders move%s as far"
                            measure
                            (rule.Size(abs total))
                            n
                            hits
                            (thousands shuffles)
                            others
                )
            else
                let first = snd (List.head input.PerMatch)
                let under = List.map snd (List.tail input.PerMatch)

                let shuffled =
                    match together, hits with
                    | 1, 0 -> "none was as steep"
                    | 1, 1 -> "1 was as steep"
                    | 1, several -> sprintf "%d were as steep" several
                    | _, 0 -> sprintf "none moved%s as far" others
                    | _, several -> sprintf "%d moved%s as far" several others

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
                                  "Of %s shuffled orders of the same %d %s, %s"
                                  (thousands shuffles)
                                  n
                                  (if together = 1 then "results" else "matches")
                                  shuffled,
                              float (hits + 1) / float (shuffles + 1),
                              "the match order shuffled, whole matches together, from a fixed start",
                              first,
                              under
                          ) ]
                      Window = input.Scope.Window
                      Limits = limits rule.OneIn together }

        let rec answer (checks: (Rule * TrendInput) list) (early: Outcome option list) (hits: int list) =
            match checks, early, hits with
            | _ :: laterChecks, Some outcome :: laterEarly, _ -> outcome :: answer laterChecks laterEarly hits
            | check :: laterChecks, None :: laterEarly, own :: laterHits -> found check own :: answer laterChecks laterEarly laterHits
            | _ -> []

        answer checks early hitsOf

/// Trend for one measure on its own.
let direction (rule: Rule) : Analysis<TrendInput> =
    fun input -> List.head (directions [ rule, input ])
