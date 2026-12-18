module Desk

open System
open Fable.Core
open Fable.Core.JsInterop
open Thoth.Json
open Units

// Decoders for the real /context/date/<date> payload served by field-relay-nba.
// Every shape here was observed on a live response, not inferred from a schema.
// A verbatim capture lives in data/context-2026-05-15.json.

/// `went_to_ot` arrives as 0, 1, or null. It is an integer standing in for a
/// tri-state, where null means "not known yet" rather than "no" — a game still
/// in progress has not not-gone-to-overtime. Modelled as three real cases so
/// the "unknown" branch cannot be silently treated as `false`.
type OvertimeStatus =
    | RegulationOnly
    | WentToOvertime
    | OvertimeUnknown

/// A field that the relay serves as a *string containing JSON* rather than as
/// JSON. FOUR real fields do this: drama_arc, opening_odds, closing_odds — and
/// `tags`, which was missed until the archive spec was read.
///
/// The evidence for `tags` is the relay's own `/archive/tagged/:tag` route:
///
///     SELECT * FROM regular_season_games WHERE tags LIKE ?
///       .bind(`%"${tag}"%`)
///
/// Binding `%"tag"%` — with the quotes inside the pattern — only matches if the
/// column holds a JSON array serialised as text. A native array column would
/// not be queried that way.
///
/// The inner failure is kept as data rather than thrown, so one malformed
/// odds blob does not take the whole game — and therefore the whole
/// scoreboard — down with it. `NotPresent` is a real null, distinct from
/// `Malformed`, which is a present-but-broken value worth reporting.
type Nested<'T> =
    | NotPresent
    | Decoded of 'T
    | Malformed of string

/// A calendar day in FIELD's canonical zone, America/New_York.
///
/// The defect this replaces was a bare `string` date with an implicit zone —
/// the same shape as a signed handicap with an unstated side, and the same
/// class of bug. `todayUtc()` was correct-looking and wrong for four hours a
/// night.
///
/// Two separate questions were being conflated:
///
///   1. What zone does the relay's `date` column use? A property of the data.
///      Measured, not assumed: across a live 18-game slate, 8 games start on a
///      LATER UTC day than their `date` and none start earlier. The date runs
///      behind UTC, never ahead — Western-hemisphere keying, consistent with
///      ET and inconsistent with UTC.
///
///      What that test CANNOT see, found 2026-10-16: a UTC-keyed row. Its
///      `date` equals the UTC day of its own `start_time`, so it scores EQUAL
///      rather than earlier, and equal is also what correct ET keying gives
///      every game that does not cross UTC midnight. "None earlier" holds under
///      ET keying, under UTC keying, and under a mixture — so it bounds the
///      direction of the offset and says nothing about which keying any single
///      row used.
///
///      The discriminating form compares each row against BOTH candidates:
///      `date` equal to the ET day of `start_time` versus equal to its UTC day,
///      over the rows where those two differ. Run that way over the whole
///      archive: 821 ET, 13 UTC, 0 ambiguous at 2026-10-17. Every UTC-keyed row
///      was CFL, 100% of CFL's discriminating rows, from a writer that sliced
///      the vendor's UTC timestamp. That writer was fixed and the 13 rows
///      migrated on 2026-10-19, under field-relay-nba
///      CC-CMD-2026-10-16-cfl-archive-date-keying, which also added
///      scripts/check-archive-date-keying.mjs, the per-row guard this comment's
///      test could not be. Re-measured 2026-10-20: 847 ET, 0 UTC, 0 neither.
///
///   2. What day is it for the viewer? A property of the person reading the
///      page, who is on the US east coast. No measurement can change that, and
///      treating it as blocked on (1) was over-caution: at 21:00 ET the viewer
///      wants tonight's slate and `todayUtc()` hands them tomorrow's.
///
/// Canonical ET rather than the browser's local zone, deliberately. FIELD's
/// smoke, cron, SW_VERSION and relay day-boundary are all America/New_York, so
/// a browser-local page would disagree with the rest of the system the moment
/// the reader travels.
type FieldDay = private FieldDay of string

/// The FIELD-zone day containing a given instant.
///
/// Takes the instant rather than reading the clock, so it is a pure function
/// and can be tested at fixed points. That is not incidental: the first version
/// read `new Date()` internally, and the only assertion that could reach it
/// compared its output to "today" — which is identical under UTC, under a
/// hardcoded -4, and under the correct rules for twenty hours out of every
/// twenty-four. Both mutations passed 11/11. A guard whose one real assertion
/// is time-dependent, in precisely the window that is hard to reach, is false
/// confidence.
///
/// Via `Intl` with an IANA zone name, not a fixed offset. EST/EDT changes on
/// the second Sunday in March and the first Sunday in November; hand-rolling
/// that is how a date library becomes a bug, and the browser and Node both
/// already carry the rules.
[<Emit("""(() => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date($0));
  const g = t => p.find(x => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
})()""")>]
let private dayInFieldZone (epochMs: float) : string = jsNative

/// The FIELD-zone day for an arbitrary instant. Pure, and therefore testable.
let fieldDayAt (instant: DateTimeOffset) : FieldDay =
    FieldDay(dayInFieldZone (float (instant.ToUnixTimeMilliseconds())))

/// Today in FIELD's zone. The only impure entry point, and a one-liner over
/// `fieldDayAt` so there is nothing here that the fixed-instant tests miss.
let fieldToday () : FieldDay = fieldDayAt DateTimeOffset.UtcNow

/// Lifts a relay date string into the canonical zone.
///
/// This ASSERTS the relay's `date` is a FIELD-zone day. Measured per row over
/// the whole archive on 2026-10-17: true for 821 of 834 rows whose UTC and ET
/// days differ, and FALSE for 13 — all CFL, stamped from the vendor's UTC
/// timestamp, primary key included. Fixed and migrated on 2026-10-19 under
/// field-relay-nba CC-CMD-2026-10-16-cfl-archive-date-keying; re-measured
/// 2026-10-20 at 847 of 847. Before that fix this function returned a day one
/// ahead for a CFL game kicking off after 20:00 ET.
///
/// The previous note here said the measurement supported this "for every sport
/// observed with a start time", which was true of the 18-game slate it came
/// from and not of the table.
///
/// Still unproven for the AFL, and the reason is not the one previously
/// recorded. It was given as zone geometry — an Australian fixture lands in the
/// small hours UTC either way. The real reason is that all 138 AFL rows have an
/// EMPTY `start_time` (measured 2026-10-20), so there is nothing to compare for
/// any fixture at any hour. Zone geometry would be the obstacle if the column
/// were populated. Recorded rather than glossed, and corrected rather than left
/// plausible.
let fieldDayOfIso (iso: string) : FieldDay option =
    if iso.Length = 10 && iso.[4] = '-' && iso.[7] = '-' then Some(FieldDay iso) else None

let fieldDayIso (FieldDay iso) = iso

/// Whole-day arithmetic, built from the three integer parts rather than parsed.
/// A bare parse of a date-only string is read in the runtime's LOCAL zone, so
/// stepping a day could drift; integers cannot.
let fieldDayShift (days: int) (FieldDay iso) : FieldDay =
    match iso.Split('-') with
    | [| y; m; d |] ->
        match System.Int32.TryParse y, System.Int32.TryParse m, System.Int32.TryParse d with
        | (true, yy), (true, mm), (true, dd) ->
            let shifted = System.DateTime(yy, mm, dd).AddDays(float days)
            FieldDay(sprintf "%04d-%02d-%02d" shifted.Year shifted.Month shifted.Day)
        | _ -> FieldDay iso
    | _ -> FieldDay iso

/// ISO-8601 days compare correctly as plain strings, and both sides are now
/// known to be in the same zone — which is the whole point of the type.
let fieldDayIsBefore (FieldDay a) (FieldDay b) = a < b

type Odds =
    { Source: string
      MoneylineHome: int option
      MoneylineAway: int option
      /// The draw price, present only in a three-way (association-football)
      /// market. Absent in every committed capture — all MLB, a two-way sport —
      /// so it decodes to None there. Its presence is what lets a soccer card
      /// form a real three-way win probability rather than the two-way complement
      /// that folds the draw into the away side.
      MoneylineDraw: int option
      /// When this snapshot was taken. Decoded because it is the only way to
      /// check that an "opening" and a "closing" price are actually a sequence
      /// — and in the committed capture, they are not.
      CapturedAt: DateTimeOffset option
      RawCapturedAt: string option
      // The handicap and the total, as the relay nests them. Kept as the raw
      // four numbers here; their *relationships* are derived below, because
      // that is where the shape claims live and the shape is what turned out
      // to be interesting.
      SpreadHome: float option
      SpreadAway: float option
      // The PRICE beside the handicap, served by the relay since 2026-08-26
      // (field-relay-nba b3aae99, `spreadFrom` in src/odds-shape.js). Reading
      // `point` alone made thirteen games over sixty days look like the
      // moneyline and the handicap disagreed; `+1.5 at -240` is a favourite's
      // ordinary alternate line and `+1.5 at +130` is a contradiction, and the
      // point cannot tell them apart. Optional because every capture before
      // that date has none and always will.
      SpreadHomePrice: float option
      SpreadAwayPrice: float option
      TotalOver: float option
      TotalUnder: float option
      // WHETHER THE KEY WAS THERE AT ALL, which the four `float option`s above
      // cannot say. `spread: {"home":null,"away":null}` and no `spread` key
      // produce identical Nones, and `EPL_2026-08-29_bournemouth_everton`
      // `closing_odds` carries exactly the first. Measured 2026-09-21 by
      // cross-checking `scripts/odds-shape-census.mjs` (18 spread keys on that
      // slate) against `spreadOf` (17) — the disagreement WAS the finding.
      SpreadKeyPresent: bool
      TotalKeyPresent: bool }

/// What the relay's two side-columns hold for a sport that stages an EVENT
/// rather than a contest between two sides.
///
/// Measured per sport, never inferred. A statement about what the relay
/// WRITES, not about how the sport is played.
type EventShape =
    /// `home` names the event, `away` names the stage within it, `home_score`
    /// carries the figure the leader carries — not a side's score — and `note`
    /// carries that leader by name.
    ///
    /// Measured 2026-08-24, BMW Championship R4
    /// (`outbox/sport-vocabulary-2026-08-25T01-24-34-105Z.json`):
    ///
    ///     home = "BMW Championship"    away = "R4"
    ///     home_score = -17             away_score = null
    ///     note = "Wyndham Clark -17"   league = "PGA Tour"
    ///
    /// `-17` is called the figure the leader carries, not "the score to par".
    /// What was OBSERVED is that `home_score` and the number inside `note`
    /// agree. "To par" is golf knowledge, and a convention here is derived
    /// from a measurement or not asserted — the same rule that keeps
    /// `Sport.IPL` unmodelled.
    | LeaderboardSnapshot

/// How a sport names a fixture.
///
/// Not cosmetic. FIELD's Rule 50 (SPORT-DISPLAY-A) lists home/away order as the
/// first field of the sport registry precisely because it is sport-specific, and
/// this laboratory got it wrong: every card rendered "%s @ %s" away home, the
/// American convention, including AFL — so a Sydney home game rendered as
/// "Collingwood @ Sydney". Nothing caught it, because a string sport carries no
/// convention with it.
type Matchup =
    /// "Away @ Home". NFL, NBA, MLB, NHL.
    | AwayAtHome
    /// "Home v Away". AFL, and association football.
    | HomeVersusAway
    /// The sport is not modelled, so its convention is genuinely unknown.
    /// Rendered home-first with a neutral separator and flagged in the UI —
    /// guessing at a convention is how the bug above happened.
    | UnknownConvention
    /// Not a contest. There are not two sides, so there is no pair to order
    /// and no separator between them that would be honest.
    ///
    /// ONE `EventShape` case, deliberately. The obvious second is a `NoSides`
    /// for `sport = "PGA Tour"` rows, whose side-columns are both null. It
    /// would be wrong: those rows are DUPLICATES of a golf row — same ESPN
    /// event 401811963 on both, measured 2026-08-25 — produced by the relay's
    /// generic scoreboard walker writing a tour into the sport column. Giving
    /// them an `EventShape` would enshrine a category error as a thing this
    /// laboratory understands. See `docs/CC-CMD-2026-08-25-golf-sport-label.md`.
    /// A second case arrives when a second non-contest sport is measured.
    | NotAContest of EventShape

