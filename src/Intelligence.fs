/// What was found, about whom, from which facts, by which method, and what else could explain it.
///
/// docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md, sections 6 and 7; the contracts are written out in
/// docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md, and what the compiler refuses in docs/GIO-INTELLIGENCE-PROOF.md.
///
/// Three rules are held by the types rather than by a reader:
///   a fact is reported by a source or computed from reported facts, never inferred;
///   an inferred claim cannot be written without another explanation beside it;
///   a method that has not seen enough concludes nothing.
module Intelligence

open Journalism

// --- subjects ----------------------------------------------------------------

type Kind =
    | Competition
    | Season
    | Team
    | Player
    | Match

/// How a subject was tied to the ids it carries. There is no case for a guess: an ambiguous or unmatched entity is not a
/// subject, and an analysis that meets one answers `Unavailable`.
type Linked =
    | ByProviderId
    | ByRule of rule: string

type ProviderId = { Provider: string; Id: string }

type Subject =
    private
        { Kind: Kind
          Name: string
          Ids: ProviderId * ProviderId list
          Linked: Linked }

/// `None` when the name, a provider or an id is blank: a blank id joins to every other blank id.
let subject (kind: Kind) (name: string) (linked: Linked) (first: ProviderId) (rest: ProviderId list) : Subject option =
    let blank (s: string) = System.String.IsNullOrWhiteSpace s

    if blank name || (first :: rest) |> List.exists (fun p -> blank p.Provider || blank p.Id) then
        None
    else
        Some { Kind = kind; Name = name; Ids = (first, rest); Linked = linked }

let kindOf (s: Subject) = s.Kind
let nameOf (s: Subject) = s.Name
let idsOf (s: Subject) = fst s.Ids :: snd s.Ids
let linkedBy (s: Subject) = s.Linked

// --- facts -------------------------------------------------------------------

/// Where a reported value came from. `FetchedAt` is ISO-8601 UTC in one format, so the earlier of two sorts first.
type SourceRef =
    { Provider: string
      From: string
      Field: string
      FetchedAt: string }

type Datum =
    /// A provider said it.
    | Reported of statement: string * value: float * source: SourceRef
    /// Arithmetic over other facts, named. It cannot be built from nothing.
    | Computed of statement: string * value: float * how: string * first: Datum * rest: Datum list

let valueOf (d: Datum) =
    match d with
    | Reported(_, value, _) -> value
    | Computed(_, value, _, _, _) -> value

let rec sourcesOf (d: Datum) : SourceRef list =
    match d with
    | Reported(_, _, source) -> [ source ]
    | Computed(_, _, _, first, rest) -> (first :: rest) |> List.collect sourcesOf

// --- claims ------------------------------------------------------------------

/// What is known about one other explanation.
type Test =
    | Untested
    | RuledOut of by: Datum
    | StillPossible of because: Datum

type Alternative = { Explanation: string; Test: Test }

type Claim =
    /// Read off the facts: a count, a change, a comparison.
    | Measured of statement: string
    /// A reading the facts do not state.
    | Inferred of statement: string * reasoning: string * first: Alternative * rest: Alternative list

/// How far a claim can be leaned on. Derived from the claim; no caller sets it.
type Standing =
    | Counted
    | AlternativesRuledOut
    | Open of alternatives: int

// --- findings ----------------------------------------------------------------

/// The time a finding is about.
type Period =
    /// A phrase the prose style accepts: a season, a series, a run of games.
    | Named of TimeWindow
    /// One match, by its FIELD day.
    | WithinMatch of day: string

/// A named way of reaching a claim, and the fewest observations it will reach one from.
type Method =
    { Name: string
      Version: int
      Needs: int }

type Evidence =
    { Subjects: Subject * Subject list
      Claim: Claim
      Facts: Datum * Datum list
      Window: Period
      Limits: string list }

type Finding =
    private
        { Evidence: Evidence
          Method: Method
          Sample: int }

/// What an analysis answers. `NothingNotable` looked and found nothing; `Unavailable` could not look.
type Outcome =
    | Found of Finding
    | NothingNotable of why: string
    | Insufficient of have: int * need: int
    | Unavailable of what: string
    | NotApplicable of why: string

/// The only way to a `Finding`.
let conclude (method: Method) (sample: int) (evidence: Evidence) : Outcome =
    let need = max 1 method.Needs

    if sample < need then
        Insufficient(sample, need)
    else
        Found { Evidence = evidence; Method = method; Sample = sample }

let evidenceOf (f: Finding) = f.Evidence
let methodOf (f: Finding) = f.Method
let sampleOf (f: Finding) = f.Sample

let private alternativesOf (claim: Claim) =
    match claim with
    | Measured _ -> []
    | Inferred(_, _, first, rest) -> first :: rest

let standingOf (f: Finding) : Standing =
    match f.Evidence.Claim with
    | Measured _ -> Counted
    | Inferred _ ->
        let unsettled =
            alternativesOf f.Evidence.Claim
            |> List.filter (fun a ->
                match a.Test with
                | RuledOut _ -> false
                | Untested
                | StillPossible _ -> true)
            |> List.length

        if unsettled = 0 then AlternativesRuledOut else Open unsettled

/// A finding is only as fresh as its oldest input, the facts that tested its alternatives included.
let asOf (f: Finding) : string =
    let tested =
        alternativesOf f.Evidence.Claim
        |> List.choose (fun a ->
            match a.Test with
            | RuledOut d
            | StillPossible d -> Some d
            | Untested -> None)

    (fst f.Evidence.Facts :: snd f.Evidence.Facts) @ tested
    |> List.collect sourcesOf
    |> List.map (fun s -> s.FetchedAt)
    |> List.min

/// Evidence evaluation: record what a further fact says about one alternative. A claim with no alternative of that
/// name is returned as it was.
let testAlternative (explanation: string) (test: Test) (f: Finding) : Finding =
    match f.Evidence.Claim with
    | Measured _ -> f
    | Inferred(statement, reasoning, first, rest) ->
        let mark (a: Alternative) =
            if a.Explanation = explanation then { a with Test = test } else a

        { f with
            Evidence = { f.Evidence with Claim = Inferred(statement, reasoning, mark first, List.map mark rest) } }

// --- words -------------------------------------------------------------------

let private sentence (s: string) =
    if s.EndsWith "." then s else s + "."

/// What a fact says, in words.
let statementOf (d: Datum) =
    match d with
    | Reported(statement, _, _) -> statement
    | Computed(statement, _, _, _, _) -> statement

/// The paragraph for a finding, written from the record and nothing else: the claim, the facts under it, and every
/// other explanation with what is known about it.
let paragraph (f: Finding) : string =
    let facts =
        (fst f.Evidence.Facts :: snd f.Evidence.Facts) |> List.map (statementOf >> sentence)

    let claim =
        match f.Evidence.Claim with
        | Measured statement -> [ sentence statement ]
        | Inferred(statement, _, _, _) -> [ sentence statement ]

    let others =
        alternativesOf f.Evidence.Claim
        |> List.map (fun a ->
            match a.Test with
            | Untested -> sprintf "Not tested: %s." a.Explanation
            | RuledOut by -> sprintf "Ruled out: %s. %s" a.Explanation (sentence (statementOf by))
            | StillPossible because ->
                sprintf "Still possible: %s. %s" a.Explanation (sentence (statementOf because)))

    String.concat " " (claim @ facts @ others)

// --- analysis inputs (plan section 7) ----------------------------------------
//
// Declared here so that every analysis takes the same subjects, facts and window and answers with an `Outcome`.
// Evidence evaluation is `testAlternative` above.

type Scope =
    { About: Subject * Subject list
      Measure: string
      Window: Period }

/// One reading of a measure at a point in a match or a season.
type Observation =
    { At: float
      Value: float
      Seen: SourceRef }

/// Something that happened. `'what` is the sport's own list of happenings, so an analysis cannot be handed a word it
/// does not know. `Minute` is the match minute plus added/100: 45+2 is 45.02 and sorts before 46. `By` is the side.
type Occurrence<'what> =
    { Minute: float
      What: 'what
      By: Subject option
      Told: SourceRef }

/// Change detection: did the measure move at the pivot?
type ChangeInput =
    { Scope: Scope
      Series: Observation list
      Pivot: float }

/// Trend analysis: one value per match, oldest first.
type TrendInput =
    { Scope: Scope
      PerMatch: (Subject * Datum) list }

/// Contextual comparison: one value against a named population.
type ComparisonInput =
    { Scope: Scope
      Of: Datum
      Against: Datum list
      Population: string }

/// Event analysis: what happened in the minutes either side of one event.
type EventInput<'what> =
    { Scope: Scope
      Events: Occurrence<'what> list
      Around: Occurrence<'what>
      Span: float }

type Analysis<'input> = 'input -> Outcome