/// The sports this laboratory models.
///
/// Production keeps sport identity in at least five separate string-keyed maps
/// (`SPORT_COLORS`, `SPORT_ICONS`, `SPORT_CHIP_LABELS`, `SPORT_META`,
/// `ESPN_SPORTS` — all confirmed present in its code map), and Rule 50 exists to
/// unify them into one `SPORT_DISPLAY_RULES` registry. That rule has been
/// "Specced, not yet built" for months; `SPORT_DISPLAY_RULES` is absent from the
/// real source. Rules 51, 52 and 53 are the same shape and equally unbuilt.
///
/// `Unrecognised` is NOT a fallback. It is the same device as `Nested.Malformed`
/// — a real state, rendered visibly and reported by the drift sentinel, so an
/// unmodelled sport shows up as an alarm within a day rather than being quietly
/// absorbed. The fix when it fires is to add the case, which the compiler then
/// forces through every function in the registry.
[<RequireQualifiedAccess>]
type Sport =
    | AFL
    /// The AFL Women's competition ("NAB AFLW"), a case of its own and not folded into `AFL`: four AFL / AFLW double-headers a season put the same
    /// clubs on one day, and the twin rule keys on `t.Sport = g.Sport`, so two cases cannot merge. The relay writes its rows (sport `AFLW`,
    /// field-relay-nba `seedAflwArchive`, 2026-11-23) and serves its feed (`/v2/games?sport=aflw`); docs/CC-CMD-2026-11-22-aflw-live-source.md.
    | AFLW
    | MLB
    | MLS
    | WNBA
    | EFLCup
    | NFL
    | CFL
    /// FBS college football. Modelled on the same day the relay seeded it
    /// (field-relay-nba `c52f496`) rather than on first observation, which is
    /// the exception this comment exists to justify -- see the registry entry.
    | CFB
    /// Spanish top-flight association football. The relay labels it "La Liga",
    /// with the space, and the drift sentinel reported it unmodelled from
    /// 2026-08-16.
    | LaLiga
    /// German top flight. First observed live on 2026-08-28 — Bayern 5-1
    /// Stuttgart at the Allianz Arena rendered under "Bundesliga · UNMODELLED
    /// SPORT", and the sentinel filed issue #5 the same day.
    | Bundesliga
    /// English top-flight association football. First observed live on
    /// 2026-08-21 — Arsenal v Coventry at the Emirates rendered on the desk
    /// under "EPL · UNMODELLED SPORT". The relay's archive labels it "EPL" (the
    /// `sport` on game_live_epl_401879301 and on the game row — game rows and
    /// briefs share one vocabulary, the way "La Liga"/"EFL Trophy" appear
    /// identically in both). The fetch layer uses the lowercase slug "epl"; the
    /// archive canonicalises to "EPL", which is what /context/date serves.
    | EPL
    /// French top-flight association football. The relay labels it "Ligue 1",
    /// with the space. First served 2026-08-21; the drift sentinel reported it
    /// unmodelled on 2026-08-22 and every run since.
    | Ligue1
    /// Italian top-flight association football. The relay labels it "Serie A",
    /// with the space. First served 2026-08-22, reported unmodelled the same
    /// day.
    | SerieA
    /// The UEFA club competitions and the other association-football
    /// competitions the relay archives. Added 2026-08-23 once
    /// `sport-vocabulary-check` measured real two-sided rows for each — Celtic
    /// 3-0 LASK Linz, Crystal Palace 1-0 Rayo Vallecano, Spain 1-0 Argentina,
    /// Mansfield 1-4 Man City U21. `CC-CMD-2026-08-20-uefa-club-competitions`
    /// said not to model them while the archive showed zero rows, and that was
    /// right at the time; the rows exist now, so the same rule says model them.
    | UEFAChampionsLeague
    | UEFAChampionsLeagueQualifying
    | UEFAEuropaLeague
    | UEFAEuropaLeagueQualifying
    | UEFAEuropaConferenceLeague
    | UEFAEuropaConferenceLeagueQualifying
    | FIFAWorldCup
    | EFLTrophy
    /// England's knockout cup, ESPN slug `eng.fa`. The relay registered it on
    /// 2026-11-06 (field-relay-nba, CC-CMD-2026-08-08-fa-cup-coverage) as the
    /// label "FA Cup", with the space, and it archives under that label. Modelled
    /// the day the relay carries it rather than on the first slate that holds a
    /// fixture, the CFB exception again: otherwise the first FA Cup day renders
    /// under "FA Cup · UNMODELLED SPORT" with "vs" for both sides, as Bundesliga
    /// once did. HomeVersusAway because the relay's ESPN adapter orders sides by
    /// `homeAway`, the same code that serves EFL Cup and EFL Trophy; the first
    /// archived row has not been read yet (see sport-registry-check).
    | FACup
    /// England's second, third and fourth tiers, ESPN slugs `eng.2`, `eng.3` and `eng.4`. The relay seeds them under the labels "EFL Championship",
    /// "EFL League One" and "EFL League Two" (field-relay-nba `SOCCER_LEAGUE_LABELS`; its feed keys `eflchamp`, `eflone` and `efltwo` are in `V2_LEAGUES`),
    /// and the drift sentinel's own readings list the Championship as missing from 2026-11-26 09:44Z and all three from 21:17Z that day (issue #66). Three
    /// cases and not one "EFL league": a case carries its own feed key (`LiveScore.liveSportKey`, and no two soccer sports share one), and `sportOfString`
    /// resolves one relay label to one case.
    | EFLChampionship
    | EFLLeagueOne
    | EFLLeagueTwo
    /// North American basketball and ice hockey. The `Matchup` type's own
    /// documentation names both as "Away @ Home" — a statement already made in
    /// this file, not a convention imported from outside it.
    | NBA
    | NHL
    /// Modelled as a case so it can be DECLARED unmodelled rather than merely
    /// unrecognised — see `Omission` below. Golf itself stays unmodelled.
    | Golf
    /// The relay's other label for golf. Measured 2026-08-23: PGA Tour rows
    /// carry `home = null` AND `away = null` — not even the packed
    /// tournament/round string golf rows carry. Its own case so the desk can
    /// render the label it was served rather than showing "golf".
    | PGATour
    /// Twenty20 cricket. A real two-sided contest — Delhi Capitals v Lucknow
    /// Super Giants — unlike golf. Declared unmodelled because its home/away
    /// convention has not been DERIVED here.
    | IPL
    /// Present in the relay's label vocabulary with no row this repo has ever
    /// sampled. Declared rather than modelled, because a case with no observed
    /// fixture is a guess wearing a type.
    | UFL
    | Unrecognised of raw: string

/// Everything the renderer is allowed to know about a sport. One record, one
/// exhaustive match, so "added a sport, forgot a map" is a compile error rather
/// than five maps quietly disagreeing.
type SportMeta =
    { Label: string
      Matchup: Matchup
      /// Rule 50 names `isSoccer` explicitly, and lists `sportName.includes("MLS")`
      /// among the prohibited patterns it exists to eliminate.
      IsSoccer: bool
      /// False for anything the desk will not render under a convention.
      /// Surfaced in the UI so an unmodelled sport is visible rather than
      /// silently rendered under a guess.
      Modelled: bool
      /// Why this sport is deliberately NOT modelled, when that is a decision
      /// rather than a gap.
      ///
      /// `Modelled = false` used to mean two different things with nothing to
      /// tell them apart: "nobody has looked at this yet" and "we looked, and
      /// leaving it unmodelled is the correct answer". The drift sentinel
      /// alarms on the first and must not alarm on the second, or it reports
      /// the same permanent finding twice a day forever — and an alarm that can
      /// never be cleared trains people to ignore the next one, which is the
      /// exact reasoning the sentinel's own issue-closing step already uses.
      ///
      /// Same device as `Scouting.venuesWithoutParkFactors` for venues with no
      /// park factors, and `tryUmpire` returning None for umpires production
      /// genuinely has no entry for: naming the known-absent case is what makes
      /// the remaining alarms mean something.
      ///
      /// `Some reason` is a recorded decision. `None` on an unmodelled sport is
      /// a real alarm.
      Omission: string option }

/// THE registry. Adding a case to `Sport` without adding it here does not
/// compile — see docs/SPORT-PROOF.md for the compiler refusing exactly that.
/// EVERY Sport case, for exhaustive iteration.
///
/// It did not exist until 2026-08-29, and its absence is why every consumer
/// carried its own list. `sport-registry-check.mjs` graded seven sports and
/// `docs-check.mjs` claimed `sports.modelled` from the same seven, while the DU
/// below holds 28. A check named "The sport registry matches what
/// production serves" was looking at a quarter of the registry.
///
/// "FIELD — Unification Specs v1.0" (Drive, May 24 2026) names this exact root
/// cause for the sibling product: "any time a new sport is added ... a bug is
/// possible because the identity logic exists in at least 6 different places."
/// Its SPEC 1 proposes one `SPORT_DISPLAY_RULES` object as the single source.
/// `sportMeta` below already IS that object, and is compiler-enforced -- adding
/// a case without a registry entry does not compile. What was missing was a way
/// to WALK it, so consumers transcribed instead.
///
/// `Unrecognised of raw: string` is deliberately absent: it is not a sport, it
/// is the honest answer for a competition the registry has never seen, and it
/// carries a payload so it is a function rather than a value. Every NAMED sport
/// is here; the 28th case is the one that means "not one of these".
///
/// Completeness is asserted, not trusted: sport-registry-check counts the `|`
/// cases in this file's Sport DU, subtracts the payload-carrying one, and
/// requires the two numbers to agree -- so a case added above and forgotten
/// here fails the run.
let allSports = [ Sport.AFL; Sport.AFLW; Sport.MLB; Sport.MLS; Sport.WNBA; Sport.EFLCup; Sport.NFL; Sport.CFL; Sport.CFB; Sport.LaLiga; Sport.Bundesliga; Sport.EPL; Sport.Ligue1; Sport.SerieA; Sport.UEFAChampionsLeague; Sport.UEFAChampionsLeagueQualifying; Sport.UEFAEuropaLeague; Sport.UEFAEuropaLeagueQualifying; Sport.UEFAEuropaConferenceLeague; Sport.UEFAEuropaConferenceLeagueQualifying; Sport.FIFAWorldCup; Sport.EFLTrophy; Sport.FACup; Sport.EFLChampionship; Sport.EFLLeagueOne; Sport.EFLLeagueTwo; Sport.NBA; Sport.NHL; Sport.Golf; Sport.PGATour; Sport.IPL; Sport.UFL ]

let sportMeta (sport: Sport) : SportMeta =
    match sport with
    | Sport.AFL -> { Label = "AFL"; Matchup = HomeVersusAway; IsSoccer = false; Modelled = true; Omission = None }
    // AFL.com.au writes "Collingwood v Hawthorn" for the women's competition as for the men's: home first, "v". The convention is the AFL's own, not read from the
    // relay's feed (which names home and away explicitly), and it is the same one `Sport.AFL` carries.
    | Sport.AFLW -> { Label = "AFLW"; Matchup = HomeVersusAway; IsSoccer = false; Modelled = true; Omission = None }
    | Sport.MLB -> { Label = "MLB"; Matchup = AwayAtHome; IsSoccer = false; Modelled = true; Omission = None }
    // Association football names the home side first, everywhere. Both of these
    // are `IsSoccer = true`, which is the field Rule 50 names explicitly and
    // whose absence produced `sportName.includes("MLS")` in production.
    | Sport.MLS -> { Label = "MLS"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.EFLCup -> { Label = "EFL Cup"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.WNBA -> { Label = "WNBA"; Matchup = AwayAtHome; IsSoccer = false; Modelled = true; Omission = None }
    // Gridiron, North American convention: the visiting side is named first,
    // "Cowboys at Eagles". Same convention already encoded above for MLB and
    // WNBA, and the basis is stated rather than derived — ESPN is unreachable
    // from this sandbox (HTTP 000 at the proxy), so this is a convention
    // judgement recorded for review, exactly like the soccer entries below it.
    //
    // Added because production has NFL as a first-class sport while laboratory
    // rendered it `Unrecognised` — drift-sentinel reported `unmodelled: NFL,
    // CFL, golf` on 2026-08-14 and again on 2026-08-15, and an unmodelled sport
    // renders "Home vs Away" regardless of which side the relay calls home.
    | Sport.NFL -> { Label = "NFL"; Matchup = AwayAtHome; IsSoccer = false; Modelled = true; Omission = None }
    | Sport.CFL -> { Label = "CFL"; Matchup = AwayAtHome; IsSoccer = false; Modelled = true; Omission = None }
    // College football. Gridiron, so the same AwayAtHome convention as NFL and
    // CFL directly above -- not a guess: the client renders CFB through the same
    // generic path as NFL (`injectV2SportSection`), and the relay's own
    // `adaptESPNFootball` handles both leagues with one adapter.
    //
    // MODELLED AHEAD OF FIRST OBSERVATION, which every other entry here refuses
    // to do. UFL's `Omission` states the rule: modelling from a family
    // resemblance "would be an inference about a competition this repo has no
    // observation of". CFB is the case that rule was not written for, and the
    // difference is not that CFB feels safer -- it is that the observation is
    // scheduled rather than hypothetical:
    //
    //   * The relay seeds it as of `c52f496` (2026-08-27), label 'CFB',
    //     declared in that commit BEFORE any row was written.
    //   * The first FBS slate is 2026-08-29 -- two days out, 8 games, already
    //     measured on ESPN by `scripts/cfb-volume-probe.mjs`.
    //   * UFL had no such date. Its blocker was "the day a row appears", with
    //     nothing scheduled to make one appear.
    //
    // Waiting would mean rendering a real 2026-08-29 slate as "UNMODELLED
    // SPORT" for the sake of a rule whose purpose -- not inventing a convention
    // for a competition nobody has seen -- is already satisfied by the client's
    // shipped CFB rendering and the relay's own football adapter.
    //
    // The drift sentinel is the check either way: if 'CFB' is not the label the
    // archive serves, it reports `unmodelled: CFB` within a day, exactly as it
    // reported NFL, CFL and golf on 2026-08-14.
    | Sport.CFB -> { Label = "CFB"; Matchup = AwayAtHome; IsSoccer = false; Modelled = true; Omission = None }
    // Association football, so the same convention as MLS and EFL Cup above.
    // This is read off the data rather than assumed: `data/brief-join-corpus.json`
    // carries four fixtures whose ids list the home side first and agree with
    // the `home` field — `La Liga_2026-08-15_alavs_getafe` with home Alavés,
    // away Getafe. Guessing a convention is what produced the AFL transposition,
    // so the evidence is named here.
    | Sport.LaLiga -> { Label = "La Liga"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    // Association football, home first — same convention as MLS / EFL Cup / La
    // Liga above. Read off the live desk, not assumed: Arsenal (home, at the
    // Emirates) was named first on the card, matching ESPN's `homeAway`, so the
    // relay did not transpose the sides. First served 2026-08-21.
    | Sport.EPL -> { Label = "EPL"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    // Association football, home first — the convention every soccer entry
    // above already uses. Applying the SOCCER convention to a soccer
    // competition is not the AFL mistake; that was applying an AMERICAN
    // convention to a non-American sport.
    //
    // What still needed evidence is whether the relay's own home/away is
    // correct for these two, and it is. Read off live briefs 2026-08-22:
    //   Ligue 1 — "Lyon secured a 2-0 win at Stadium Municipal de Toulouse",
    //     with "Toulouse ... +145 home underdogs" and "Lyon ... +185 away
    //     odds". Home is the ground's owner and the odds agree.
    //   Serie A — "Cagliari opened their season ... at Ennio Tardini, holding
    //     Parma", Cagliari named "the visitors" and Ennio Tardini being Parma's
    //     ground; and "Napoli ... 2-0 win against Genoa at Stadio Luigi
    //     Ferraris", Ferraris being Genoa's. Home is the ground's owner in both.
    // The sides are not transposed, so the desk can name them.
    | Sport.Ligue1 -> { Label = "Ligue 1"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.SerieA -> { Label = "Serie A"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    // The last of the big five, and modelled on the same terms as the two
    // above: the soccer convention is not a guess for a soccer competition,
    // and what needed evidence was whether the relay transposes the sides.
    //
    // It does not. Sampled from the archive 2026-08-28 by
    // scripts/sport-vocabulary-check.mjs (artifact
    // outbox/sport-vocabulary-2026-08-29T00-47-21-350Z.json):
    //
    //   Bundesliga_2026-08-28_bayern_stuttgart
    //   home Bayern, away Stuttgart, 5-1, venue Allianz Arena
    //
    // Allianz Arena is Bayern's ground, so home is the ground's owner — the
    // same test the Ligue 1 and Serie A entries above are read off, and the
    // same one the AFL transposition failed.
    | Sport.Bundesliga -> { Label = "Bundesliga"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    // DECLARED unmodelled. Every field is what `Unrecognised` would produce —
    // the desk still refuses to claim a two-sided contest — and the only thing
    // that changes is that the sentinel can tell this apart from a sport nobody
    // has looked at.
    | Sport.UEFAChampionsLeague -> { Label = "UEFA Champions League"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.UEFAChampionsLeagueQualifying -> { Label = "UEFA Champions League Qualifying"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.UEFAEuropaLeague -> { Label = "UEFA Europa League"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.UEFAEuropaLeagueQualifying -> { Label = "UEFA Europa League Qualifying"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.UEFAEuropaConferenceLeague -> { Label = "UEFA Europa Conference League"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.UEFAEuropaConferenceLeagueQualifying -> { Label = "UEFA Europa Conference League Qualifying"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.FIFAWorldCup -> { Label = "FIFA World Cup"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.EFLTrophy -> { Label = "EFL Trophy"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.FACup -> { Label = "FA Cup"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    // The three EFL leagues, modelled on the sentinel's own reading of 2026-12-01
    // (outbox/sport-vocabulary-2026-12-01T01-39-53-942Z.json: `missing` is exactly these three labels).
    // The convention is read off its sample rows, not assumed from the sport: all nine (three per league)
    // put the home club's own ground in `venue` -- Swansea at the Swansea.com Stadium, Blackburn at Ewood
    // Park, Lincoln City at the LNER Stadium, MK Dons at Stadium MK, Peterborough at London Road,
    // Wimbledon at The Cherry Red Records Stadium, Bristol Rovers at the Memorial Stadium, Exeter at
    // St James Park, Colchester at the JobServe Community Stadium -- so `home` is the home side, the
    // same test the Ligue 1, Serie A and Bundesliga entries above were read off.
    | Sport.EFLChampionship -> { Label = "EFL Championship"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.EFLLeagueOne -> { Label = "EFL League One"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.EFLLeagueTwo -> { Label = "EFL League Two"; Matchup = HomeVersusAway; IsSoccer = true; Modelled = true; Omission = None }
    | Sport.NBA -> { Label = "NBA"; Matchup = AwayAtHome; IsSoccer = false; Modelled = true; Omission = None }
    | Sport.NHL -> { Label = "NHL"; Matchup = AwayAtHome; IsSoccer = false; Modelled = true; Omission = None }
    | Sport.PGATour ->
        { Label = "PGA Tour"
          Matchup = UnknownConvention
          IsSoccer = false
          Modelled = false
          Omission = Some "NOT A SPORT. PGA Tour is a LEAGUE within golf, alongside the Korn Ferry, Champions, LPGA and DP World tours, and these rows are the relay's generic ESPN walker writing that tour into the sport column. Measured 2026-08-25: sport='PGA Tour' id='PGA Tour_2026-08-20_src401811963' carries espn_event_id 401811963, and sport='golf' id='golf_2026-08-24_bmwchampionship_r4' carries golf_401811963 -- the same BMW Championship, archived twice. home and away are null because relay src/index.js:7750 falls back to teams[0]/teams[1] on a field of players, whose competitors carry athlete and not team; home_score=away_score=-6 is the top two players of round one with their names stripped by that same lookup. This entry's PREVIOUS text said a non-contest Matchup case was the fix it shared with golf. That is disproved: golf needed the case and has it; this needs the relay to stop writing a tour into the sport column, per Rule 60. Unblocks when docs/CC-CMD-2026-08-25-golf-sport-label.md lands and no sport='PGA Tour' row appears for a date after that deploy -- at which point this Sport case is deleted, not modelled." }
    | Sport.IPL ->
        { Label = "IPL"
          Matchup = UnknownConvention
          IsSoccer = false
          Modelled = false
          Omission = Some "unlike golf this IS a two-sided contest -- Delhi Capitals v Lucknow Super Giants, 2026-05-11 -- so the obstacle is the convention, not the shape. Cricket's home/away naming has not been derived here, and every Matchup in this file was added from a measurement rather than from general knowledge; asserting one is how the AFL transposition happened. Scores are also null on both observed rows, so the relay is not capturing IPL results yet." }
    | Sport.UFL ->
        { Label = "UFL"
          Matchup = UnknownConvention
          IsSoccer = false
          Modelled = false
          Omission = Some "the label is in the relay's vocabulary but sport-vocabulary-check sampled no regular_season_games row for it on 2026-08-23, so nothing here has ever seen a UFL fixture. Modelling it from the NFL/CFL family would be an inference about a competition this repo has no observation of -- the same move CC-CMD-2026-08-20-uefa-club-competitions declined for the UEFA labels while their archive count was zero. Unblocks the day a row appears: re-run check:sport-vocabulary and read the sample." }
    // MODELLED 2026-08-25. The obstacle was never that golf could not be
    // modelled -- it was that every `Matchup` case asserted a contest, so the
    // desk rendered "BMW Championship vs R4" and stated that a tournament
    // played a round. `NotAContest` is that case. Golf is now rendered as the
    // event it is, and the leaderboard the row already carries -- `home_score`
    // and `note` -- is rendered instead of discarded.
    | Sport.Golf -> { Label = "golf"; Matchup = NotAContest LeaderboardSnapshot; IsSoccer = false; Modelled = true; Omission = None }
    | Sport.Unrecognised raw ->
        { Label = raw; Matchup = UnknownConvention; IsSoccer = false; Modelled = false; Omission = None }

/// The line an AFLW card carries about where its data came from (relay `docs/CC-CMD-2026-11-22-aflw-live-source.md` Task 6c, approved by the owner
/// 2026-11-27, and `outbox/ADR-004-aflapi-afl-com-au-source-acceptance-2026-11-27.md` there). AFLW's board and its archive rows are read from the AFL's own API and
/// no other sport's are, so this is the one sport that carries a line. It NAMES the source and claims nothing else: no licence, no endorsement, no partnership
/// (Rule 45.1: nothing here certifies a source). The wording is this one constant and is the owner's to change; the Suite pins that it names the source and
/// uses none of the words that would claim more. Every other sport has none, so every other card keeps its structure byte for byte.
let aflwSourceLine = "Data: AFL"
let sourceLineFor (sport: Sport) : string option =
    if sport = Sport.AFLW then Some aflwSourceLine else None

/// The only place a sport string becomes a `Sport`.
let sportOfString (raw: string) : Sport =
    match raw with
    | "AFL" -> Sport.AFL
    | "AFLW" -> Sport.AFLW
    | "MLB" -> Sport.MLB
    | "MLS" -> Sport.MLS
    | "WNBA" -> Sport.WNBA
    // The relay's own label, with the space. Matched verbatim rather than
    // normalised: a normaliser is a place for two spellings to silently become
    // one sport, which is the failure Rule 53 records for team names.
    | "EFL Cup" -> Sport.EFLCup
    | "NFL" -> Sport.NFL
    | "CFL" -> Sport.CFL
    // The relay's own label, chosen in field-relay-nba `c52f496` and matched
    // verbatim. No case fold and no "College Football" alias: that string is a
    // section HEADING in the client, never a sport key, and accepting a
    // spelling the archive has never served is how a normaliser starts.
    | "CFB" -> Sport.CFB
    // The relay's own label, with the space, matched verbatim for the same
    // reason "EFL Cup" is.
    | "La Liga" -> Sport.LaLiga
    // The Premier League. The archive serves "EPL"; the fetch layer's slug is
    // "epl". Both accepted — they are one competition, and a case difference is
    // not a second sport. This is the one place a case fold is warranted, and
    // it is spelled out rather than applied blanket, so it cannot silently
    // merge two genuinely different labels.
    | "EPL" | "epl" -> Sport.EPL
    // The relay's own labels, with the space, matched verbatim for the same
    // reason "EFL Cup" and "La Liga" are. No case fold here: unlike EPL, no
    // lowercase slug for these has been observed reaching the archive, and
    // accepting a spelling that has never been served is how a normaliser
    // quietly merges two sports.
    | "Ligue 1" -> Sport.Ligue1
    | "Serie A" -> Sport.SerieA
    // The relay's own label, matched verbatim like every other soccer entry.
    | "Bundesliga" -> Sport.Bundesliga
    // `golf` maps to a MODELLED case as of 2026-08-25. The relay packs an event
    // and a round into `home` and `away` —
    // `golf_2026-08-24_bmwchampionship_r4` carries "BMW Championship" and "R4"
    // — so those two fields are not opponents, and for a year every `Matchup`
    // case asserted a contest between two sides. That is what kept golf
    // unmodelled, and `NotAContest` is the case that ends it.
    //
    // What it renders now is more, not less: the row also carries
    // `home_score = -17` and `note = "Wyndham Clark -17"`, a named leader that
    // the desk used to discard while stating that a tournament played a round.
    // The relay's own labels, verbatim, measured 2026-08-23 by
    // scripts/sport-vocabulary-check.mjs against the games tables.
    | "UEFA Champions League" -> Sport.UEFAChampionsLeague
    | "UEFA Champions League Qualifying" -> Sport.UEFAChampionsLeagueQualifying
    | "UEFA Europa League" -> Sport.UEFAEuropaLeague
    | "UEFA Europa League Qualifying" -> Sport.UEFAEuropaLeagueQualifying
    | "UEFA Europa Conference League" -> Sport.UEFAEuropaConferenceLeague
    | "UEFA Europa Conference League Qualifying" -> Sport.UEFAEuropaConferenceLeagueQualifying
    | "FIFA World Cup" -> Sport.FIFAWorldCup
    | "EFL Trophy" -> Sport.EFLTrophy
    | "FA Cup" -> Sport.FACup
    // The relay's own labels, verbatim (field-relay-nba `SOCCER_LEAGUE_LABELS`), as the sentinel's reading
    // of 2026-12-01 lists them. No case fold and no alias, like every other soccer entry.
    | "EFL Championship" -> Sport.EFLChampionship
    | "EFL League One" -> Sport.EFLLeagueOne
    | "EFL League Two" -> Sport.EFLLeagueTwo
    | "NBA" -> Sport.NBA
    | "NHL" -> Sport.NHL
    // Two labels, one competition. The relay's games table carries BOTH "WNBA"
    // and "wnba" -- measured, not assumed: the lowercase rows are real WNBA
    // games (Connecticut Sun v New York Liberty, 2026-08-15). Second place a
    // case fold is warranted, and like "epl" it is spelled out rather than
    // applied blanket, so it cannot silently merge two different labels. The
    // 2026-08-23 relay migration deliberately left both forms alive because the
    // games table carries both.
    | "wnba" -> Sport.WNBA
    | "PGA Tour" -> Sport.PGATour
    | "IPL" -> Sport.IPL
    | "UFL" -> Sport.UFL
    | "golf" -> Sport.Golf
    | other -> Sport.Unrecognised other

/// The two ways a fixture can be presented.
///
/// A renderer must choose between them, and the compiler makes it choose:
/// there is no branch of `presentByMatchup` that yields a pair for a
/// non-contest.
type Presentation<'a> =
    /// Two sides, already in the order the sport names them.
    | Contest of first: 'a * second: 'a
    /// Not two sides. Carries what the side-columns actually hold, so the
    /// caller reads them as the event they are.
    | Event of EventShape

/// Decides how a home/away pair is presented, in its sport's own convention.
///
/// Rule 50 lists "score format" in the same registry entry as home/away order,
/// and this is why: the two are one decision. Fixing the matchup text alone
/// produced `Sydney v Collingwood  75–81` where 75 was Collingwood's — names in
/// one order, numbers in the other. Internally consistent before the fix and
/// transposed after it, which is worse than either. Both read from here.
///
/// WHY THIS RETURNS A DECISION AND NOT A PAIR
///
/// It was `orderByMatchup : Sport -> 'a -> 'a -> 'a * 'a` until 2026-08-25,
/// when golf gained a `NotAContest` case. Adding `| NotAContest _ -> home, away`
/// compiles, renders nothing visibly wrong on any slate today, and is the
/// silent-wrong this repository keeps deleting: the caller asked which of two
/// things comes first, and for a non-contest there are not two things. Handing
/// back a pair answers a question nobody asked — the same shape as the failure
/// in the paragraph above, reached from a fourth direction.
///
/// Returning `Presentation` costs four call sites the obligation to say what an
/// event renders as. That obligation IS the fix.
let presentByMatchup (sport: Sport) (home: 'a) (away: 'a) : Presentation<'a> =
    match (sportMeta sport).Matchup with
    | AwayAtHome -> Contest(away, home)
    | HomeVersusAway
    | UnknownConvention -> Contest(home, away)
    | NotAContest shape -> Event shape

/// Renders a fixture in its sport's own convention.
/// The matchup, decomposed — the same decision `matchupText` makes, before it
/// becomes a string.
///
/// TWO RENDERINGS, ONE DECISION. Tinting the team names needs the two sides as
/// separate nodes, and a second function computing the order independently would
/// be free to drift from this one. `matchupText` is now built on top of this, so
/// the string and the spans cannot disagree about which side comes first.
///
/// `OneLine` is not a contest and must never be tinted: "BMW Championship · R4"
/// has no two clubs in it, and colouring either half would invent a rivalry.
type MatchupParts =
    | TwoSides of first: string * separator: string * second: string
    // NOT `OneLine` — Desk.fs already owns that name for a betting line
    // (`OneLine of line: float`), and the later definition would shadow this one
    // wherever both are in scope. The compiler caught it; the two meanings are
    // unrelated and only one of them can have the short name.
    | SingleLine of text: string

let matchupParts (sport: Sport) (home: string) (away: string) =
    match presentByMatchup sport home away with
    | Contest(first, second) ->
        match (sportMeta sport).Matchup with
        | AwayAtHome -> TwoSides(first, " @ ", second)
        | HomeVersusAway -> TwoSides(first, " v ", second)
        // Home first, neutral separator. Not a guess at the convention — a
        // refusal to make one.
        | UnknownConvention
        | NotAContest _ -> TwoSides(first, " vs ", second)
    | Event LeaderboardSnapshot ->
        // The event and the stage within it, in the column order the relay
        // wrote them. Never a separator that reads as a versus: "BMW
        // Championship v R4" is the sentence this case exists to stop the desk
        // from saying.
        SingleLine(sprintf "%s · %s" home away)

let matchupText (sport: Sport) (home: string) (away: string) =
    match matchupParts sport home away with
    | TwoSides(a, sep, b) -> a + sep + b
    | SingleLine t -> t

/// The score line for an event, from the two columns that actually carry one.
///
/// Beside `matchupText` because it is the same decision: a `LeaderboardSnapshot`
/// row's `home_score`/`away_score` are NOT a pair — golf's `away_score` is null
/// and `home_score` belongs to a single player — so the scoreline cannot be
/// built the way a contest's is.
///
/// `note` carries the leader NAMED ("Wyndham Clark -17"), which is strictly
/// more than the bare figure, so it wins. Two levels, inside Rule 76's cap.
///
/// NOT rendered as "E" when the figure is zero. That is the universal golf
/// notation and it is general knowledge, not something measured here; both
/// sampled golf rows carried `note`, so the branch is barely reachable. It
/// stays the plain integer until a row with `home_score = 0` and no `note` is
/// actually observed.
let eventScoreText (note: string option) (figure: int option) =
    match note, figure with
    | Some n, _ -> n
    | None, Some f -> string f
    | None, None -> "—"

/// The status line for an event.
///
/// A non-contest NEVER reaches `Final`: `gameStateAt` needs both scores and an
/// event carries one. So the contest state machine reports every golf row as
/// `Scheduled`, and a COMPLETED round rendered "Scheduled — no start time" on
/// the live desk — caught by `render-check` in verify run 135 on 2026-08-25,
/// after the non-contest case shipped without it.
///
/// `finalized_at` is the only thing here that can settle it. Golf rows carry no
/// `start_time` at all (measured on both sampled rows), so there is no clock to
/// compare against and the date comparison `gameStateAt` uses has nothing to
/// work with either.
///
/// `None` is NOT "scheduled". Absent completion is absent knowledge — the row
/// may be mid-round or may not have started, and this says so rather than
/// picking one.
let eventStatusText (finalizedAt: string option) =
    match finalizedAt with
    | Some _ -> "Final"
    | None -> "No completion recorded"

/// A drama score, sealed at decode time so the raw number cannot leave this
/// module.
///
/// FIELD's ADR-002 classifies "raw composite drama number displayed to user" as
/// a bright-line violation, severity CRITICAL, explicitly including values
/// computed client-side: the number itself IS the interest level the RUWT
/// patents claim. Production has had to walk this back at least four times
/// (renderAmbientPanel's "FIRE 87", updatePinWidget's threshold icon,
/// getOTWMomentum's drama delta, _otwGetLiveTier's T3/T4 selection).
///
/// The union case is private, so outside `Desk` this value can be passed around
/// but never read, formatted, compared, or thresholded. That is deliberately
/// stronger than the display gate alone requires, and it is the second ADR-002
/// axis rather than the first — see the note on `AmnestyZone` below.
type SealedDrama = private SealedDrama of float<drama>

/// The drama arc: the series of composite drama scores the peak is drawn from.
///
/// Sealed for the same reason as the peak, and it is easy to miss why. The peak
/// is obviously "the drama number"; the arc looks like a chart input. But it is
/// a list of composite drama scores, and rendering any element of it is the
/// same bright-line violation as rendering the peak — `[15,15,36,53]` on a live
/// card is four raw interest levels, not one.
///
/// The first version of this gate sealed the peak alone and left the arc as
/// `int list`, which left the hole open while the proof doc claimed it was
/// closed.
type SealedArc = private SealedArc of int list

/// What `drama_peak` actually says.
///
/// The relay writes 0 for a game it cannot score, and the 0 is a mark, not a
/// measurement. `field-relay-nba/scripts/drama-backfill.mjs` stores
/// `drama_peak = 0, drama_arc = null` for every sport `classifySport` calls
/// `other` (NBA, NHL, NFL, CFB, golf and others) and for an event ESPN does not
/// have. A scored game always carries its arc.
///
/// Measured in ARCHIVE_DB 2026-11-15, every row with a peak: 2,101 with peak 0
/// and arc the string "null", 2,827 with a positive peak and a list of points,
/// and no other combination. The laboratory read the 0 as a peak and the stats
/// panel printed "DRAMA 0" under every NBA, NHL, NFL and CFB final, including
/// the overtime ones, a value nothing ever measured.
type DramaReading =
    | Scored of SealedDrama
    /// Peak 0 with no arc: the relay's own "cannot be scored" mark.
    | NotScored

/// Number of samples in the arc. Deliberately NOT gated: a count of
/// observations is a factual property of the data, not an interest level, so it
/// carries none of the ADR-002 weight the values themselves do.
let arcLength (SealedArc points) = List.length points

type Game =
    { Id: string
      Sport: Sport
      League: string
      /// Lifted at the decode boundary, so no bare date string reaches the
      /// renderer. `None` means the relay sent a date this laboratory cannot
      /// read as a day — a real state, not a default.
      ///
      /// This is what makes the zone a type rather than a convention. With
      /// `Date: string`, `g.Date < fieldDayIso (fieldToday ())` still compiled
      /// — the exact defect the FieldDay work set out to remove, written in one
      /// line, past a type that only guarded the unwrap. Verified by writing it
      /// and watching it build.
      Day: FieldDay option
      Home: string
      Away: string
      HomeScore: int option
      AwayScore: int option
      Venue: string option
      Streams: string option
      /// Editorial note on the game. Free text; ADR-002 CLEAN per the archive
      /// spec's own status ("factual game results, scores, teams, dates,
      /// editorial notes"). Never observed populated.
      Note: string option
      /// The local/regional variant of the same. Never observed populated.
      LocalNote: string option
      /// Broadcast crew — commentators. Production renders it two ways, a full
      /// `.crew-line` in the card body and a compact `.crew-chip` beside the
      /// broadcast pills, both conditional on the field being truthy. Its own
      /// execution log notes crew is populated on postseason objects (NBA
      /// Finals, Stanley Cup Final). Never observed populated here.
      Crew: string option
      /// The fourth double-encoded field. See `nestedJson`.
      Tags: Nested<string list>
      StartTime: DateTimeOffset option
      RawStartTime: string option
      DramaPeak: DramaReading option
      DramaArc: Nested<SealedArc>
      OpeningOdds: Nested<Odds>
      ClosingOdds: Nested<Odds>
      Overtime: OvertimeStatus
      EspnEventId: string option
      /// The BSD event id the relay joined this row to, which is the id
      /// `/bsd/events/{id}/lineups` takes. `None` means NOT JOINED: the relay
      /// served `null`, served no such field (an older cached payload, or a
      /// capture made before the relay carried it), or the row is not one of the
      /// six soccer labels it joins. It is never an empty string and never a
      /// guess. Relay contract: CONTRACTS.md, "`bsd_event_id` on `/context/date`
      /// game rows". Read by the soccer card's lineup disclosure
      /// (docs/CC-CMD-2026-10-27-lineups-on-game-cards.md).
      BsdEventId: string option
      FinalizedAt: string option }

/// A row from the relay's `briefs` table.
///
/// Field names are taken from the relay's own SQL in
/// `docs/CC-CMD-context-graph.md` (`findBriefs`, and the `/context/date`
/// handler's `SELECT * FROM briefs`), not guessed. Everything optional: the
/// date-level query is `SELECT *`, so the full column set is not enumerable
/// from the source, and a column this laboratory has never seen is decoded as
/// absent rather than assumed away.
type Brief =
    { Id: string option
      BriefType: string option
      Text: string option
      /// FIELD's JQ score for the PROSE, not for the game. Distinct from the
      /// drama score in every way that matters to ADR-002: it rates writing
      /// quality, not how interesting a game is, so it carries none of the
      /// RUWT weight `SealedDrama` does and is not gated.
      QualityScore: float option
      Source: string option
      Model: string option
      WordCount: int option
      GameId: string option
      Date: string option
      /// The relay's `briefs.updated_at`: "YYYY-MM-DD HH:MM:SS", UTC, no zone marker. A trigger moves it
      /// only when the prose changes, so it is when the text was last written (`BriefAge`).
      UpdatedAt: string option }

/// Which game a brief belongs to, for the two key spaces the briefs table
/// actually uses to address a game row on this desk.
///
/// `brief.game_id` is not one identifier — `scripts/game-id-scheme.mjs` measured
/// seven schemes in that one column. Only two of them resolve to a game row:
/// the game's own id (provider-composite briefs, `MLS_MLS-COM-…`) and its ESPN
/// event id (bare-numeric `761703` and `espn:`-prefixed briefs). The rest are
/// ordinals (`g32`) or external provider ids (`afl_38670`) that address nothing
/// here, and returning no match for them is the honest "no brief on this card"
/// state rather than a wrong pairing — the one failure mode the scoreline work
/// exists to rule out.
///
/// The full census lives in that script; this covers exactly the resolving two,
/// and a comment there and here is the only link the F#/JS boundary allows.
let briefKeyMatches (game: Game) (brief: Brief) : bool =
    match brief.GameId with
    | None -> false
    | Some raw ->
        let stripped = if raw.StartsWith "espn:" then raw.Substring 5 else raw
        raw = game.Id
        || (match game.EspnEventId with
            | Some espn -> espn = stripped
            | None -> false)

/// `game.Id -> the brief that joins to it`, at most one per game.
///
/// A brief with no text is not a brief to reveal: `Text = None` or whitespace
/// yields no entry, so a card becomes flippable only when there is prose behind
/// it. That keeps the flip affordance honest — it never promises a back face
/// that turns out empty.
let briefsByGame (games: Game list) (briefs: Brief list) : Map<string, Brief> =
    let hasText (b: Brief) =
        match b.Text with
        | Some t when t.Trim() <> "" -> true
        | _ -> false
    let usable = briefs |> List.filter hasText
    // ON A FINISHED GAME, PREFER THE BRIEF WRITTEN AFTER IT FINISHED.
    //
    // `List.tryFind` alone takes the first brief in payload order, which on the
    // untruncated 2026-08-23..29 capture is the after-brief 188 times out of the
    // 199 final games that carry both phases. The other 11 show a `game_live` or
    // `game_brief` first and hide a recap that is sitting right behind it.
    //
    // This is a rule, not an ordering key, and the numbers are why: sorting by
    // `updated_at` picks the after-brief 0 times of 199, because a `game_live`
    // row is rewritten on every cron tick while play continues and its
    // last-written time overtakes the recap's. `created_at` manages 190. Every
    // one of the 199 carries exactly ONE after-brief, so preferring it is total
    // and never has a tie to break.
    //
    // Unfinished game, or no phased brief among the matches: unchanged. An
    // unphased type is neither preferred nor demoted.
    let pick (g: Game) =
        let matches = usable |> List.filter (briefKeyMatches g)
        let finished = g.FinalizedAt |> Option.isSome
        let afterPlay =
            if finished then
                matches
                |> List.tryFind (fun b ->
                    match b.BriefType with
                    | Some t -> Journalism.briefPhase (Journalism.briefTypeOfString (t.Trim())) = Journalism.AfterPlay
                    | None -> false)
            else None
        match afterPlay with
        | Some b -> Some b
        | None -> List.tryHead matches
    games
    |> List.choose (fun g -> pick g |> Option.map (fun b -> g.Id, b))
    |> Map.ofList

// ── One match under two ids ──────────────────────────────────────────────────────────────────────────────────────────────
//
// docs/CC-CMD-2026-11-11-soccer-live-scores.md, Open question 3. Owner ruling 2026-11-22: "Option b".
//
// The archive holds some matches twice. One row has an ESPN event id and a start time (`MLS_2026-11-21_e401933733`); the other is in the
// provider's own id scheme (`MLS_MLS-COM-000002_R16-07_roundonebestof3series_2026-11-21`) and has neither, no score and no finalisation. The
// capture of 2026-11-21 (data/context-2026-11-21.json) holds three such pairs, the same venue on both rows of each. The second card reads
// `Scheduled — no start time` beside the first and can never get a live reading, because the poll joins by ESPN event id.
//
// The relay owns this (field-relay-nba docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, and the closed CC-CMD-2026-09-01-mls-dual-writer-duplicate
// that merged 53 pairs on 2026-09-03). This hides the stub on the page and fixes nothing in the archive; when the archive is merged there is no
// stub left to hide and this does nothing.

/// A team name as the matching reads it: accents and punctuation gone, one space between words, lower case. A copy of `norm` in
/// scripts/probe-espn-id-collisions.mjs, which this cannot import; scripts/check-same-fixture.mjs holds the two to each other on every team name of every committed capture.
let private normalised (name: string) : string =
    let plain = System.Text.RegularExpressions.Regex.Replace(name.Normalize(System.Text.NormalizationForm.FormD), "[\u0300-\u036f]", "")
    let spaced = System.Text.RegularExpressions.Regex.Replace(plain, "[^A-Za-z0-9 ]", " ")
    System.Text.RegularExpressions.Regex.Replace(spaced, "\\s+", " ").Trim().ToLowerInvariant()

/// The words of a team name that identify a club: only words of three letters or more (`FC`, `SC` and `CF` identify nothing). A copy of `tokens` in the probe.
let teamWords (name: string) : Set<string> =
    (normalised name).Split(' ')
    |> Array.filter (fun w -> w.Length > 2)
    |> Set.ofArray

/// Is `short` one word of three letters or more that is the initials of EVERY word of `long`, short words included? `NYCFC` is New York City Football Club and `LAFC` is
/// Los Angeles Football Club; neither shares a word with its long name, so the subset test cannot see them (four real pairs in the committed captures).
let private isInitialsOf (short: string) (long: string) : bool =
    let words (n: string) = (normalised n).Split(' ') |> Array.filter (fun w -> w <> "")
    let s, l = words short, words long
    s.Length = 1 && s.[0].Length >= 3 && l.Length >= 2 && (l |> Array.map (fun w -> string w.[0]) |> String.concat "") = s.[0]

/// Is this the same club under name drift? Subset in EITHER direction, because one writer says `Dallas` and another `FC Dallas` and which is the short one is not
/// knowable; or one name is the initials of the other. Two names with no word of three letters match nothing. Held to `sameClub` in the probe
/// (the probe's `sameTeam` is the subset half alone, and other probes use it as it is).
let sameTeam (a: string) (b: string) : bool =
    let wa, wb = teamWords a, teamWords b
    let subset =
        if Set.isEmpty wa || Set.isEmpty wb then false
        else
            let small, big = if Set.count wa <= Set.count wb then wa, wb else wb, wa
            Set.isSubset small big
    subset || isInitialsOf a b || isInitialsOf b a

/// The same two clubs, in either orientation (writers disagree about which side is home).
let sameFixture (x: Game) (y: Game) : bool =
    (sameTeam x.Home y.Home && sameTeam x.Away y.Away) || (sameTeam x.Home y.Away && sameTeam x.Away y.Home)

/// `(drawn, notDrawn)`: the day's rows, with the ones that are the same match as a better-recorded row taken out.
///
/// A STUB is a row that has no ESPN event id (the provider-composite and dash-scheme rows of MLS) or no start time at all (the lowercase `nhl_` and `nba_` rows, which
/// carry an NHL or ESPN id in `espn_event_id` and are the same finished match written a second time: owner ruling 2026-11-22, "go with Claude's best recommendations",
/// CC-CMD Open question 4). A stub is not drawn only when ALL of these hold, each of them a way a row could be a different match or carry something its twin lacks:
///   - it is a contest between two clubs (a golf event is not a pair of clubs);
///   - there is a row with an ESPN id, in the same sport on the same day, with the same two clubs, that no earlier row has already used:
///     ONE twin per stub, so a doubleheader's two rows are two matches and a second stub stays. A stub that HAS an id needs a twin that also has a start time, so
///     two real games of a doubleheader, both with a start time, are never one another's stub;
///   - it has no score the twin lacks (a final here must not be replaced by a card that is not yet scored);
///   - it has no odds the twin lacks (two real stubs of the committed captures, both Red Bull New York, hold an opening line their twin does not, and the card that
///     is left would read "no odds" where the stub's read a price);
///   - no brief joins to it that its twin lacks (`briefsByGame` is the one authority on that): a brief on a stub whose twin has none would go with the card, and a stub whose twin has a
///     brief too loses none (both lowercase NHL rows of the 2026-11-21 capture carry a recap keyed by their NHL id, and each ESPN twin carries its own recap).
/// Where one of the last three keeps a stub the page draws both cards, as it did before this rule: nothing is lost and the duplicate is not hidden.
/// A row with no day matches nothing: two unreadable dates are not the same date.
/// Not covered, and stated: the matching is token subsets and initials, so two DIFFERENT clubs that nest (`D.C. United` and `Atlanta United FC` on `united`) match, and
/// it takes two rows of one sport on one day with BOTH clubs nesting, one of them a stub, to hide anything wrongly. Measured on the six committed captures: the rows
/// with an id and no start time are 12 (AFL 2, golf 2, MLB 6, NHL 2); only the 2 NHL rows have a twin with a start time, and they are the duplicates.
let withoutShadowedRows (briefs: Brief list) (games: Game list) : Game list * Game list =
    let isContest (g: Game) =
        match (sportMeta g.Sport).Matchup with
        | NotAContest _ -> false
        | _ -> true
    let scored (g: Game) = g.HomeScore.IsSome || g.AwayScore.IsSome
    let hasOdds (g: Game) =
        match g.OpeningOdds, g.ClosingOdds with
        | Decoded _, _ | _, Decoded _ -> true
        | _ -> false
    let hasStart (g: Game) = g.RawStartTime.IsSome
    let isStub (g: Game) = g.EspnEventId.IsNone || not (hasStart g)
    let withId = games |> List.filter (fun t -> t.EspnEventId.IsSome)
    let step (used: string list, drawn: Game list, notDrawn: Game list) (g: Game) =
        let twin =
            if not (isStub g) || not (isContest g) || g.Day.IsNone then None
            else
                withId
                |> List.tryFind (fun t ->
                    (g.EspnEventId.IsNone || hasStart t)
                    && not (List.contains t.Id used)
                    && t.Sport = g.Sport
                    && t.Day = g.Day
                    && sameFixture g t
                    && (scored t || not (scored g))
                    && (hasOdds t || not (hasOdds g)))
        match twin with
        | Some t when Map.isEmpty (briefsByGame [ g ] briefs) || not (Map.isEmpty (briefsByGame [ t ] briefs)) -> (t.Id :: used, drawn, g :: notDrawn)
        | _ -> (used, g :: drawn, notDrawn)
    let _, drawn, notDrawn = List.fold step ([], [], []) games
    List.rev drawn, List.rev notDrawn

/// A section of the Context Graph response.
///
/// Three states, and the middle one is the finding. The relay assembles
/// `/context/date` with `Promise.allSettled` and collapses a rejected query to
/// an empty array:
///
///   briefs: briefs.status === 'fulfilled' ? briefs.value.results : []
///
/// So `[]` means EITHER "no rows for this date" OR "the D1 query failed and the
/// relay swallowed it". Those are not the same thing — one is a fact about the
/// slate, the other is an outage — and the wire format cannot tell them apart.
/// The client is structurally unable to distinguish them, and any code that
/// treats `[]` as "no briefs today" is guessing.
///
/// Naming it `EmptyOrFailed` is the honest model. It is deliberately awkward to
/// read, because the ambiguity is real and hiding it behind the word `Empty`
/// would be inventing certainty the payload does not carry.
type Section<'T> =
    /// The key is absent from the payload entirely.
    | Absent
    /// Present and empty. Indistinguishable from a failed upstream query.
    | EmptyOrFailed
    | Present of 'T list

type DeskPayload =
    { Ok: bool
      Date: string
      Regular: Game list
      Postseason: Game list
      /// How many rows arrived that this desk could not name both sides of.
      ///
      /// Not an error count and not a silence. A row with `away: null` is a
      /// real thing the relay serves — PGA Tour rows carry NULL for both sides,
      /// because a golf event has no two teams — and it is not a game this
      /// scoreboard can draw. The number exists so that "18 cards from 19 rows"
      /// is a statement the page can make, rather than something a reader would
      /// have to notice.
      Unnamed: int
      Briefs: Section<Brief>
      /// `series` and `standings` are decoded as raw key sets rather than
      /// typed rows. The relay selects them with `SELECT * FROM
      /// postseason_series` and a brief-table projection, and neither has ever
      /// arrived non-empty here, so there is no observed shape to model. Their
      /// keys are recorded so the day they arrive, they can be modelled from
      /// evidence rather than from the SQL alone.
      Series: Section<string list>
      Standings: Section<string list> }

// ---------------------------------------------------------------------------
// The hazards
// ---------------------------------------------------------------------------

/// Decodes a field whose value is a JSON *string* that itself contains JSON.
///
/// This is the case TypeScript structurally cannot help with: `drama_arc:
/// string` is a completely accurate type annotation that tells you nothing
/// about whether the thing inside parses, or what shape it has when it does.
/// Absence has THREE real representations in this payload, not two. Found by
/// the drift sentinel on its first live run against 36 games:
///
///   1. JSON null                  -> the field is absent
///   2. "[15,15,36,53]"            -> a real value
///   3. "null"  (a *string*        -> also absent, and the one that was missed
///      containing the literal
///      null)
///
/// Variant 3 produced `Error at: $ Expecting a list but instead got: null` on a
/// real EFL Cup game. It means "no arc", exactly like variant 1, so reporting it
/// as corruption is a false positive that would have kept the sentinel red
/// forever over a benign, stable shape.
///
/// The nullness test goes through the JSON decoder rather than comparing the
/// raw string to "null", so whitespace and quoting are handled properly. The
/// narrowness matters: anything that is not genuinely null still surfaces as
/// Malformed, which is what keeps the sentinel's teeth.
///
/// The direct branch is deliberate and last. Every observed instance of these
/// four fields is either null or a string, but the shape is a serialisation
/// choice rather than a contract, and a relay that started sending real JSON
/// would otherwise fail the whole game decode over a field nothing renders.
/// Ordered after the string branch so it can never shadow it: a string is still
/// unwrapped and still surfaces as Malformed when its contents are broken.
let nestedJson (inner: Decoder<'T>) : Decoder<Nested<'T>> =
    Decode.oneOf [
        Decode.nil NotPresent
        Decode.string
        |> Decode.map (fun raw ->
            match Decode.fromString (Decode.nil ()) raw with
            | Ok () -> NotPresent
            | Error _ ->
                match Decode.fromString inner raw with
                | Ok value -> Decoded value
                | Error err -> Malformed err)
        inner |> Decode.map Decoded
    ]

/// `start_time` is ISO-8601 with **no seconds component** — "2026-08-09T16:15Z",
/// not "2026-08-09T16:15:00Z". Already recorded in the FIELD codex as a real
/// client-side parsing risk, so it is parsed explicitly and the raw string is
/// retained alongside the parsed value rather than discarded.
let parseStartTime (raw: string) : DateTimeOffset option =
    match DateTimeOffset.TryParse(raw, Globalization.CultureInfo.InvariantCulture,
                                  Globalization.DateTimeStyles.AssumeUniversal
                                  ||| Globalization.DateTimeStyles.AdjustToUniversal) with
    | true, value -> Some value
    | _ -> None

let overtimeDecoder : Decoder<OvertimeStatus> =
    Decode.oneOf [
        Decode.nil OvertimeUnknown
        Decode.int
        |> Decode.map (function
            | 0 -> RegulationOnly
            | 1 -> WentToOvertime
            | _ -> OvertimeUnknown)
    ]

let oddsDecoder : Decoder<Odds> =
    Decode.object (fun get ->
        let rawCaptured = get.Optional.Field "captured_at" Decode.string
        { Source = get.Optional.Field "source" Decode.string |> Option.defaultValue "unknown"
          MoneylineHome = get.Optional.At [ "moneyline"; "home" ] Decode.int
          MoneylineAway = get.Optional.At [ "moneyline"; "away" ] Decode.int
          MoneylineDraw = get.Optional.At [ "moneyline"; "draw" ] Decode.int
          // Full ISO-8601 with milliseconds here, unlike `start_time`, which
          // arrives with no seconds component at all. Two timestamp formats in
          // one payload; both are parsed explicitly and both keep their raw
          // string, because assuming a shared format is how the start_time bug
          // is waiting to happen again.
          CapturedAt = rawCaptured |> Option.bind parseStartTime
          RawCapturedAt = rawCaptured
          SpreadHome = get.Optional.At [ "spread"; "home" ] Decode.float
          SpreadAway = get.Optional.At [ "spread"; "away" ] Decode.float
          SpreadHomePrice = get.Optional.At [ "spread"; "homePrice" ] Decode.float
          SpreadAwayPrice = get.Optional.At [ "spread"; "awayPrice" ] Decode.float
          TotalOver = get.Optional.At [ "total"; "over" ] Decode.float
          TotalUnder = get.Optional.At [ "total"; "under" ] Decode.float
          // `Decode.succeed true` ignores the value and reports only that the
          // field decoded, so this is key PRESENCE and nothing else.
          SpreadKeyPresent = (get.Optional.Field "spread" (Decode.succeed true)) |> Option.isSome
          TotalKeyPresent = (get.Optional.Field "total" (Decode.succeed true)) |> Option.isSome })

let gameDecoder : Decoder<Game> =
    Decode.object (fun get ->
        let rawStart = get.Optional.Field "start_time" Decode.string
        let dramaArc =
            get.Optional.Field "drama_arc" (nestedJson (Decode.list Decode.int |> Decode.map SealedArc))
            |> Option.defaultValue NotPresent
        { Id = get.Required.Field "id" Decode.string
          Sport = get.Required.Field "sport" Decode.string |> sportOfString
          League = get.Optional.Field "league" Decode.string |> Option.defaultValue ""
          Day = get.Optional.Field "date" Decode.string |> Option.bind fieldDayOfIso
          Home = get.Required.Field "home" Decode.string
          Away = get.Required.Field "away" Decode.string
          // Null pre-game, and null is NOT zero. A 0-0 game that has started and
          // a game that has not started are different things on a scoreboard.
          HomeScore = get.Optional.Field "home_score" Decode.int
          AwayScore = get.Optional.Field "away_score" Decode.int
          Venue = get.Optional.Field "venue" Decode.string
          Streams = get.Optional.Field "streams" Decode.string
          Note = get.Optional.Field "note" Decode.string
          LocalNote = get.Optional.Field "local_note" Decode.string
          Crew = get.Optional.Field "crew" Decode.string
          Tags = get.Optional.Field "tags" (nestedJson (Decode.list Decode.string))
                 |> Option.defaultValue NotPresent
          StartTime = rawStart |> Option.bind parseStartTime
          RawStartTime = rawStart
          // Sealed at the boundary, not at the render site. The raw float exists
          // for exactly one expression and is never stored unwrapped, so there
          // is no point downstream where an unsealed drama number is in scope.
          //
          // The 0 is told apart from a peak here, with the arc that shows which
          // it is, and nowhere else (see `DramaReading`).
          DramaPeak =
            get.Optional.Field "drama_peak" Decode.float
            |> Option.map (fun v ->
                match v, dramaArc with
                | 0.0, NotPresent -> NotScored
                | _ -> Scored(SealedDrama(v * 1.0<drama>)))
          DramaArc = dramaArc
          OpeningOdds = get.Optional.Field "opening_odds" (nestedJson oddsDecoder)
                        |> Option.defaultValue NotPresent
          ClosingOdds = get.Optional.Field "closing_odds" (nestedJson oddsDecoder)
                        |> Option.defaultValue NotPresent
          Overtime = get.Optional.Field "went_to_ot" overtimeDecoder
                     |> Option.defaultValue OvertimeUnknown
          EspnEventId = get.Optional.Field "espn_event_id" Decode.string
          // OPTIONAL, beside EspnEventId. `Optional.Field` reads a missing key
          // and a JSON null as None, so "not joined" is one state however the
          // relay said it, and a null is never turned into an empty id.
          BsdEventId = get.Optional.Field "bsd_event_id" Decode.string
          FinalizedAt = get.Optional.Field "finalized_at" Decode.string })

let briefDecoder : Decoder<Brief> =
    Decode.object (fun get ->
        { Id = get.Optional.Field "id" Decode.string
          BriefType = get.Optional.Field "brief_type" Decode.string
          Text = get.Optional.Field "brief_text" Decode.string
          QualityScore = get.Optional.Field "quality_score" Decode.float
          Source = get.Optional.Field "source" Decode.string
          Model = get.Optional.Field "model" Decode.string
          WordCount = get.Optional.Field "word_count" Decode.int
          GameId = get.Optional.Field "game_id" Decode.string
          Date = get.Optional.Field "date" Decode.string
          UpdatedAt = get.Optional.Field "updated_at" Decode.string })

/// Lifts a list decoder into a `Section`, preserving the empty/absent
/// distinction the relay's own shape destroys on the other axis.
let section (inner: Decoder<'T>) : Decoder<Section<'T>> =
    Decode.list inner
    |> Decode.map (fun rows -> if List.isEmpty rows then EmptyOrFailed else Present rows)

/// Records what arrived without claiming to understand it. Elements that are
/// not objects contribute no keys rather than failing the decode — the goal is
/// to find out what arrives, and a decoder that rejects the unknown would
/// defeat the purpose.
let keySetDecoder : Decoder<Section<string list>> =
    Decode.list (Decode.oneOf [ Decode.keys |> Decode.map List.ofSeq; Decode.succeed [] ])
    |> Decode.map (fun rows -> if List.isEmpty rows then EmptyOrFailed else Present rows)

/// Every row that names both sides, plus a COUNT of the rows that do not.
///
/// WHY THIS IS NOT `Decode.list gameDecoder`
///
/// It was, until 2026-08-13, when `live-check` went red on the deployed page:
///
///     Error at: `$.games.regular.[18].away`
///     Expecting a string but instead got: null
///     FAIL  card count matches decoded game count → decoded NaN, rendered 0
///
/// `Decode.list` is all-or-nothing. One PGA Tour row — which carries NULL for
/// both sides, correctly, because a golf event has no two teams — took the
/// whole slate down. Nineteen games rendered as a blank page, and the five
/// checks that followed failed against a page with nothing on it.
///
/// There are two wrong fixes and this is neither.
///
///   CRASH-ON-ONE is what was there. A payload is a set of independent rows;
///   one row this desk cannot draw is not a reason to draw none of them.
///
///   INVENT A NAME is what `Pick.fs` does — `Optional |> defaultValue "—"`.
///   That renders a card for a matchup that does not exist, with a dash where
///   a team should be, and nothing anywhere records that it was made up. It is
///   the fabrication this repo exists to refuse, and it is worse than the crash
///   because it looks like it worked.
///
/// So: decode what can be decoded, and count what cannot. `Decode.succeed None`
/// is the branch that accepts a row without understanding it — deliberately
/// total, because the purpose is to keep going, not to enumerate every way a
/// row can be un-drawable. The count is what stops that being a silent skip:
/// `Unnamed` travels with the payload and is rendered whenever it is non-zero,
/// so a dropped row is a number on the page rather than an absence a reader has
/// to detect.
let private gamesIn (path: string list) (get: Decode.IGetters) : Game list * int =
    get.Optional.At path (Decode.list (Decode.oneOf [ gameDecoder |> Decode.map Some
                                                      Decode.succeed None ]))
    |> Option.defaultValue []
    |> fun rows -> List.choose id rows, rows |> List.filter Option.isNone |> List.length

let payloadDecoder : Decoder<DeskPayload> =
    Decode.object (fun get ->
        let regular, regularUnnamed = gamesIn [ "games"; "regular" ] get
        let postseason, postseasonUnnamed = gamesIn [ "games"; "postseason" ] get
        { Ok = get.Optional.Field "ok" Decode.bool |> Option.defaultValue false
          Date = get.Optional.Field "date" Decode.string |> Option.defaultValue ""
          Regular = regular
          Postseason = postseason
          Unnamed = regularUnnamed + postseasonUnnamed
          Briefs = get.Optional.Field "briefs" (section briefDecoder) |> Option.defaultValue Absent
          Series = get.Optional.Field "series" keySetDecoder |> Option.defaultValue Absent
          Standings = get.Optional.Field "standings" keySetDecoder |> Option.defaultValue Absent })

let decodePayload (json: string) : Result<DeskPayload, string> =
    Decode.fromString payloadDecoder json

// ---------------------------------------------------------------------------
// Derived display state
// ---------------------------------------------------------------------------

/// A game is one of these. Making it a real union means the renderer cannot
/// forget a case — the compiler enforces exhaustiveness.
type GameState =
    | Scheduled
    | InProgress of home: int * away: int
    | Final of home: int * away: int * overtime: bool

/// Has the game kicked off, as of a named instant?
///
/// `start_time` is the only status signal this payload carries. Absent, this
/// returns false rather than guessing — an unknown start time is not evidence
/// that a game has not begun.
let notYetStartedAt (now: DateTimeOffset) (g: Game) =
    match g.StartTime with
    | Some start -> now < start
    | None -> false

/// Has the start time passed, as of a named instant? The other half of `notYetStartedAt`, and not its negation: an absent
/// start time is false here too, because it is no more evidence that a game has begun than that it has not.
/// docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 4: a row whose start time has passed and that carries no score must
/// say so, instead of reading `Scheduled` while a match is in play.
let startTimePassedAt (now: DateTimeOffset) (g: Game) =
    match g.StartTime with
    | Some start -> now >= start
    | None -> false

/// The state of a game AT A NAMED INSTANT.
///
/// This is the real function; `gameState` below just supplies "now".
///
/// The split is not tidiness. `gameState` read the wall clock in two places —
/// `fieldToday ()` for the date comparison and `DateTimeOffset.UtcNow` for
/// kickoff — which meant every assertion about it was an assertion about when
/// the test happened to run. This repo has already paid for exactly that:
/// zone-check reported 16/16 while a deliberately broken UTC-4 implementation
/// also passed 11/11, because its one F# assertion was time-dependent. The fix
/// there was to make `fieldDayAt(instant)` pure. Same fix, same reason.
///
/// A caller that wants "now" says so. A test that wants a Tuesday in February
/// says that instead, and gets the same answer on every run.
let gameStateAt (now: DateTimeOffset) (g: Game) : GameState =
    match g.HomeScore, g.AwayScore with
    | Some h, Some a ->
        // `finalized_at` is NOT a reliable "this game is over" signal, and
        // trusting it alone was a real bug visible on the deployed page: AFL
        // games from 15 May rendered as "In progress" in August.
        //
        // Measured cause, not guessed. The relay has two ingest paths and only
        // one sets the field:
        //   live ingest  — MLB 2026-08-09, created_at same day, finalized_at SET
        //   backfill     — AFL 2026-05-15/16, created_at 2026-07-03, ALWAYS null
        // Confirmed across every AFL row on both dates probed.
        //
        // So the date does the work the missing field cannot: a game whose date
        // has already passed is over, whatever the relay recorded. The
        // finalized_at check is kept because it is the stronger signal when
        // present — it settles a game that finished earlier *today*, which the
        // date comparison deliberately will not.
        // Both sides in the canonical zone. Before the type, this compared a
        // relay date against a UTC "today" — so between 00:00 and 04:00 UTC,
        // which is 20:00-midnight ET, tonight's live games compared as past
        // and rendered Final. The same bug family as the AFL "In progress in
        // August" one, with the sign reversed, and squarely in US prime time.
        let datePassed =
            match g.Day with
            | Some day -> fieldDayIsBefore day (fieldDayAt now)
            | None -> false
        if g.FinalizedAt.IsSome || datePassed then
            Final(h, a, g.Overtime = WentToOvertime)
        elif notYetStartedAt now g then
            // Scores present, but the game has not kicked off — so they are
            // placeholders, not a live scoreline.
            //
            // Found in field-playground, which has the same shape written the
            // other way round: `if (g.home_score === null) return 'pre'`. Its
            // CFL route writes 0 for all 47 unplayed fixtures, so every
            // unstarted CFL game reports as live, and a `disabled` bound to
            // that status greys out both pick buttons on games that have not
            // started — with no explanation to the user.
            //
            // That probe's recommended fix is the one applied here: gate on
            // status, never on a score being present. This repo's version was
            // latent rather than live — no route in either committed capture
            // writes placeholder zeroes — which is exactly why it was worth
            // fixing before one does.
            Scheduled
        else
            InProgress(h, a)
    | _ -> Scheduled

/// The state of a game right now. The only impure entry point.
let gameState (g: Game) : GameState = gameStateAt DateTimeOffset.UtcNow g

/// `startTimePassedAt` at the wall clock. Impure on purpose and next to `gameState`, the other reader of it: the card's
/// status text asks it at the same moment it asks for the state.
let startTimePassed (g: Game) : bool = startTimePassedAt DateTimeOffset.UtcNow g

// ---------------------------------------------------------------------------
// Line shapes
// ---------------------------------------------------------------------------

/// The handicap, always stated relative to the home side.
///
/// A handicap is one number. The relay serves it as two, and they must be exact
/// opposites for the pair to describe a single line. `Unbalanced` is not
/// defensive padding: if it ever fires, the two numbers are not one handicap and
/// nothing downstream should be treating them as though they were.
///
/// Stating it relative to home rather than to "the favourite" is deliberate.
/// This repo has already shipped one bug from a number whose referent was
/// implicit — every fixture rendered away-first because `%s @ %s` carried no
/// convention with it. A signed handicap with an unstated side is the same
/// mistake waiting.
///
/// FOUR CASES, and the last two were added 2026-09-21 from a measured shape
/// census (`scripts/odds-shape-census.mjs`, `outbox/2026-09-21-spread-total-shapes.md`).
///
/// NEW CASES ARE APPENDED, NEVER INSERTED. `scripts/drift-check.mjs` reads the
/// tag as an ORDINAL — `const SPREAD = { Balanced: 0, Unbalanced: 1 }` — which
/// is a transcription of this declaration's order into another language. Adding
/// a case at the top would silently re-label every count it has ever recorded.
type Spread =
    | Balanced of homeHandicap: float
    | Unbalanced of home: float * away: float
    /// A zero handicap is not a handicap, it is the absence of one, and no
    /// favourite can be read from it. `favouriteAgreement` used to carry a
    /// `when h <> 0.0` guard to say so; a guard that exists because the type
    /// cannot is the type being wrong.
    | PickEm
    /// ONE SIDE ONLY. The relay serves `spread` as a pair; a payload carrying
    /// one half is not a handicap and must not read as "no spread at all".
    /// `spreadOf` returned `None` for both, which is the absence collapse this
    /// repo has `scripts/check-absence-collapse.mjs` for — "the field is
    /// missing" and "the field is half there" are different facts about the
    /// wire. Not observed in any committed capture; that is the argument for
    /// modelling it, not against.
    | OneSidedSpread of home: float option * away: float option
    /// THE KEY IS THERE AND CARRIES NO USABLE NUMBER. Distinct from `None`,
    /// which is the key being absent. One row on 2026-08-29 serves
    /// `spread: {"home":null,"away":null}`; before this case the two were the
    /// same `None`, and a census of "how many games have no handicap" could not
    /// tell a relay that served nothing from one that served an empty object.
    | EmptySpread

/// The total.
///
/// The relay serves `{over, under}`, which reads as two prices. In every
/// observed game both hold the SAME number — 8.5 and 8.5 — so the field carries
/// one line written twice, not an over price and an under price. `OneLine` is
/// what the data actually is; `TwoNumbers` is what the field name implies and
/// has never been seen.
type TotalLine =
    | OneLine of line: float
    | TwoNumbers of over: float * under: float
    /// The same distinction as `Spread.EmptySpread`, and the same game carries
    /// it: `total: {"over":null,"under":null}`.
    | EmptyTotal
    /// ONE SIDE ONLY, the exact mirror of `OneSidedSpread` and here for the
    /// same reason. `totalOf` reached `EmptyTotal` through a `| _ ->` catch-all,
    /// so a payload holding `over` and not `under` would have been reported as
    /// carrying NEITHER number — a collapse in the opposite direction from the
    /// one this case list was extended to fix. Not observed in any committed
    /// capture (0 of 106 odds payloads, 2026-09-21).
    | OneSidedTotal of over: float option * under: float option

/// Whether the handicap agrees with the moneyline about who is favoured.
///
/// A real cross-field invariant: the side giving points on the handicap should
/// be the side priced shorter on the moneyline. Both currently agree on every
/// observed game. If they ever disagree, one of the two fields is describing a
/// different market — visible here rather than as a card that merely looks odd.
type FavouriteAgreement =
    | Agrees
    | Disagrees of moneylineFavoursHome: bool * handicapFavoursHome: bool
    | NotComparable

/// Whether the handicap carries a price, which the handicap alone cannot say.
///
/// MEASURED, NOT ANTICIPATED. The shape census over four committed captures
/// found 30 spreads carrying `homePrice`/`awayPrice` and 6 carrying neither —
/// `{away,awayPrice,home,homePrice}` and `{away,home}` — and both shapes appear
/// IN THE SAME CAPTURE (2026-08-29 holds 16 of the first and 2 of the second).
/// The prices were decoded into `Odds` and appeared in no union case, so a
/// consumer could not tell the two apart.
///
/// CORRECTED 2026-09-21: only FIVE of those 6 are unpriced handicaps. The sixth
/// is `{"home":null,"away":null}` — the same key set with no handicap in it —
/// which `EmptySpread` now separates, and which this type must not be asked
/// about at all. `drift-check.mjs` counts pricing over PRICEABLE spreads and
/// says so beside the number; on 2026-08-29 that reads 16 priced, 1 unpriced,
/// of 17, with the 18th named as an empty key. Grouping by key set alone made
/// an empty object read as a genuine unpriced market, which is the same
/// two-facts-one-number collapse one field over.
///
/// `OnlyOnePriced` has never been observed. It is here for the same reason
/// `Unbalanced` is: the shapes that would render something quietly wrong are
/// the ones worth naming before they arrive.
type SpreadPricing =
    | BothPriced of home: float * away: float
    | NeitherPriced
    | OnlyOnePriced of home: float option * away: float option

let spreadOf (o: Odds) : Spread option =
    match o.SpreadHome, o.SpreadAway with
    | Some 0.0, Some 0.0 -> Some PickEm
    | Some h, Some a when h = -a -> Some(Balanced h)
    | Some h, Some a -> Some(Unbalanced(h, a))
    // EXACTLY ONE SIDE. Distinguished from "no spread" above, which is the
    // `None` below and means the payload carried neither number.
    | Some h, None -> Some(OneSidedSpread(Some h, None))
    | None, Some a -> Some(OneSidedSpread(None, Some a))
    // NEITHER NUMBER. Whether that is an empty object or no object at all is
    // the one fact the float options cannot carry, so it is read from the
    // presence flag rather than inferred from their absence.
    | None, None -> if o.SpreadKeyPresent then Some EmptySpread else None

let spreadPricingOf (o: Odds) : SpreadPricing =
    match o.SpreadHomePrice, o.SpreadAwayPrice with
    | Some h, Some a -> BothPriced(h, a)
    | None, None -> NeitherPriced
    | h, a -> OnlyOnePriced(h, a)

let totalOf (o: Odds) : TotalLine option =
    match o.TotalOver, o.TotalUnder with
    | Some over, Some under when over = under -> Some(OneLine over)
    | Some over, Some under -> Some(TwoNumbers(over, under))
    // EXACTLY ONE SIDE. No catch-all here: the three remaining shapes are
    // distinct facts and a `| _ ->` would have answered all three with the
    // last one.
    | Some over, None -> Some(OneSidedTotal(Some over, None))
    | None, Some under -> Some(OneSidedTotal(None, Some under))
    // NEITHER NUMBER — empty object, or no object at all. Same presence-flag
    // read as `spreadOf`, for the same reason.
    | None, None -> if o.TotalKeyPresent then Some EmptyTotal else None

let favouriteAgreement (o: Odds) : FavouriteAgreement =
    match o.MoneylineHome, o.MoneylineAway, spreadOf o with
    // NO `when h <> 0.0` GUARD. A zero handicap is `PickEm` now, which falls to
    // the catch-all below as NotComparable. The guard existed because the type
    // could not say it; the type says it.
    | Some mh, Some ma, Some (Balanced h) ->
        match impliedOfMoneyline mh, impliedOfMoneyline ma with
        | Some ih, Some ia ->
            // The separation must exceed the book's own margin before either
            // side counts as favoured.
            //
            // The first version asked only `mh <> ma`, and the live sentinel
            // caught it on its first run: MLB_2026-08-10_cardinals_phillies at
            // -113/-107 was flagged as a favourite mismatch. Those prices imply
            // 0.5305 and 0.5169 — a separation of 0.0136 against an overround
            // of 0.0474, three and a half times larger. There is no favourite
            // there, and which side carries the -1.5 runline is not determined
            // by a difference smaller than the vig.
            //
            // The threshold is the overround itself, taken from the same two
            // prices, so this is not a constant tuned until the check passed —
            // there is no constant. A market that does not separate the sides
            // by more than its own margin has not named a favourite.
            let overround = float ih + float ia - 1.0
            let separation = abs (float ih - float ia)
            if separation <= overround then NotComparable
            else
                let moneylineFavoursHome = float ih > float ia
                // A negative home handicap means home gives points, i.e. home
                // is favoured.
                let handicapFavoursHome = h < 0.0
                if moneylineFavoursHome = handicapFavoursHome then Agrees
                else Disagrees(moneylineFavoursHome, handicapFavoursHome)
        | _ -> NotComparable
    // A zero handicap, an absent price, or an unbalanced spread has no
    // favourite to agree about.
    | _ -> NotComparable

// ---------------------------------------------------------------------------
// The Odds Story
// ---------------------------------------------------------------------------

/// What the opening and closing prices actually say, once both are decoded.
///
/// The Debrief's "Odds Story" layer is meant to narrate line movement. Building
/// it against this relay produced the laboratory's first finding about the DATA
/// rather than about a type:
///
///   opening_odds.captured_at = 2026-08-09T10:01:24.241Z
///   closing_odds.captured_at = 2026-08-09T10:01:00.322Z
///
/// The "closing" line was captured 24 seconds BEFORE the "opening" one, from the
/// same adapter (`odds-api`), and the two are byte-identical across moneyline,
/// spread and total. They are not an open/close pair — they are the same
/// snapshot written to two columns. Confirmed on both games in the capture.
///
/// So `NotASequence` is a real case, and it is the one the committed data
/// actually takes. A narrative layer that rendered "line unchanged" here would
/// be describing a market that was never observed twice.
type OddsStory =
    /// Neither price present.
    | NoPrices
    /// Only one side of the pair exists. Nothing to compare.
    | SingleSnapshot of Odds
    /// The closing snapshot is not after the opening one, so the pair does not
    /// describe a sequence and no movement can be inferred from it.
    | NotASequence of opening: Odds * closing: Odds
    /// A genuine sequence, prices identical.
    | Unmoved of Odds
    /// A genuine sequence with a real move, in implied-probability terms.
    | Moved of opening: Odds * closing: Odds * homeShift: float<implied>

/// Builds the story. Every branch is reachable from real relay data; none is
/// defensive padding.
let oddsStory (opening: Nested<Odds>) (closing: Nested<Odds>) : OddsStory =
    match opening, closing with
    | Decoded o, Decoded c ->
        let sequenced =
            match o.CapturedAt, c.CapturedAt with
            // Strictly after. Equal timestamps are not a sequence either: two
            // snapshots taken in the same instant cannot show movement.
            | Some ot, Some ct -> ct > ot
            // No timestamps at all means the sequence is unverifiable, and
            // assuming it holds is exactly the assumption this case exists to
            // stop being made silently.
            | _ -> false
        if not sequenced then NotASequence(o, c)
        else
            match o.MoneylineHome, c.MoneylineHome with
            | Some oh, Some ch when oh = ch -> Unmoved c
            | Some oh, Some ch ->
                match impliedOfMoneyline oh, impliedOfMoneyline ch with
                | Some io, Some ic -> Moved(o, c, ic - io)
                | _ -> NotASequence(o, c)
            | _ -> Unmoved c
    | Decoded o, _ -> SingleSnapshot o
    | _, Decoded c -> SingleSnapshot c
    | _ -> NoPrices

// ---------------------------------------------------------------------------
// Per-card win probability, through the market-shape type
// ---------------------------------------------------------------------------
//
// This is where `Market.fs` earns its keep on the laboratory's OWN surface. The
// FIELD app computes a win-probability away side as `1 - homeWP` — the two-way
// complement — which on a three-way (soccer) market folds the draw into away.
// Here that mistake is unrepresentable: a soccer game with no draw price does
// not fall back to a two-way market, it reports the draw as MISSING. The only
// way to a soccer away probability is `Market.ThreeWay`, which cannot be built
// without the draw.

/// A card's win probability, in the shape its market actually has.
type WinProbability =
    /// A two-way market (everything but association football).
    | TwoWayWP of Market.TwoWay
    /// A three-way market with all three prices (soccer, draw served).
    | ThreeWayWP of Market.ThreeWay
    /// A three-way market whose draw price the relay did not serve. NOT a
    /// two-way market — the distinction the client erased. No away probability
    /// can be stated, and that is the honest output, not `1 - home`.
    | ThreeWayDrawMissing
    /// No usable prices.
    | NoWinProbability

/// Derive the win probability from the raw moneylines and the market's shape.
/// `isSoccer` chooses the shape; a soccer market without a draw price yields
/// `ThreeWayDrawMissing` rather than a two-way complement.
let winProbabilityFrom (isSoccer: bool) (homeML: int option) (drawML: int option) (awayML: int option) : WinProbability =
    match homeML, awayML with
    | Some h, Some a ->
        match impliedOfMoneyline h, impliedOfMoneyline a with
        | Some hi, Some ai ->
            if isSoccer then
                match drawML |> Option.bind impliedOfMoneyline with
                | Some di ->
                    match Market.devigThreeWay hi di ai with
                    | Some m -> ThreeWayWP m
                    | None -> NoWinProbability
                | None -> ThreeWayDrawMissing
            else
                match Market.devigTwoWay hi ai with
                | Some tw -> TwoWayWP tw
                | None -> NoWinProbability
        | _ -> NoWinProbability
    | _ -> NoWinProbability

/// The best available odds snapshot for a game — closing preferred over opening,
/// and only a decoded one.
let bestOdds (g: Game) : Odds option =
    match g.ClosingOdds, g.OpeningOdds with
    | Decoded c, _ -> Some c
    | _, Decoded o -> Some o
    | _ -> None

/// A game's win probability, chosen by its sport's market shape.
let winProbability (g: Game) : WinProbability =
    match bestOdds g with
    | Some o -> winProbabilityFrom (sportMeta g.Sport).IsSoccer o.MoneylineHome o.MoneylineDraw o.MoneylineAway
    | None -> NoWinProbability

/// A short tag for the shape, for tests to read without knowing the DU layout.
let winProbabilityKind (wp: WinProbability) : string =
    match wp with
    | TwoWayWP _ -> "two-way"
    | ThreeWayWP _ -> "three-way"
    | ThreeWayDrawMissing -> "draw-missing"
    | NoWinProbability -> "none"

/// Test-facing derivation: 0 stands for an absent price (0 is not a valid
/// moneyline, so it cannot collide with a real one).
let winProbabilityKindFor (isSoccer: bool) (homeML: int) (drawML: int) (awayML: int) : string =
    let opt m = if m = 0 then None else Some m
    winProbabilityKind (winProbabilityFrom isSoccer (opt homeML) (opt drawML) (opt awayML))

/// The card line. Every probability reaches the string through a `Market`
/// accessor and `Units.toPct`, so there is no bare-number path from a market to
/// the screen.
let winProbabilityText (g: Game) : string =
    let pc (p: float<prob>) = float (toPct p)
    match winProbability g with
    | TwoWayWP tw ->
        sprintf "win prob — %s %.0f%% · %s %.0f%%"
            g.Home (pc (Market.twoWayHome tw)) g.Away (pc (Market.twoWayAway tw))
    | ThreeWayWP m ->
        sprintf "win prob — %s %.0f%% · draw %.0f%% · %s %.0f%%"
            g.Home (pc (Market.threeWayHome m)) (pc (Market.threeWayDraw m)) g.Away (pc (Market.threeWayAway m))
    | ThreeWayDrawMissing -> "win prob — three-way market; no draw price served"
    | NoWinProbability -> ""

// ---------------------------------------------------------------------------
// Which day is a game's `date`?
// ---------------------------------------------------------------------------

/// How a game's `date` field relates to its `start_time`.
///
/// This laboratory keys everything off `todayUtc()`. FIELD does not: its own
/// `field_smoke.js` takes its date from the "system clock (America/NY)", its
/// CC-CMDs track ET rollover explicitly ("ET is still 2026-06-23, 21:54 ET =
/// 01:54 UTC the next day"), and a PM-19.5 session note flags the ambiguity
/// unresolved — "this lands June 3 in UTC and likely June 2 in ET — confirm
/// which timezone Rule 23 reads from for date-rollover".
///
/// Before changing the laboratory to ET, the premise needs testing, and the
/// obvious test is not "is it ET" but "what IS it". The relay serves AFL,
/// MLS, WNBA, MLB and EFL Cup — competitions on three continents — so a third
/// possibility is live: `date` may be each competition's own LOCAL date, in
/// which case no single timezone is the right answer and ET would be as wrong
/// as UTC for the AFL.
///
/// Measured rather than assumed, per sport, because assuming an American
/// convention generalises is the exact mistake that produced
/// "Collingwood @ Sydney".
type DateKeying =
    | NoStartTime
    /// `start_time` falls on the same UTC day as `date`.
    | SameUtcDay
    /// `start_time` is on a LATER UTC day than `date` — so `date` is behind
    /// UTC, which is what a Western-hemisphere keying (ET) looks like.
    | StartsAfterDateUtc
    /// `start_time` is on an EARLIER UTC day than `date` — `date` is ahead of
    /// UTC, which is what an Australian or Asian local keying looks like.
    | StartsBeforeDateUtc

let dateKeying (g: Game) : DateKeying =
    match g.StartTime with
    | None -> NoStartTime
    | Some start ->
        match g.Day with
        | None -> NoStartTime
        | Some day ->
            let utc = start.UtcDateTime
            let startUtcDay = sprintf "%04d-%02d-%02d" utc.Year utc.Month utc.Day
            let dayIso = fieldDayIso day
            // ISO-8601 dates compare correctly as plain strings.
            if startUtcDay = dayIso then SameUtcDay
            elif startUtcDay > dayIso then StartsAfterDateUtc
            else StartsBeforeDateUtc

// ---------------------------------------------------------------------------
// ADR-002 amnesty gate
// ---------------------------------------------------------------------------

/// Proof that the caller is in the post-game amnesty zone.
///
/// ADR-002's Defense 4 is what permits displaying a raw drama number at all,
/// and it covers only code that *provably* runs post-game. The amnesty CC-CMD
/// states the required shape directly:
///
///   "Any function that displays the raw arc number must be a dedicated
///    function with no live-state call site, not a shared live+post function
///    with a runtime conditional."
///
/// In JavaScript that is a review obligation, upheld by a design doc, a manual
/// `call-graph.js` run, and an outbox note asking the next session to re-check.
/// Production's own audit note is blunt about how well text-matching works
/// here: "string-search RUWT audits are not reliable, only reading the actual
/// composite-value flow into DOM catches this class of bug."
///
/// A data flow cannot be grepped. It can be typed. The case below is private,
/// so the two functions after it are the only sources of a value of this type:
/// `amnestyZone` hands one out for `Final` alone, and `amnestyZoneAfterKickoff`
/// for a kickoff two FIELD days gone — which makes "no live-state call site" a
/// compile error rather than an audit finding.
type AmnestyZone = private | AmnestyZone

/// The first way to obtain the witness: a game known to be Final.
let amnestyZone (state: GameState) : AmnestyZone option =
    match state with
    | Final _ -> Some AmnestyZone
    // Named explicitly rather than wildcarded: a future fourth GameState case
    // should fail to compile here and force a decision, not default into
    // whichever branch happens to be the wildcard.
    | Scheduled -> None
    | InProgress _ -> None

/// The second, and only other, way to obtain the witness. Added for Flow
/// (docs/CC-CMD-2026-10-15-empowerment-metrics.md, Task 1, ruling 2(b)): a
/// match whose kickoff FIELD day is at least two days before `now`'s FIELD day
/// is over, because a whole Eastern day has passed since its kickoff day ended.
/// One day is not enough: a late kickoff on day D is still in play after
/// midnight. It takes no score on purpose. A score read while a match was in
/// play is not known to be the final one, and putting it into `Final` to reach
/// the first route would assert that it is.
let amnestyZoneAfterKickoff (kickoff: DateTimeOffset) (now: DateTimeOffset) : AmnestyZone option =
    if fieldDayIsBefore (fieldDayAt kickoff) (fieldDayShift -1 (fieldDayAt now)) then
        Some AmnestyZone
    else
        None

/// The only way a drama score becomes a string anywhere in this program.
///
/// Note what this does and does not cover. It is the *display* gate — ADR-002
/// PROHIBITED #3, severity CRITICAL. It is NOT the push gate: the 2026-07-07
/// push/pull re-analysis corrected Rules A/B/C/E so that derived drama state
/// may be computed, stored, and served on pull, and explicitly recorded that
/// this "does NOT touch the separate, still-fully-enforced prohibition on
/// displaying a raw composite number to the user."
///
/// The two defenses are independent, and the amnesty CC-CMD names the exact
/// residual risk: "a *later* session reusing this same arc-score data as a push
/// trigger without re-checking this gate." Sealing the value is what addresses
/// that second axis — an unwrapped drama float never escapes this module, so no
/// future notification path can be handed one without editing this file.
let formatDramaPeak (_zone: AmnestyZone) (SealedDrama peak) : string =
    sprintf "%.0f" (float peak)

/// The semantic color for a game's drama — available ONLY post-game.
///
/// The FIELD spec calls its palette "drama-keyed" and enforces "gold = ≥80
/// drama" by convention. Colouring a live card that way would display the drama
/// level the desk otherwise seals, which is the ADR-002 line. So this bridge
/// carries the same `AmnestyZone` witness `formatDramaPeak` and `barHeightStyle`
/// require: a live game cannot produce the witness, so it cannot be coloured by
/// drama. The seal is what makes `Palette.dramaScale` safe to be public — the
/// only real `float<drama>` in the program is the one unsealed right here, under
/// amnesty. Live cards are coloured by state and access instead.
let dramaSemantic (_zone: AmnestyZone) (SealedDrama peak) : Palette.Semantic =
    Palette.dramaScale peak

// ---------------------------------------------------------------------------
// The drama sparkline
// ---------------------------------------------------------------------------
//
// A 30-bar row plotting `drama_arc`, captioned "drama over time (peak N)".
//
// Two bugs are being designed out rather than fixed, because both are the kind
// that look correct in a screenshot.
//
// NORMALISING TO THE SERIES MAXIMUM. The production version scaled each bar
// against that game's own tallest sample, so the tallest bar was always 100%.
// A real 821-sample arc spanning 44-74 rendered as a 59-100% wall, and a game
// peaking at 20 drew the same silhouette as one peaking at 95. The committed
// capture here is the same shape: 504 samples spanning 51-81, which
// max-normalisation would render as 63-100%.
//
// The fix is a fixed 0-100 domain, so a bar's height in percent IS the drama
// value. Structurally, that means there is no function here that takes the
// maximum of the series — not a rule to follow, an absent capability.
//
// EVERY-NTH DOWNSAMPLING. Taking every Nth sample can step straight over a
// spike: with 504 samples in 30 buckets, 474 of them are never looked at. The
// peak the caption names could be invisible in the chart beneath it.
//
// The fix is bucketed max, which carries a property worth asserting rather than
// describing: THE MAXIMUM OF THE OUTPUT EQUALS THE MAXIMUM OF THE INPUT. That
// is false for every-Nth and true here, and it is checked on the real arc.

/// One bar. The percentage IS the value — there is no scale factor.
type DramaBar = private DramaBar of int

/// The drama score's stated domain. Named because the fixed domain is the whole
/// point; a magic 100 in an expression would be the thing that drifts.
let private DRAMA_DOMAIN_MAX = 100

/// Values the relay sent outside the stated 0-100 domain.
///
/// Reported rather than silently clamped away: a 150 in a "0-100 closeness
/// score" is upstream drift, and the sentinel should be able to name it. The
/// bars themselves are clamped, because a 150% tall bar is a layout bug on top
/// of a data bug.
let arcOutOfDomain (SealedArc points) =
    points |> List.filter (fun p -> p < 0 || p > DRAMA_DOMAIN_MAX)

/// Downsample to `buckets` bars, taking the MAX of each bucket.
///
/// Max, not first and not mean: the sparkline exists to show where the game got
/// close, and a summary that can hide the closest moment is not showing that.
let private bucketMax (buckets: int) (points: int list) : int list =
    match points with
    | [] -> []
    | _ ->
        let total = List.length points
        let source = Array.ofList points
        if total <= buckets then points
        else
            [ for i in 0 .. buckets - 1 ->
                // Boundaries computed from the index so the last bucket always
                // ends exactly at `total` — no trailing samples dropped, which
                // is another way a peak goes missing.
                let start = i * total / buckets
                let stop = (i + 1) * total / buckets
                let stop = if i = buckets - 1 then total else max stop (start + 1)
                source.[start .. stop - 1] |> Array.max ]

/// The bars, ready to render. Clamped into the domain.
let sparklineBars (buckets: int) (SealedArc points) : DramaBar list =
    bucketMax buckets points
    |> List.map (fun p -> DramaBar(max 0 (min DRAMA_DOMAIN_MAX p)))

/// The only way a bar becomes anything renderable.
///
/// A bar height is a composite value that MUST reach the DOM — you cannot draw
/// the chart without it. So the seal is not "no number escapes", which would be
/// unimplementable; it is "the number escapes only as a CSS length, and only
/// under amnesty". The int is never returned bare, and this needs the same
/// `AmnestyZone` witness as `formatDramaPeak`, so a live game cannot have a
/// sparkline any more than it can have a printed peak.
let barHeightStyle (_zone: AmnestyZone) (DramaBar value) : string =
    sprintf "height: %d%%" value
