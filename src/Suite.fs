module Suite

open System
open Desk

// The first suite written on the F# harness, ported from the JavaScript checks
// that already existed.
//
// These are not new assertions. Each one is a claim `scripts/` already makes,
// restated in a form where the counterexample is compulsory — and in most cases
// the counterexample is the bug this repo actually shipped, which is the point.
// A check whose MustFail input is "the answer we used to give" cannot go green
// on a build that has regressed to it.
//
// Nothing here reads a clock, a file, or the network. Instants are literals.

let private at (iso: string) = DateTimeOffset.Parse(iso, Globalization.CultureInfo.InvariantCulture)

// ---------------------------------------------------------------------------
// The FIELD zone. `zone-check.mjs` was 16/16 green while a build with a fixed
// UTC-4 offset also passed 11/11 — the check agreed with two different
// implementations, one of them wrong. Here the wrong answer has to be written
// down, so a build that returns it fails by construction.
// ---------------------------------------------------------------------------

let private zone () =
    [ // 00:30 UTC on the 10th is 20:30 ET on the 9th. This is the window the
      // laboratory was broken in every night of US prime time: the page asked
      // for tomorrow's slate and `datePassed` went true for tonight's fixtures,
      // so live games rendered as Final.
      Verify.check "an instant in US prime time is the ET day, not the UTC day"
          (fun (instant, expected) -> fieldDayIso (fieldDayAt (at instant)) = expected)
          ("2026-08-10T00:30:00Z", "2026-08-09")
          ("2026-08-10T00:30:00Z", "2026-08-10")

      // The other side of DST. A fixed -4 passes the summer cases and fails
      // here, which is exactly what 11/11 could not tell anyone.
      Verify.check "the offset is not a constant — January is UTC-5"
          (fun (instant, expected) -> fieldDayIso (fieldDayAt (at instant)) = expected)
          ("2026-01-10T04:30:00Z", "2026-01-09")
          ("2026-01-10T04:30:00Z", "2026-01-10")

      Verify.check "midday UTC is the same calendar day in ET"
          (fun (instant, expected) -> fieldDayIso (fieldDayAt (at instant)) = expected)
          ("2026-08-10T12:00:00Z", "2026-08-10")
          ("2026-08-10T12:00:00Z", "2026-08-09") ]

// ---------------------------------------------------------------------------
// Home/away convention. `Sport` was a `string`, so every fixture rendered
// `Away @ Home` — a Sydney home game against Collingwood read as
// "Collingwood @ Sydney". Both captures went through it and every check stayed
// green, because no check named the AFL answer.
// ---------------------------------------------------------------------------

let private matchup () =
    [ Verify.check "AFL reads home first — the American convention is the bug"
          (fun (sport, expected) -> matchupText sport "Sydney" "Collingwood" = expected)
          (Sport.AFL, "Sydney v Collingwood")
          (Sport.AFL, "Collingwood @ Sydney")

      Verify.check "MLB really does read away-at-home"
          (fun (sport, expected) -> matchupText sport "Diamondbacks" "Rockies" = expected)
          (Sport.MLB, "Rockies @ Diamondbacks")
          (Sport.MLB, "Diamondbacks v Rockies")

      // An unmodelled sport must not be rendered under a guessed convention.
      Verify.check "an unrecognised sport refuses to pick a convention"
          (fun (sport, expected) -> matchupText sport "Home" "Away" = expected)
          (Sport.Unrecognised "kabaddi", "Home vs Away")
          (Sport.Unrecognised "kabaddi", "Away @ Home")

      // The three EFL leagues, on rows the drift sentinel sampled from the archive on 2026-12-01
      // (outbox/sport-vocabulary-2026-12-01T01-39-53-942Z.json). In each, `venue` is the home club's own ground, so `home` is the home side and the desk
      // writes it first, with a `v`. The counterexample is the bug itself: the label left unrecognised, which writes a neutral `vs`.
      Verify.check "the EFL Championship, League One and League Two read home first, with a v"
          (fun cases -> cases |> List.forall (fun (sport, home, away, expected) -> matchupText sport home away = expected))
          [ (Sport.EFLChampionship, "Swansea", "Cardiff", "Swansea v Cardiff")
            (Sport.EFLLeagueOne, "Peterborough", "Cambridge", "Peterborough v Cambridge")
            (Sport.EFLLeagueTwo, "Bristol Rovers", "Tranmere", "Bristol Rovers v Tranmere") ]
          [ (Sport.Unrecognised "EFL Championship", "Swansea", "Cardiff", "Swansea v Cardiff") ]

      // The registry half of the same claim, the one the drift sentinel asks: each label the relay carries resolves to its own case, and that case is
      // modelled football. Without these cases the three labels were `Unrecognised`, and the sentinel failed daily from 2026-11-26.
      Verify.check "the relay's three EFL labels each resolve to their own modelled football case"
          (fun pairs ->
              pairs
              |> List.forall (fun (label, sport) ->
                  sportOfString label = sport
                  && (sportMeta sport).Label = label
                  && (sportMeta sport).Modelled
                  && (sportMeta sport).IsSoccer))
          [ ("EFL Championship", Sport.EFLChampionship); ("EFL League One", Sport.EFLLeagueOne); ("EFL League Two", Sport.EFLLeagueTwo) ]
          [ ("EFL Championship", Sport.EFLLeagueOne) ]

      // The transposition that arrived WITH the fix: names in one order and
      // numbers in the other, internally consistent before and after.
      Verify.check "the score orders through the same function as the names"
          (fun (sport, expected) -> presentByMatchup sport 75 81 = expected)
          (Sport.AFL, Contest(75, 81))
          (Sport.AFL, Contest(81, 75))

      // The sentence this case exists to stop the desk from saying.
      Verify.check "golf renders an event, never a contest"
          (fun (sport, expected) -> matchupText sport "BMW Championship" "R4" = expected)
          (Sport.Golf, "BMW Championship · R4")
          (Sport.Golf, "BMW Championship v R4")

      // A non-contest yields no pair AT ALL, which is the whole point of
      // returning a decision rather than two values.
      Verify.check "a non-contest yields no pair to order"
          (fun (sport, expected) -> presentByMatchup sport "BMW Championship" "R4" = expected)
          (Sport.Golf, Event LeaderboardSnapshot)
          (Sport.Golf, Contest("BMW Championship", "R4"))

      // The event score line, over every input it can be handed. Enumerated
      // rather than sampled: the fallback branches are the ones no live row
      // has exercised, so nothing else would notice them going wrong.
      Verify.check "the leader is named when the row names them"
          (fun (input, expected) -> (fun (n, f) -> eventScoreText n f) input = expected)
          ((Some "Wyndham Clark -17", Some -17), "Wyndham Clark -17")
          ((Some "Wyndham Clark -17", Some -17), "-17")

      Verify.check "the bare figure stands in when no note names a leader"
          (fun (input, expected) -> (fun (n, f) -> eventScoreText n f) input = expected)
          ((None, Some -17), "-17")
          ((None, Some -17), "—")

      Verify.check "an event with neither is a dash, not a fabricated zero"
          (fun (input, expected) -> (fun (n, f) -> eventScoreText n f) input = expected)
          ((None, None), "—")
          ((None, None), "0")

      // The two disagreeing is the case that decides which column is the
      // source of truth, and it is asserted rather than left to whoever reads
      // the match order.
      Verify.check "the note wins when the note and the figure disagree"
          (fun (input, expected) -> (fun (n, f) -> eventScoreText n f) input = expected)
          ((Some "Wyndham Clark -17", Some -6), "Wyndham Clark -17")
          ((Some "Wyndham Clark -17", Some -6), "-6")

      // A finished round rendered "Scheduled — no start time" on the live desk
      // until 2026-08-25: an event never reaches Final through the contest
      // state machine, which needs both scores.
      Verify.check "a completed event is Final, not scheduled"
          (fun (input, expected) -> eventStatusText input = expected)
          (Some "2026-08-24 12:39:06", "Final")
          (Some "2026-08-24 12:39:06", "Scheduled — no start time")

      // Absent completion is absent knowledge, not "scheduled". The row may be
      // mid-round or may not have started, and nothing here can tell.
      Verify.check "an event with no completion recorded does not claim to be scheduled"
          (fun (input, expected) -> eventStatusText input = expected)
          (None, "No completion recorded")
          (None, "Scheduled") ]

// ---------------------------------------------------------------------------
// Grading. A draw is neither correct nor wrong, and an unfinished game is not
// gradeable at all.
// ---------------------------------------------------------------------------

let private grading () =
    [ Verify.check "a drawn game yields no verdict"
          (fun state -> Pickem.decide state Pickem.Home = None)
          (Final(2, 2, false))
          (Final(3, 2, false))

      Verify.check "a game in progress is not graded"
          (fun state -> Pickem.decide state Pickem.Home = None)
          (InProgress(3, 2))
          (Final(3, 2, false))

      Verify.check "a won game grades correct for the side that won"
          (fun (state, side) ->
              Pickem.decide state side
              |> Option.map Pickem.verdictIsCorrect = Some true)
          (Final(3, 2, false), Pickem.Home)
          (Final(3, 2, false), Pickem.Away) ]

// ---------------------------------------------------------------------------
// Units. `implied` is not `prob`: -142/+132 implies 0.587 and 0.431, which sum
// to 1.018, and the 1.8% is the book's margin.
// ---------------------------------------------------------------------------

let private units () =
    [ Verify.check "a devigged pair sums to exactly 1"
          (fun (home, away) ->
              match Units.devig home away with
              | Some(h, a) -> abs (float h + float a - 1.0) < 1e-12
              | None -> false)
          (0.5305<Units.implied>, 0.5169<Units.implied>)
          (0.0<Units.implied>, 0.0<Units.implied>)

      Verify.check "devig keeps the favourite favoured"
          (fun (home, away) ->
              match Units.devig home away with
              | Some(h, a) -> h > a
              | None -> false)
          (0.5305<Units.implied>, 0.5169<Units.implied>)
          (0.5169<Units.implied>, 0.5305<Units.implied>)

      // Written first as "toPct and toProb are inverses", with the counterexample
      // left to be found later. There isn't one: the round trip holds for every
      // finite float, so the predicate is true of anything and the check is
      // vacuous. The harness would have returned NO TEETH, which is the harness
      // doing its job on its own first suite.
      //
      // The claim with content is the SCALE — a missing or extra factor of ten
      // is the mistake `formatWinProbability` exists to prevent, and it is a
      // counterexample that can actually be written down.
      Verify.check "toPct scales by exactly 100, and toProb comes back"
          (fun (p, expected) ->
              abs (float (Units.toPct p) - float expected) < 1e-9
              && abs (float (Units.toProb (Units.toPct p)) - float p) < 1e-12)
          (0.53<Units.prob>, 53.0<Units.pct>)
          (0.53<Units.prob>, 5.3<Units.pct>) ]

// ---------------------------------------------------------------------------
// Game state at fixed instants. `gameState` used to read the wall clock twice.
// ---------------------------------------------------------------------------

let private state () =
    let game (start: DateTimeOffset option) (finalized: string option) home away =
        { Id = "g1"
          Sport = Sport.MLB
          League = "MLB"
          Day = Some(fieldDayAt (at "2026-08-09T18:00:00Z"))
          Home = "Diamondbacks"
          Away = "Rockies"
          HomeScore = home
          AwayScore = away
          Venue = None
          Streams = None
          Note = None
          LocalNote = None
          Crew = None
          Tags = NotPresent
          StartTime = start
          RawStartTime = None
          DramaPeak = None
          DramaArc = NotPresent
          OpeningOdds = NotPresent
          ClosingOdds = NotPresent
          Overtime = RegulationOnly
          EspnEventId = None
          BsdEventId = None
          FinalizedAt = finalized }

    let kickoff = Some(at "2026-08-09T23:05:00Z")

    [ // A score of 0-0 exists before kickoff. Status comes from the clock, not
      // from a score being present.
      Verify.check "a game before kickoff is Scheduled, whatever scores exist"
          (fun (now, g) -> gameStateAt (at now) g = Scheduled)
          ("2026-08-09T22:00:00Z", game kickoff None (Some 0) (Some 0))
          ("2026-08-10T02:00:00Z", game kickoff None (Some 0) (Some 0))

      // I wrote this the other way round first — asserting that a game with no
      // start time is Scheduled — and the harness failed it on the first run.
      // `notYetStartedAt` is documented as returning false for an absent start
      // time: "an unknown start time is not evidence that a game has not begun."
      // Reading a missing field as "hasn't started" is the guess that rule
      // exists to refuse, so the check now states the rule rather than my
      // assumption about it.
      Verify.check "an absent start time is not read as 'has not started'"
          (fun (now, g) -> gameStateAt (at now) g = InProgress(4, 2))
          ("2026-08-10T02:00:00Z", game None None (Some 4) (Some 2))
          ("2026-08-09T22:00:00Z", game kickoff None (Some 4) (Some 2))

      // The bug that was live in US prime time: a started game with no
      // finalized_at is In Progress, and must not read as Final.
      Verify.check "a started game without finalized_at is In Progress, not Final"
          (fun (now, g) -> gameStateAt (at now) g = InProgress(4, 2))
          ("2026-08-10T00:30:00Z", game kickoff None (Some 4) (Some 2))
          ("2026-08-10T00:30:00Z", game kickoff (Some "2026-08-10T00:20:00Z") (Some 4) (Some 2))

      // docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 4. The start time has passed only when there is one and it is
      // behind the instant; an absent one is no evidence either way, as `notYetStartedAt` already says.
      Verify.check "the start time has passed once the instant is at or after it"
          (fun (now, g) -> startTimePassedAt (at now) g)
          ("2026-08-09T23:05:00Z", game kickoff None None None)
          ("2026-08-09T23:04:59Z", game kickoff None None None)

      Verify.check "an absent start time has not 'passed' either"
          (fun (now, g) -> not (startTimePassedAt (at now) g))
          ("2026-08-10T02:00:00Z", game None None None None)
          ("2026-08-10T02:00:00Z", game kickoff None None None)

      // THE MEASURED BUG: a row with no score whose start time has passed read `Scheduled <time>` while the match was in
      // play. It now says what is known. Whether the start time has passed is an input, so each reading can be asked for.
      Verify.check "a Scheduled row whose start time has passed says so, and does not read as Scheduled"
          (fun started ->
              let g = { game kickoff None None None with RawStartTime = Some "2026-08-09T23:05:00Z" }
              Scoreboard.statusTextWith started g Scheduled = "Start time passed, no score served")
          true
          false

      // The strings the 2026-11-21 forecast probe and the render checks read must not move: they are pinned here byte for byte.
      Verify.check "before kickoff the status is 'Scheduled <raw> (parsed HH:mm)', byte for byte"
          (fun started ->
              let g = { game kickoff None None None with RawStartTime = Some "2026-08-09T23:05:00Z" }
              Scoreboard.statusTextWith started g Scheduled = "Scheduled 2026-08-09T23:05:00Z (parsed 23:05)")
          false
          true

      Verify.check "a row with a raw start time that did not parse is 'Scheduled <raw> (UNPARSED)', byte for byte"
          (fun started ->
              let g = { game None None None None with RawStartTime = Some "soon" }
              Scoreboard.statusTextWith started g Scheduled = "Scheduled soon (UNPARSED)")
          false
          true

      Verify.check "a row with no start time at all is 'Scheduled — no start time', byte for byte"
          (fun started -> Scoreboard.statusTextWith started (game None None None None) Scheduled = "Scheduled — no start time")
          false
          true

      // Only `Scheduled` reads the start time. These three are asked with it TRUE, the case that could have leaked.
      Verify.check "In progress is 'In progress' even when the start time has passed"
          (fun state -> Scoreboard.statusTextWith true (game kickoff None (Some 1) (Some 0)) state = "In progress")
          (InProgress(1, 0))
          Scheduled

      Verify.check "Final is 'Final' even when the start time has passed"
          (fun state -> Scoreboard.statusTextWith true (game kickoff None (Some 1) (Some 0)) state = "Final")
          (Final(1, 0, false))
          (InProgress(1, 0))

      Verify.check "Final after overtime is 'Final / OT' even when the start time has passed"
          (fun state -> Scoreboard.statusTextWith true (game kickoff None (Some 1) (Some 0)) state = "Final / OT")
          (Final(1, 0, true))
          (Final(1, 0, false)) ]

// ---------------------------------------------------------------------------
// Weather. Each counterexample below is a failure written down in FIELD's own
// documents or in playground's source comments — not one I invented.
// ---------------------------------------------------------------------------

// The hand rows of src/Venues.fs between its markers "hand rows 2026-11-12" (Task 4 of
// docs/CC-CMD-2026-11-09-venue-review-remainder.md), held here by name, roof, zone and point, as
// Manadon Sports Hub's and U.S. Bank Stadium's rows are below. Generated with that block by
// `node outbox/venue-hand-rows-2026-11-12.mjs suite`; the same script compares both with the
// evidence. The numbers are the rows' own: this table guards a row against an edit, and the
// evidence is what the script checks.
// --- BEGIN hand rows table 2026-11-12
let private handRows =
    [
        "AIL Arena", 46.0235, 8.9610, Weather.OpenAir, "Europe/Zurich"
        "Allianz Stadium", 45.1095, 7.6416, Weather.OpenAir, "Europe/Rome"
        "Almaty Ortalyk Stadium", 43.2384, 76.9243, Weather.OpenAir, "Asia/Almaty"
        "American Express Stadium", 50.8617, -0.0835, Weather.OpenAir, "Europe/London"
        "Arena Egnatia", 41.0767, 19.6617, Weather.OpenAir, "Europe/Tirane"
        "Bloomfield Road", 53.8048, -3.0482, Weather.OpenAir, "Europe/London"
        "Chase Field (NH)", 33.4455, -112.0667, Weather.Retractable, "America/Phoenix"
        "Children's Mercy Park", 39.1217, -94.8233, Weather.OpenAir, "America/Chicago"
        "Clarence T.C. Ching Athletics Complex", 21.2941, -157.8176, Weather.OpenAir, "Pacific/Honolulu"
        "Cotton Bowl", 32.7795, -96.7597, Weather.OpenAir, "America/Chicago"
        "Coventry Building Society Arena", 52.4481, -1.4963, Weather.OpenAir, "Europe/London"
        "Crabble Athletic Ground", 51.1379, 1.2851, Weather.OpenAir, "Europe/London"
        "Crown Oil Arena", 53.6208, -2.1800, Weather.OpenAir, "Europe/London"
        "De Kuip", 51.8939, 4.5231, Weather.OpenAir, "Europe/Amsterdam"
        "DW Stadium", 53.5478, -2.6540, Weather.OpenAir, "Europe/London"
        "EnviroVent Stadium", 53.9917, -1.5145, Weather.OpenAir, "Europe/London"
        "Estadi de la FAF d'Encamp", 42.5335, 1.5759, Weather.OpenAir, "Europe/Andorra"
        "Estadio Universitario", 25.7228, -100.3120, Weather.OpenAir, "America/Monterrey"
        "Europa Point Stadium", 36.1106, -5.3468, Weather.OpenAir, "Europe/Gibraltar"
        "Field of Dreams", 42.4978, -91.0550, Weather.OpenAir, "America/Chicago"
        "Gaughan Group Stadium", 51.5602, -0.0127, Weather.OpenAir, "Europe/London"
        "GEHA Field at Arrowhead Stadium", 39.0489, -94.4839, Weather.OpenAir, "America/Chicago"
        "Generali-Arena", 48.1623, 16.3875, Weather.OpenAir, "Europe/Vienna"
        "Goodison Park", 53.4388, -2.9664, Weather.OpenAir, "Europe/London"
        "Highmark Stadium", 42.7730, -78.7917, Weather.OpenAir, "America/New_York"
        "Hillsborough", 53.4114, -1.5006, Weather.OpenAir, "Europe/London"
        "Kenilworth Road", 51.8841, -0.4317, Weather.OpenAir, "Europe/London"
        "McLane Stadium", 31.5582, -97.1157, Weather.OpenAir, "America/Chicago"
        "Medinah CC (No. 3)", 41.9657, -88.0464, Weather.OpenAir, "America/Chicago"
        "Miejski Stadion Pilkarski Raków", 50.7768, 19.1592, Weather.OpenAir, "Europe/Warsaw"
        "Mikheil Meskhi Stadioni", 41.7098, 44.7462, Weather.OpenAir, "Asia/Tbilisi"
        "Mornflake Stadium", 53.0875, -2.4358, Weather.OpenAir, "Europe/London"
        "Municipal Stadium-Poznan", 52.3976, 16.8579, Weather.OpenAir, "Europe/Warsaw"
        "Nu Stadium", 25.7928, -80.2596, Weather.OpenAir, "America/New_York"
        "Olimpico", 41.9338, 12.4548, Weather.OpenAir, "Europe/Rome"
        "Olympia", 56.0497, 12.7074, Weather.OpenAir, "Europe/Stockholm"
        "Our Lady of Lourdes Stadium", 30.2159, -92.0418, Weather.OpenAir, "America/Chicago"
        "Parken Stadium", 55.7026, 12.5722, Weather.Retractable, "Europe/Copenhagen"
        "Peninsula Stadium", 53.5136, -2.2768, Weather.OpenAir, "Europe/London"
        "RAW Charging Stadium", 51.7739, -1.2278, Weather.OpenAir, "Europe/London"
        "Reale Arena", 43.3014, -1.9736, Weather.OpenAir, "Europe/Madrid"
        "Riazor", 43.3687, -8.4174, Weather.OpenAir, "Europe/Madrid"
        "Rodney Parade", 51.5890, -2.9895, Weather.OpenAir, "Europe/London"
        "Stade Boréale", 45.5748, -73.7038, Weather.OpenAir, "America/Toronto"
        "Stade de France", 48.9244, 2.3601, Weather.OpenAir, "Europe/Paris"
        "Stade Jean Bouin", 48.8432, 2.2529, Weather.OpenAir, "Europe/Paris"
        "Stade Vélodrome", 43.2698, 5.3959, Weather.OpenAir, "Europe/Paris"
        "Stadio Artemio Franchi", 43.7809, 11.2825, Weather.OpenAir, "Europe/Rome"
        "Stanford Stadium", 37.4345, -122.1615, Weather.OpenAir, "America/Los_Angeles"
        "TDECU Stadium", 29.7220, -95.3492, Weather.OpenAir, "America/Chicago"
        "The Cherry Red Records Stadium", 51.4313, -0.1866, Weather.OpenAir, "Europe/London"
        "The Completely-Suzuki Stadium", 51.9061, -2.0603, Weather.OpenAir, "Europe/London"
        "The County Ground", 51.5645, -1.7708, Weather.OpenAir, "Europe/London"
        "The Croud Meadow", 52.6886, -2.7493, Weather.OpenAir, "Europe/London"
        "Ulker Stadyumu", 40.9877, 29.0370, Weather.OpenAir, "Europe/Istanbul"
        "URSAPHARM-Arena an der Kaiserlinde", 49.3187, 7.1216, Weather.OpenAir, "Europe/Berlin"
        "Vare Areena TN", 62.8846, 27.6717, Weather.OpenAir, "Europe/Helsinki"
        "Via Del Mare", 40.3652, 18.2089, Weather.OpenAir, "Europe/Rome"
        "Vodafone Park", 41.0393, 28.9945, Weather.OpenAir, "Europe/Istanbul"
        "Wham Stadium", 53.7653, -2.3709, Weather.OpenAir, "Europe/London"
        "Yager Stadium", 39.5194, -84.7329, Weather.OpenAir, "America/New_York"
    ]
// --- END hand rows table 2026-11-12

let private weather () =
    let reading temp wind total rain =
        { Weather.Temperature = temp * 1.0<Weather.degF>
          Weather.FeelsLike = None
          Weather.Wind = wind * 1.0<Weather.mph>
          Weather.Gusts = None
          Weather.WindFrom = None
          Weather.Precip =
            match Weather.precipitation (total * 1.0<Weather.mm>) (rain * 1.0<Weather.mm>) with
            | Some p -> p
            | None -> failwith "fixture is not a possible reading" }

    let venue name roof temp =
        { Weather.Venue = name
          Weather.Where =
            match Weather.coordinates 40.0 -80.0 with
            | Some c -> c
            | None -> failwith "fixture coordinates"
          Weather.Roof = roof
          Weather.Reading = reading temp 5.0 0.0 0.0 }

    [ // Playground's own comment: "describeConditions checks snow before rain:
      // precipitation includes snow, so snow (rain === 0, precipitation > 0)
      // would otherwise be labelled rain". The must-fail is that label.
      Verify.check "precipitation with no rain is not called rain"
          (fun (total, rain) ->
              match Weather.precipitation (total * 1.0<Weather.mm>) (rain * 1.0<Weather.mm>) with
              | Some p -> (match Weather.falling p with Weather.FrozenOrMixed _ -> true | _ -> false)
              | None -> false)
          (2.0, 0.0)
          (2.0, 2.0)

      // ...and the other direction, which the check above alone does not cover:
      // a harness that called everything frozen would satisfy it.
      Verify.check "rain really is called rain"
          (fun (total, rain) ->
              match Weather.precipitation (total * 1.0<Weather.mm>) (rain * 1.0<Weather.mm>) with
              | Some p -> (match Weather.falling p with Weather.Raining _ -> true | _ -> false)
              | None -> false)
          (2.0, 2.0)
          (2.0, 0.0)

      // Rain cannot exceed total precipitation. Every time this repo has seen
      // that shape it has been a units mix-up.
      Verify.check "a reading where rain exceeds precipitation is refused"
          (fun (total, rain) ->
              (Weather.precipitation (total * 1.0<Weather.mm>) (rain * 1.0<Weather.mm>)).IsNone)
          (1.0, 5.0)
          (5.0, 1.0)

      // Production files loanDepot park as `isOutdoor: true`. It is retractable.
      // A boolean has no third state, so the error had nowhere to be visible.
      Verify.check "loanDepot park is retractable, not open air"
          (fun (name, expected) ->
              match Venues.tryFind name with
              | Some v -> v.Roof = expected
              | None -> false)
          ("loanDepot park", Weather.Retractable)
          ("loanDepot park", Weather.OpenAir)

      // Nothing knows whether a retractable roof was closed. Playground says so
      // in a title attribute; here there is no constructor that turns it into an
      // open-air claim.
      Verify.check "a retractable roof's state is unknown, never assumed open"
          (fun (roof, expected) -> Weather.roofState roof = expected)
          (Weather.Retractable, Weather.UnknownRoofState)
          (Weather.Retractable, Weather.PlayedInTheOpen)

      // Aliases are one place and must be one request. 98 venue keys, 95
      // locations.
      Verify.check "two names for one stadium collapse to a single fetch"
          (fun (a, b) ->
              match Venues.tryFind a, Venues.tryFind b with
              | Some x, Some y -> Weather.coordKey x.Where = Weather.coordKey y.Where
              | _ -> false)
          ("Minute Maid Park", "Daikin Park")
          ("Minute Maid Park", "Wrigley Field")

      // A reading is taken once per place and labelled with ONE name; every alias
      // card of that place must still be filled (verify 40116546191: 73 known
      // venues, 71 chips, on a slate naming "DICK'S" and "Dick's" Sporting Goods
      // Park; the table then also held Red Bull Arena and Sports Illustrated
      // Stadium as one place, which was the stale Red Bull Arena row).
      Verify.check "a reading for one alias fills the card that says the other"
          (fun (reading, card) -> Venues.servesCard reading card)
          ("DICK'S Sporting Goods Park", "Dick's Sporting Goods Park")
          ("DICK'S Sporting Goods Park", "Fenway Park")

      Verify.check "an alias is symmetric: either name serves the other's card"
          (fun (a, b) -> Venues.servesCard a b && Venues.servesCard b a)
          ("Minute Maid Park", "Daikin Park")
          ("Minute Maid Park", "Anfield")

      // Two names are one place only if the table says so with the same
      // coordinates. Red Bull Arena (Leipzig) and Sports Illustrated Stadium (New
      // Jersey) are two grounds and must not serve each other's cards.
      Verify.check "Red Bull Arena is Leipzig's, not an alias of Sports Illustrated Stadium"
          (fun (reading, card) -> not (Venues.servesCard reading card))
          ("Red Bull Arena", "Sports Illustrated Stadium")
          ("Minute Maid Park", "Daikin Park")

      Verify.check "a venue name with a double quote is compared, never parsed as a selector"
          (fun (reading, card) -> Venues.servesCard reading card)
          ("Johnny \"Red\" Floyd Stadium", "Johnny \"Red\" Floyd Stadium")
          ("Johnny \"Red\" Floyd Stadium", "Fenway Park")

      Verify.check "a name the table does not know serves only itself"
          (fun (reading, card) -> Venues.servesCard reading card)
          ("Some Unlisted Park", "Some Unlisted Park")
          ("Some Unlisted Park", "Fenway Park")

      Verify.check "distinct locations dedupe aliases but keep real venues"
          (fun names ->
              let found, _ = Venues.weatherEligible names
              List.length (Venues.distinctLocations found) = 2)
          [ "Minute Maid Park"; "Daikin Park"; "Wrigley Field" ]
          [ "Minute Maid Park"; "Wrigley Field"; "Fenway Park" ]

      // A real slate, accounted for name by name. The 26 venues are the
      // 2026-10-20 slate that turned verify red, copied from the render
      // check's own annotation (verify run 39446347687). Each must be a table
      // entry, a recorded indoor arena, or one of the outdoor venues this table
      // is known not to carry yet, and at least one must be a table entry. A
      // table entry deleted, or an arena dropped from its list, makes a name
      // unaccounted for. The must-fail is the same slate plus a stadium nobody
      // recorded. docs/CC-CMD-2026-10-20-live-slate-venue-coverage.md
      Verify.check "every venue on the 2026-10-20 slate is accounted for"
          (fun slate ->
              let notYetCarried =
                  // The other nine were sourced (venue-source run 40119286792; Maradona
                  // by the home-team rule). This one is an ambiguous name, still in
                  // its review list: OpenStreetMap does not agree with the pick.
                  [ "Olimpico" ]
              let inTable n = (Venues.tryFind n).IsSome
              let accounted n = inTable n || Venues.isIndoorArena n || List.contains n notYetCarried
              List.forall accounted slate && List.exists inTable slate)
          [ "Bell Centre"; "Prudential Center"; "UBS Arena"; "Capital One Arena"; "Nationwide Arena"
            "Enterprise Center"; "American Airlines Center"; "Rogers Place"; "Climate Pledge Arena"
            "Rogers Arena"; "T-Mobile Arena"; "Şükrü Saracoğlu Stadium"; "Baku Olympic Stadium"
            "Olimpico"; "Estádio do Dragão"; "Anfield"; "Etihad Stadium"
            "Stadio Diego Armando Maradona"; "Parc des Princes"; "MHPArena"; "Pitbull Stadium"
            "Delaware Stadium"; "Joan C. Edwards Stadium"; "Little Caesars Arena"
            "Madison Square Garden"; "Frost Bank Center" ]
          [ "Bell Centre"; "Anfield"; "Some Unlisted Park" ]

      // An arena is a venue with no weather; a table entry is one with weather.
      // A name in both would be a chip the render check then calls "nothing to
      // observe".
      // The day's 44 college football games, one venue each (field-archive D1, read
      // 2026-10-24, the Saturday whose slate named 12 grounds the table lacked).
      // 32 were table rows already; 10 came from the sourcing run's wider net, 2
      // were accepted by the owner with their evidence beside them in Venues.fs.
      // Every one must now be a table row, so a card for any of them can carry a
      // weather chip. docs/CC-CMD-2026-10-20-outdoor-venue-sourcing.md, condition 2.
      Verify.check "every venue on the 2026-10-24 college football slate is in the table"
          (fun slate -> List.forall (fun n -> (Venues.tryFind n).IsSome) slate)
          [ "Jordan-Hare Stadium"; "Nippert Stadium"; "Flagler Credit Union Stadium"
            "Hard Rock Stadium"; "Michigan Stadium"; "Ryan Field"
            "Gerald J. Ford Stadium"; "Amon G. Carter Stadium"; "Glass Bowl"
            "Kelly/Shorts Stadium"; "David Booth Kansas Memorial Stadium"; "Zoeller Field at Dix Stadium"
            "Gies Memorial Stadium"; "Bryant-Denny Stadium"; "Scheumann Stadium"
            "Broadview Stadium"; "Bobby Dodd Stadium"; "Huntington Bank Stadium"
            "Davis Wade Stadium"; "Huskie Stadium"; "Navy-Marine Corps Memorial Stadium"
            "Williams-Brice Stadium"; "Acrisure Bounce House"; "Rose Bowl"
            "Mountain America Stadium"; "Peden Stadium"; "Veterans Memorial Stadium (AL)"
            "Joe Aillet Stadium"; "Mackay Stadium"; "M. M. Roberts Stadium"
            "Martin Stadium"; "Canvas Stadium"; "Centennial Bank Stadium"
            "Memorial Stadium (Clemson, SC)"; "Boone Pickens Stadium"; "Casino Del Sol Stadium"
            "Kroger Field"; "Kenan Stadium"; "DKR-Texas Memorial Stadium"
            "UFCU Stadium"; "Camp Randall Stadium"; "Yulman Stadium"
            "University Stadium (NM)"; "Rice-Eccles Stadium" ]
          [ "Kenan Stadium"; "Some Unlisted Park" ]

      // The 2026-11-09 slate that turned verify and live-check red a second time:
      // eleven NBA and NHL arenas (recorded indoor, so nothing to observe) and two
      // grounds the table did not carry, U.S. Bank Stadium and Manadon Sports Hub
      // (FA Cup, "Plymouth v Berkhamsted" on the card). No venue on it was a table row, so
      // "the venue table covers at least one venue on this slate" failed. Both are
      // rows now: U.S. Bank Stadium by the sourcing rule, Manadon Sports Hub by hand,
      // accepted by the owner on 2026-11-11 with its evidence beside it in Venues.fs
      // (docs/CC-CMD-2026-11-09-venue-review-remainder.md, Task 3). Nothing on the
      // slate is exempt: every ground must be a row or a recorded arena, and at least
      // one must be a row. The must-fail is the failure itself: a slate whose only
      // grounds are not rows.
      Verify.check "the grounds on the 2026-11-09 slate include a table row"
          (fun slate ->
              let inTable n = (Venues.tryFind n).IsSome
              let accounted n = inTable n || Venues.isIndoorArena n
              List.forall accounted slate && List.exists inTable slate)
          [ "U.S. Bank Stadium"; "Manadon Sports Hub" ]
          [ "Bell Centre"; "Some Unlisted Park" ]

      // A hand-accepted row has no generated twin to compare against
      // (check:venue-sourced covers the sourced block only), so its content is held
      // here: a fixed roof, Minneapolis's zone, and a point that rounds to the same
      // three decimals as the one the evidence gives. Ford Field is a fixed-roof
      // row too, in Detroit, so the must-fail fails on place and not on roof.
      Verify.check "U.S. Bank Stadium is a fixed-roof row at Minneapolis, in America/Chicago"
          (fun name ->
              match Venues.tryFind name, Weather.coordinates 44.9739 -93.2581 with
              | Some v, Some c ->
                  v.Roof = Weather.Dome
                  && v.Zone = "America/Chicago"
                  && Weather.coordKey v.Where = Weather.coordKey c
              | _ -> false)
          "U.S. Bank Stadium"
          "Ford Field"

      // Manadon Sports Hub is hand-accepted too (Venues.fs, 2026-11-11), so its content
      // is held here for the same reason: an open-air row, in England's zone, at a
      // point that rounds to the same three decimals as the one its evidence gives
      // (the OS postcode directory's PL5 3FD). Anfield is open air in Europe/London as
      // well, so the must-fail fails on place and not on roof or zone.
      Verify.check "Manadon Sports Hub is an open-air row at Plymouth, in Europe/London"
          (fun name ->
              match Venues.tryFind name, Weather.coordinates 50.40913 -4.145326 with
              | Some v, Some c ->
                  v.Roof = Weather.OpenAir
                  && v.Zone = "Europe/London"
                  && Weather.coordKey v.Where = Weather.coordKey c
              | _ -> false)
          "Manadon Sports Hub"
          "Anfield"

      // Task 4's hand rows of 2026-11-12 are held as one table (handRows above): each row must exist
      // with the roof and zone its evidence gives and a point that rounds to the same three
      // decimals (Weather.coordKey keeps three). The must-fail is the same table with one row's zone
      // changed to another country's, so it fails on the zone and not on a missing row. The four
      // entries scripts/mutation-check.mjs holds for these rows break one row in Venues.fs each way.
      Verify.check "the hand rows of 2026-11-12 are held at the roof, zone and point their evidence gives"
          (fun rows ->
              rows
              |> List.forall (fun (name, lat, lon, roof, zone) ->
                  match Venues.tryFind name, Weather.coordinates lat lon with
                  | Some v, Some c ->
                      v.Roof = roof
                      && v.Zone = zone
                      && Weather.coordKey v.Where = Weather.coordKey c
                  | _ -> false))
          handRows
          (handRows
           |> List.map (fun (name, lat, lon, roof, zone) ->
               if name = "Rodney Parade" then (name, lat, lon, roof, "Europe/Paris") else (name, lat, lon, roof, zone)))

      // The archive spells them apart by a full stop and an apostrophe: Exeter's
      // `St James Park` and Newcastle's `St. James' Park`. Both are table rows and
      // they are not the same place (the first run put Exeter's at Newcastle's).
      Verify.check "Exeter's St James Park and Newcastle's St. James' Park are two places"
          (fun (a, b) ->
              match Venues.tryFind a, Venues.tryFind b with
              | Some x, Some y -> Weather.coordKey x.Where <> Weather.coordKey y.Where
              | _ -> false)
          ("St James Park", "St. James' Park")
          ("St James Park", "St James Park")

      Verify.check "no table venue is also recorded as an indoor arena"
          (fun names -> names |> List.forall (fun n -> not (Venues.isIndoorArena n)))
          (Venues.all |> List.map (fun v -> v.Name))
          [ "Fenway Park"; "Bell Centre" ]

      // --- binary frame ingest ------------------------------------------------
      //
      // This block is the suite's consumer of PlayFrame (the other, LaboratorySurface.fs,
      // is checked by the "play frames" block below), and `unused-check` is what
      // enforces that every public binding keeps a reader. Every round trip is against bytes written
      // here through `PlayFrame.Wire`, so no assertion can be satisfied by the
      // reader agreeing with itself.
      //
      // Every counterexample below fails for a reason specific to its property.
      // A shared "obviously wrong" input would make the whole block one
      // assertion written eight times.

      // Truncation is what MemoryMarshal.Cast does SILENTLY: 25 bytes casts to
      // one record and the trailing byte vanishes. 24 is the counterexample
      // because it is the nearest input that really is whole.
      Verify.check "bytes that are not a whole number of records are refused"
          (fun n ->
              match PlayFrame.frame (PlayFrame.Wire.allocateBytes n) with
              | PlayFrame.PartialRecord(len, rem) -> len = n && rem = n % PlayFrame.RecordBytes
              | _ -> false)
          25 24

      Verify.check "an empty payload is NoRecords, not a truncation"
          (fun n ->
              match PlayFrame.frame (PlayFrame.Wire.allocateBytes n) with
              | PlayFrame.NoRecords -> true
              | _ -> false)
          0 24

      // --- play frames (LaboratorySurface.fs) -----------------------------------
      //
      // The Metrics tab's tiles say what the decoder said. Each check below reads the
      // tile TEXT, because that is what a reader sees and a wrong word is the defect.

      Verify.check "a payload that is not whole records is named PARTIAL RECORD with its true length"
          (fun n ->
              match LaboratorySurface.project "x" (PlayFrame.Wire.allocateBytes n) with
              | [ t ] -> t.State = "PARTIAL RECORD" && (t.Lines |> List.exists (fun l -> l.StartsWith(sprintf "%d bytes," n)))
              | _ -> false)
          30 48

      Verify.check "a reserved byte in use is named at the record that holds it"
          (fun (setAt, claimed) ->
              let b = PlayFrame.Wire.allocate 2
              let v = PlayFrame.Wire.viewOver b
              PlayFrame.Wire.putByte v (PlayFrame.Wire.at setAt PlayFrame.Offset.Reserved) 1
              match LaboratorySurface.project "x" b with
              | [ t ] -> t.State = "RESERVED IN USE" && (t.Lines |> List.exists (fun l -> l.EndsWith(sprintf "at record %d" claimed)))
              | _ -> false)
          (1, 1)
          (1, 0)

      Verify.check "only a scoring-flag byte of 2 makes a play a shootout play"
          (fun flag ->
              let b = PlayFrame.Wire.allocate 1
              PlayFrame.Wire.putByte (PlayFrame.Wire.viewOver b) (PlayFrame.Wire.at 0 PlayFrame.Offset.ScoringFlag) flag
              match LaboratorySurface.project "x" b with
              | [ t ] -> t.State = "SHOOTOUT"
              | _ -> false)
          2 1

      // The expected text is written out by hand, so the check does not agree with
      // the tile by computing it the same way. 0.5 and 0.75 are exact in float32.
      Verify.check "WPA is this play's win probability minus the previous play's"
          (fun (prev, cur, expected) ->
              let b = PlayFrame.Wire.allocate 2
              let v = PlayFrame.Wire.viewOver b
              PlayFrame.Wire.putFloat32 v (PlayFrame.Wire.at 0 PlayFrame.Offset.WinProbability) prev
              PlayFrame.Wire.putFloat32 v (PlayFrame.Wire.at 1 PlayFrame.Offset.WinProbability) cur
              match LaboratorySurface.project "x" b with
              | [ _; second ] -> second.Lines |> List.contains expected
              | _ -> false)
          (0.5, 0.75, "WPA +0.250")
          (0.5, 0.75, "WPA -0.250")

      Verify.check "the play after a shootout play has no WPA, and the shootout play has none"
          (fun flagOnFirst ->
              let b = PlayFrame.Wire.allocate 2
              let v = PlayFrame.Wire.viewOver b
              PlayFrame.Wire.putFloat32 v (PlayFrame.Wire.at 0 PlayFrame.Offset.WinProbability) 0.5
              PlayFrame.Wire.putFloat32 v (PlayFrame.Wire.at 1 PlayFrame.Offset.WinProbability) 0.75
              PlayFrame.Wire.putByte v (PlayFrame.Wire.at 0 PlayFrame.Offset.ScoringFlag) flagOnFirst
              match LaboratorySurface.project "x" b with
              | [ first; second ] -> (first.State = "SHOOTOUT") && (second.Lines |> List.contains "WPA n/a")
              | _ -> false)
          2 0

      Verify.check "the exhibit shows each of the six states the decoder names, exactly once"
          (fun states -> List.sort states = List.sort [ "STANDARD"; "SHOOTOUT"; "RESERVED IN USE"; "UNKNOWN LAYOUT"; "PARTIAL RECORD"; "NO RECORDS" ])
          LaboratorySurface.exhibitStates
          (LaboratorySurface.exhibitStates |> List.filter (fun s -> s <> "SHOOTOUT"))

      Verify.check "a whole payload reports the record count it really holds"
          (fun n ->
              match PlayFrame.frame (PlayFrame.Wire.allocate n) with
              | PlayFrame.Records(_, count) -> count = n
              | _ -> false)
          3 0

      // float32 round-trip. 0.5 is exact in float32; 0.1 is NOT, and that is the
      // counterexample — it fails for the real reason, a 24-bit significand,
      // which also records where the precision boundary sits.
      Verify.check "a float32 field round-trips through the wire layout"
          (fun x ->
              let b = PlayFrame.Wire.allocate 1
              let w = PlayFrame.Wire.viewOver b
              PlayFrame.Wire.putFloat32 w (PlayFrame.Wire.at 0 PlayFrame.Offset.WinProbability) x
              match PlayFrame.frame b with
              | PlayFrame.Records(v, _) -> PlayFrame.winProbability v 0 = x
              | _ -> false)
          0.5 0.1

      // Big-endianness, proved from raw bytes rather than from the writer's own
      // flag. 3F 00 00 00 is 0.5 read big-endian and 8.99e-44 read little-endian,
      // so the counterexample is the little-endian interpretation of the very
      // same four bytes — the value a flipped flag would produce.
      Verify.check "the reader is big-endian: 3F 00 00 00 is 0.5, not a denormal"
          (fun expected ->
              let b = PlayFrame.Wire.allocate 1
              let w = PlayFrame.Wire.viewOver b
              let o = PlayFrame.Wire.at 0 PlayFrame.Offset.WinProbability
              PlayFrame.Wire.putByte w o 0x3F
              PlayFrame.Wire.putByte w (o + 1) 0
              PlayFrame.Wire.putByte w (o + 2) 0
              PlayFrame.Wire.putByte w (o + 3) 0
              match PlayFrame.frame b with
              | PlayFrame.Records(v, _) -> PlayFrame.winProbability v 0 = expected
              | _ -> false)
          0.5 8.968310171676393e-44

      // Each field reads its own offset. The counterexample writes to
      // LeverageIndex and expects WinProbability to have changed, which is
      // exactly what an off-by-one in the offset table would produce.
      Verify.check "each field reads its own offset, not its neighbour's"
          (fun (writeField, readField) ->
              let b = PlayFrame.Wire.allocate 1
              let w = PlayFrame.Wire.viewOver b
              PlayFrame.Wire.putFloat32 w (PlayFrame.Wire.at 0 writeField) 7.5
              match PlayFrame.frame b with
              | PlayFrame.Records(v, _) ->
                  (if readField = PlayFrame.Offset.WinProbability then PlayFrame.winProbability v 0
                   elif readField = PlayFrame.Offset.ExpectedPointsAdded then PlayFrame.expectedPointsAdded v 0
                   else PlayFrame.leverageIndex v 0) = 7.5
              | _ -> false)
          (PlayFrame.Offset.LeverageIndex, PlayFrame.Offset.LeverageIndex)
          (PlayFrame.Offset.LeverageIndex, PlayFrame.Offset.WinProbability)

      // A wire byte of 2 is legal on the wire and an INVALID bool instance under
      // MemoryMarshal.Cast, where the CLR may take either branch. Here the byte
      // is the storage and the comparison is explicit, so 2 reads true and 0
      // reads false — every value in 0-255 has exactly one meaning.
      Verify.check "the scoring flag is a byte comparison, so a wire byte of 2 is not undefined"
          (fun flag ->
              let b = PlayFrame.Wire.allocate 1
              let w = PlayFrame.Wire.viewOver b
              PlayFrame.Wire.putByte w (PlayFrame.Wire.at 0 PlayFrame.Offset.ScoringFlag) flag
              match PlayFrame.frame b with
              | PlayFrame.Records(v, _) -> PlayFrame.isScoringPlay v 0
              | _ -> false)
          2 0

      // hi * 2^32 + lo <= 2^53 - 1 with lo at most 2^32 - 1 gives hi <= 2^21 - 1.
      // 2097152 is the first high word that does not survive a double, and it
      // must be REFUSED rather than silently rounded.
      Verify.check "an id past 2^53 is flagged rather than silently rounded"
          (fun hi ->
              let b = PlayFrame.Wire.allocate 1
              let w = PlayFrame.Wire.viewOver b
              let o = PlayFrame.Wire.at 0 PlayFrame.Offset.PlayId
              PlayFrame.Wire.putUint32 w o hi
              PlayFrame.Wire.putUint32 w (o + 4) 4294967295.0
              match PlayFrame.frame b with
              | PlayFrame.Records(v, _) -> PlayFrame.playIdIsExact v 0
              | _ -> false)
          2097151.0 2097152.0

      // The producer, round-tripped against the reader. Until this check the
      // suite exercised fields one at a time through hand-placed bytes; this
      // drives `Wire.encode` — the actual producer surface — and reads every
      // field of every record back. A stride error that the single-record
      // checks cannot see (record 2 landing at the wrong offset) fails here.
      Verify.check "a frame the producer encoded reads back exactly, every field"
          (fun (plays: PlayFrame.Wire.Outgoing list) ->
              match PlayFrame.frame (PlayFrame.Wire.encode plays) with
              | PlayFrame.Records(v, count) when count = List.length plays ->
                  plays
                  |> List.mapi (fun i p ->
                      PlayFrame.playId v i = p.PlayId
                      && PlayFrame.winProbability v i = (match p.WinProbability with Some x -> x | None -> nan)
                      && PlayFrame.expectedPointsAdded v i = p.ExpectedPointsAdded
                      && PlayFrame.leverageIndex v i = (match p.LeverageIndex with Some x -> x | None -> nan)
                      && PlayFrame.isScoringPlay v i = p.IsScoringPlay)
                  |> List.forall id
              | _ -> false)
          // Three records, so a stride error has somewhere to show. Values exact
          // in float32 and distinct per field, so a field reading its neighbour
          // fails rather than coincidentally matching.
          [ { PlayId = 4242.0; WinProbability = Some 0.5; ExpectedPointsAdded = 2.0
              LeverageIndex = Some 1.5; IsScoringPlay = true }
            { PlayId = 4243.0; WinProbability = Some -3.25; ExpectedPointsAdded = -0.75
              LeverageIndex = Some 0.25; IsScoringPlay = false }
            { PlayId = 4244.0; WinProbability = Some 1.0; ExpectedPointsAdded = 0.0
              LeverageIndex = Some 8.0; IsScoringPlay = true } ]
          // The counterexample is a value float32 cannot hold. It fails on
          // precision, not on plumbing — the plumbing is what the case above
          // proves, and a counterexample that broke both would prove neither.
          [ { PlayId = 1.0; WinProbability = Some 0.1; ExpectedPointsAdded = 0.0
              LeverageIndex = Some 0.0; IsScoringPlay = false } ]

      // Absence, and its mirror. Two checks because one alone proves half of it:
      // "absent reads as absent" is satisfiable by a reader that calls
      // everything absent, and "zero reads as a value" by one that calls
      // everything present. Each is the other's counterexample.
      //
      // This matters because the layout asks for two fields nothing in FIELD
      // produces. The ESPN NFL play the EPA path reads carries no win
      // probability and no leverage index — verified live, field-relay-nba
      // outbox/nfl-epa-shape-probe-20260815T013003Z.log, 14/14. Writing 0.0
      // there would put a value whose name and measurement disagree into the
      // wire format itself.
      Verify.check "an absent optional field reads as absent, never as zero"
          (fun (wp: float option) ->
              let b = PlayFrame.Wire.encode
                        [ { PlayId = 1.0; WinProbability = wp; ExpectedPointsAdded = 1.0
                            LeverageIndex = None; IsScoringPlay = false } ]
              match PlayFrame.frame b with
              | PlayFrame.Records(v, _) -> not (PlayFrame.isPresent (PlayFrame.winProbability v 0))
              | _ -> false)
          None (Some 0.0)

      Verify.check "...and a measured zero is a value, not an absence"
          (fun (wp: float option) ->
              let b = PlayFrame.Wire.encode
                        [ { PlayId = 1.0; WinProbability = wp; ExpectedPointsAdded = 1.0
                            LeverageIndex = None; IsScoringPlay = false } ]
              match PlayFrame.frame b with
              | PlayFrame.Records(v, _) ->
                  PlayFrame.isPresent (PlayFrame.winProbability v 0)
                  && PlayFrame.winProbability v 0 = 0.0
              | _ -> false)
          (Some 0.0) None

      // The layout says which layout it is.
      //
      // These two are the reason the version exists. Without them a reader given
      // a future record does not fail — it reads the old offsets out of new
      // bytes and returns numbers, which is the worst outcome a binary format
      // has and the one JSON cannot produce.
      Verify.check "a record declaring an unknown layout is refused, and names the version"
          (fun (version: int) ->
              let b = PlayFrame.Wire.encode
                        [ { PlayId = 1.0; WinProbability = None; ExpectedPointsAdded = 1.0
                            LeverageIndex = None; IsScoringPlay = false } ]
              PlayFrame.Wire.putByte (PlayFrame.Wire.viewOver b)
                  (PlayFrame.Wire.at 0 PlayFrame.Offset.FormatVersion) version
              match PlayFrame.frame b with
              | PlayFrame.UnknownLayout(found, at) -> found = version && at = 0
              | _ -> false)
          // 2 is a layout from the future; 1 is this one and must read normally.
          2 PlayFrame.FormatVersion

      Verify.check "a reserved byte in use is refused separately from a version bump"
          (fun (reserved: int) ->
              let b = PlayFrame.Wire.encode
                        [ { PlayId = 1.0; WinProbability = None; ExpectedPointsAdded = 1.0
                            LeverageIndex = None; IsScoringPlay = false } ]
              PlayFrame.Wire.putByte (PlayFrame.Wire.viewOver b)
                  (PlayFrame.Wire.at 0 PlayFrame.Offset.Reserved) reserved
              match PlayFrame.frame b with
              | PlayFrame.ReservedInUse at -> at = 0
              | _ -> false)
          // A writer that used byte 22 knew about a field this reader does not;
          // zero is the counterexample and must still read as Records.
          1 0

      // Not the first record. A sampled check is one that passes on the bytes it
      // did not look at, so the guarantee has to be total or it is decoration.
      //
      // The counterexample is where the FIRST attempt at this check went wrong:
      // it corrupted record `n` and asserted the refusal named record `n`, with
      // 0 as the counterexample — and corrupting record 0 is detected too, so
      // the harness reported NO TEETH. Correctly: nothing about a record INDEX
      // can be a counterexample here. The counterexample has to be a wrong
      // ANSWER, so the input carries both the record corrupted and the record
      // the refusal is expected to name.
      Verify.check "the version is checked on every record, not just the first"
          (fun (corruptAt: int, expectAt: int) ->
              let one : PlayFrame.Wire.Outgoing =
                  { PlayId = 1.0; WinProbability = None; ExpectedPointsAdded = 1.0
                    LeverageIndex = None; IsScoringPlay = false }
              let b = PlayFrame.Wire.encode [ one; one; one ]
              PlayFrame.Wire.putByte (PlayFrame.Wire.viewOver b)
                  (PlayFrame.Wire.at corruptAt PlayFrame.Offset.FormatVersion) 9
              match PlayFrame.frame b with
              | PlayFrame.UnknownLayout(9, at) -> at = expectAt
              | _ -> false)
          // Corrupt the LAST record and expect it named there: a first-record-
          // only reader returns `Records` and never gets here at all.
          (2, 2)
          // Corrupt the last record and expect record 0 named: true only for a
          // reader that reports a fixed location instead of the one it found.
          (2, 0)

      // The empty state that means four things. Playground throws to avoid it;
      // a throw is swallowable and production's six undefined functions are what
      // swallowing looks like.
      Verify.check "an outage is EveryFetchFailed, not an empty slate"
          (fun (eligible, readings) ->
              Weather.slateWeather eligible readings [] = Weather.EveryFetchFailed(eligible, []))
          ([ "Fenway Park" ], [])
          ([], [])

      // The reasons survive the total failure. Until 2026-08-27 this case
      // carried the venue NAMES alone, so "all 13 requests failed", "all 13
      // were refused with HTTP 429" and "all 13 could not reach the host" were
      // one value. verify 159 hit exactly this and could report only the count,
      // which is why WHICH of the three it was is still unknown.
      Verify.check "a total failure carries what each request reported"
          (fun (eligible, failed) ->
              match Weather.slateWeather eligible [] failed with
              | Weather.EveryFetchFailed(_, why) -> why = failed && not (List.isEmpty why)
              | _ -> false)
          ([ "Fenway Park" ], [ "Fenway Park: HTTP 429" ])
          ([ "Fenway Park" ], [])

      Verify.check "a slate with no locatable venue says so separately"
          (fun (eligible, readings) -> Weather.slateWeather eligible readings [] = Weather.NoVenuesWithCoordinates)
          ([], [])
          ([ "Fenway Park" ], [])

      // The verdict line ranks open venues only, because a covered venue's
      // location weather is not necessarily what the game experiences.
      Verify.check "the warmest venue is never a covered one"
          (fun venues ->
              match Weather.extremes venues with
              | Some(warmest, _) -> Weather.roofState warmest.Roof = Weather.PlayedInTheOpen
              | None -> false)
          [ venue "Tropicana Field" Weather.Dome 99.0; venue "Fenway Park" Weather.OpenAir 70.0 ]
          [ venue "Tropicana Field" Weather.Dome 99.0 ]

      // Wraparound at 360 is where a chain of range comparisons loses a case.
      Verify.check "the compass wraps rather than falling off the end"
          (fun (degrees, expected) -> Weather.compass degrees = expected)
          (350, "N")
          (350, "NW")

      // The cache takes an instant rather than reading one, so this is an
      // assertion about the TTL and not about when the suite ran.
      Verify.check "a reading older than the TTL is not served"
          (fun (storedAt, askedAt) ->
              let key =
                  Weather.coordKey (match Weather.coordinates 40.0 -80.0 with
                                    | Some c -> c
                                    | None -> failwith "fixture")
              let c = Weather.put key storedAt (reading 70.0 5.0 0.0 0.0) Weather.emptyCache
              (Weather.tryGet key askedAt c).IsNone)
          (0.0, Weather.CACHE_TTL_MS + 1.0)
          (0.0, Weather.CACHE_TTL_MS - 1.0)

      // The card chip. Short by design — the card already carries six lines —
      // and the roof caveat must NOT be in it, because a caveat trimmed to fit
      // is the display walking past the honest limit.
      Verify.check "a dry card chip is temperature only"
          (fun (roof, expected) ->
              Weather.cardChip { Weather.Venue = "Fenway Park"
                                 Weather.Where = (match Weather.coordinates 42.3467 -71.0972 with
                                                  | Some c -> c
                                                  | None -> failwith "fixture")
                                 Weather.Roof = roof
                                 Weather.Reading = reading 72.0 5.0 0.0 0.0 } = expected)
          (Weather.OpenAir, "72°F")
          (Weather.OpenAir, "72°F · rain")

      Verify.check "a snowy chip says snow, not rain"
          (fun (total, rain) ->
              let vw = { Weather.Venue = "Wrigley Field"
                         Weather.Where = (match Weather.coordinates 41.9484 -87.6553 with
                                          | Some c -> c
                                          | None -> failwith "fixture")
                         Weather.Roof = Weather.OpenAir
                         Weather.Reading = reading 28.0 12.0 total rain }
              (Weather.cardChip vw).Contains "snow")
          (2.0, 0.0)
          (2.0, 2.0)

      // The caveat rides with the chip and is never dropped.
      Verify.check "a retractable venue's chip title says the roof is unknown"
          (fun roof ->
              let vw = { Weather.Venue = "Rogers Centre"
                         Weather.Where = (match Weather.coordinates 43.6414 -79.3894 with
                                          | Some c -> c
                                          | None -> failwith "fixture")
                         Weather.Roof = roof
                         Weather.Reading = reading 70.0 5.0 0.0 0.0 }
              (Weather.cardChipTitle vw).Contains "not known whether it was closed")
          Weather.Retractable
          Weather.OpenAir

      Verify.check "the venue table parses every entry"
          (fun expected -> fst (Venues.venueTableIsSound ()) = expected)
          Venues.count
          (Venues.count - 1)

      // --- the decoder and the URL ---------------------------------------
      //
      // TRANSCRIBED, not captured: this sandbox's egress blocks
      // api.open-meteo.com — the same reason playground verified CORS from a
      // GitHub Actions runner rather than from here. The field names and units
      // come from FIELD's May 9 2026 integration log, which records the exact
      // request FIELD makes. Meeting the real service is a runner's job and is
      // not claimed here.
      Verify.check "a real-shaped current block decodes"
          (fun json ->
              match Weather.decodeReading json with
              | Ok r -> abs (float r.Temperature - 72.4) < 0.001 && r.WindFrom = Some 210
              | Error _ -> false)
          """{"current":{"time":"2026-08-11T17:00","temperature_2m":72.4,"apparent_temperature":74.1,"precipitation":0.0,"rain":0.0,"wind_speed_10m":8.1,"wind_direction_10m":210,"wind_gusts_10m":14.3}}"""
          """{"current":{"time":"2026-08-11T17:00","apparent_temperature":74.1}}"""

      // A payload where rain exceeds total precipitation is a decode FAILURE,
      // not a reading that renders confidently and wrongly. The must-fail is the
      // same payload made valid, so this cannot pass by rejecting everything.
      Verify.check "an impossible reading is refused by the decoder"
          (fun json -> (Weather.decodeReading json) |> Result.isError)
          """{"current":{"temperature_2m":40.0,"precipitation":0.5,"rain":9.9,"wind_speed_10m":4.0}}"""
          """{"current":{"temperature_2m":40.0,"precipitation":9.9,"rain":0.5,"wind_speed_10m":4.0}}"""

      // The URL carries the unit parameters that the measures downstream assume.
      // Changing `fahrenheit` here without changing `degF` is the drift this
      // check exists to make loud — the must-fail is the metric request, which
      // returns numbers that are still numbers and mean something else.
      Verify.check "the request asks for the units the types assume"
          (fun (c, wanted: string) -> (Weather.forecastUrl c).Contains(wanted))
          ((match Weather.coordinates 42.3467 -71.0972 with
            | Some c -> c
            | None -> failwith "fixture"), "temperature_unit=fahrenheit")
          ((match Weather.coordinates 42.3467 -71.0972 with
            | Some c -> c
            | None -> failwith "fixture"), "temperature_unit=celsius") ]

// ---------------------------------------------------------------------------
// The Stats tab. Counterexamples are production's live bugs, quoted in
// docs/STATS-PROOF.md and visible in the screenshot that prompted this build.
// ---------------------------------------------------------------------------

let private stats () =
    [ // THE headline bug. "Tied — anyone's game" on all seven pre-game cards,
      // beneath the records, reading as a verdict on them: a 47-73 team called
      // even with a 73-46 team.
      Verify.check "a scheduled game has no margin at all — not a margin of zero"
          (fun state -> (Stats.liveMargin state).IsNone)
          Scheduled
          (InProgress(0, 0))

      // A finished game is refused too. Production's guard excluded `post` and
      // forgot `pre`; a list of states to exclude is maintained by hand.
      Verify.check "a finished game is refused as well, not just a scheduled one"
          (fun state -> (Stats.liveMargin state).IsNone)
          (Final(4, 2, false))
          (InProgress(4, 2))

      // ...and the affirmative direction, or "always None" would satisfy both.
      Verify.check "a game in progress DOES yield a margin"
          (fun state -> (Stats.liveMargin state).IsSome)
          (InProgress(4, 2))
          Scheduled

      // docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 3. The line's words are runs and innings; a soccer match in
      // progress must not carry one, and a baseball game in progress must keep it, or "always None" satisfies the first.
      Verify.check "a soccer match in progress has no comeback line: its words are about runs and innings"
          (fun sport -> (Stats.comebackMargin sport (InProgress(1, 0))).IsNone)
          Sport.EPL
          Sport.MLB

      Verify.check "a baseball game in progress keeps its comeback line"
          (fun sport -> (Stats.comebackMargin sport (InProgress(4, 2))).IsSome)
          Sport.MLB
          Sport.EPL

      // The sentence itself is true exactly when it is reachable.
      Verify.check "a real 0-0 in progress is genuinely tied"
          (fun state ->
              match Stats.liveMargin state with
              | Some m -> Stats.comebackText m = "Tied — anyone's game"
              | None -> false)
          (InProgress(0, 0))
          (InProgress(4, 2))

      // ADDED 2026-11-28 from field-tonight: flipping `marginOf` to `trailer - leader` passed every row, because the only margin read through
      // `comebackText` is zero, which a sign flip leaves unchanged.
      Verify.check "the comeback line reads the size of the gap: a 3-run lead reads 3-run gap"
          (fun (state, expected: string) ->
              match Stats.liveMargin state with
              | Some m -> Stats.comebackText m = expected
              | None -> false)
          (InProgress(4, 1), "3-run gap")
          (InProgress(4, 1), "Within 3 — live")

      Verify.check "a one-run game is Within 1, whichever side leads, and a ten-run gap is not called Within 10"
          (fun (state, expected: string) ->
              match Stats.liveMargin state with
              | Some m -> Stats.comebackText m = expected
              | None -> false)
          (InProgress(2, 3), "Within 1 — live")
          (InProgress(2, 12), "Within 10 — live")

      // The second bug, visible in the screenshot without reading any source:
      // header "Orioles @ Twins", and anything listing both sides beneath it
      // must lead with the same team.
      Verify.check "the sides lead with the same team as the header"
          (fun (sport, expectedFirst: string) ->
              let r = { Stats.Sport = sport; Stats.Home = "Twins"; Stats.Away = "Orioles"; Stats.Rows = [] }
              (match Stats.sidesInHeaderOrder r with Contest(f, _) -> f | Event _ -> "") = expectedFirst
              && (Stats.headerText r).StartsWith expectedFirst)
          (Sport.MLB, "Orioles")
          (Sport.MLB, "Twins")

      // AFL reads home first, so the same function must flip. Without this a
      // hardcoded "away first" would satisfy the check above.
      Verify.check "...and flips for a sport that reads home first"
          (fun (sport, expectedFirst: string) ->
              let r = { Stats.Sport = sport; Stats.Home = "Sydney"; Stats.Away = "Collingwood"; Stats.Rows = [] }
              (match Stats.sidesInHeaderOrder r with Contest(f, _) -> f | Event _ -> "") = expectedFirst)
          (Sport.AFL, "Sydney")
          (Sport.AFL, "Collingwood")

      // Every row carries a label and a value. There is no unresolved case to
      // render, which is the point of the rewrite.
      Verify.check "a venue row names the venue and its cover"
          (fun (roof, expected: string) ->
              (Stats.rowValue (Stats.VenueRow("Rogers Centre", roof))).EndsWith expected)
          (Weather.Retractable, "retractable roof")
          (Weather.Retractable, "open air")

      // Written first as "every row kind has a non-empty label", which the
      // harness returned NO TEETH for — correctly. `rowLabel` is derived from
      // the case, so it can never be empty and the property is true of
      // anything. The claim with content is that the five kinds are told apart:
      // two rows sharing a label is a card where the reader cannot tell which
      // is which.
      Verify.check "each row kind carries its own distinct label"
          (fun (rows, expected) ->
              (rows |> List.map Stats.rowLabel |> List.distinct |> List.length) = expected)
          ([ Stats.VenueRow("Fenway Park", Weather.OpenAir); Stats.MarketRow "x"
             Stats.DramaRow "y"; Stats.BroadcastRow "z"; Stats.OvertimeRow "w" ], 5)
          ([ Stats.VenueRow("Fenway Park", Weather.OpenAir); Stats.MarketRow "x"
             Stats.DramaRow "y"; Stats.BroadcastRow "z"; Stats.OvertimeRow "w" ], 4)

      // --- production's tables, carried ------------------------------------
      //
      // Each of these names a value cross-checked against a live production
      // render before it was imported, so a failure here means the import
      // drifted from what the page shows — not that a threshold was retuned.

      // The zero case is real and is the one a naive format gets wrong.
      // loanDepot park is exactly league average for runs, and production
      // renders "0% runs"; `sprintf "%+d"` would render "+0%".
      //
      // EXACT, not `Contains`. The first version asked whether the row
      // contained "0% runs" and the mutation that renders "+0% runs" SURVIVED
      // it — because "+0% runs" contains "0% runs". That is the same substring
      // trap production's own CC-CMD names in its `teamNick()` matching, and I
      // walked into it in the check written to catch it.
      Verify.check "a park exactly at league average reads 0%, not +0%"
          (fun (venue: string, expected: string) ->
              match Scouting.tryParkByVenue venue with
              | Some f -> Stats.rowValue (Stats.ParkRow f) = expected
              | None -> false)
          ("loanDepot park", "loanDepot park · 0% runs · -2% HR")
          ("loanDepot park", "loanDepot park · +0% runs · -2% HR")

      // ADR-002 PROHIBITED #3. The composite index is 128 for Coors; the
      // reader is shown +28%. `Runs` is private, so the prohibited render is
      // not merely avoided here — outside Scouting.fs it is FS1093.
      Verify.check "the park row shows the deviation, never the raw index"
          (fun (venue: string, raw: string) ->
              match Scouting.tryParkByVenue venue with
              | Some f ->
                  let text = Stats.rowValue (Stats.ParkRow f)
                  text.Contains "+28% runs" && not (text.Contains raw)
              | None -> false)
          ("Coors Field", "128")
          ("Coors Field", "+28")

      // The badge is a function of the tier, so the two cannot disagree.
      // Production keeps `badgeClass` as its own field beside `tier`.
      Verify.check "the park badge follows the tier it is derived from"
          (fun (venue: string) ->
              match Scouting.tryParkByVenue venue with
              | Some f -> Scouting.parkBadge f = Some "Pitcher's Park"
              | None -> false)
          "Petco Park"
          "Yankee Stadium"

      // Rule 1, as a type. A venue with no published factor yields no row —
      // not a neutral one.
      Verify.check "a venue with no published factor yields no park row at all"
          (fun (venue: string) -> (Scouting.tryParkByVenue venue).IsNone)
          "Sahlen Field"
          "Fenway Park"

      // `tryParkByVenue` is only unambiguous while the labels are unique, and
      // nothing else would notice two parks sharing one.
      Verify.check "no two parks share a venue label"
          (fun (parks: Scouting.ParkFactor list) ->
              (parks |> List.map Scouting.venueOf |> List.distinct |> List.length) = parks.Length)
          Scouting.parkFactors
          (List.head Scouting.parkFactors :: Scouting.parkFactors)

      // The rate is COMPUTED from the counts. Production stores it as a third
      // field beside them, where it can drift; verified across all 51 imported
      // umpires that it never had.
      Verify.check "an umpire's overturn rate comes from their own counts"
          (fun (lastName: string) ->
              match Scouting.tryUmpire lastName with
              | Some r -> (Stats.rowValue (Stats.UmpireRow("Jimenez", Some r))).Contains "50% overturns"
              | None -> false)
          "jimenez"
          "parra"

      // --- the venue vocabularies disagree, and that used to lose rows -----
      //
      // This is the check whose absence set a confidence docking. The park
      // lookup was verified on TWO venues out of thirty — both from the one
      // capture in this repo — while a confirmed counterexample sat in a
      // production fixture already read: statsapi calls Camden Yards "Oriole
      // Park at Camden Yards", and an exact match against the park table's
      // label would have silently dropped Baltimore's PARK row.
      Verify.check "the statsapi name for a park resolves to that park"
          (fun (venue: string) ->
              match Scouting.tryParkByVenue venue with
              | Some f -> Scouting.venueOf f = "Camden Yards"
              | None -> false)
          "Oriole Park at Camden Yards"
          "Oriole Park at Wrigley Field"

      // Production's venue map still carries the pre-rename name, which is
      // exactly why the pre-rename name has to resolve.
      Verify.check "a renamed park resolves under its former name"
          (fun (venue: string) ->
              match Scouting.tryParkByVenue venue with
              | Some f -> Scouting.venueOf f = "Rate Field"
              | None -> false)
          "Guaranteed Rate Field"
          "Rate Stadium"

      // One character apart, and no rule short of an explicit statement should
      // be trusted to bridge it.
      Verify.check "a park whose map entry is pluralised still resolves"
          (fun (venue: string) ->
              (Scouting.tryParkByVenue venue).IsSome)
          "Angels Stadium"
          "Angel Field"

      // The city-suffixed form, which is most of the imported variants.
      Verify.check "the city-suffixed form of a venue resolves to the same park"
          (fun (a: string, b: string) ->
              Scouting.tryParkByVenue a = Scouting.tryParkByVenue b)
          ("Oracle Park", "Oracle Park, San Francisco")
          ("Oracle Park", "Petco Park, San Diego")

      // EXACT, never a prefix or a contains. The whole alias table exists so
      // that resolution never has to be similar to anything — a name that
      // merely contains a known one must NOT resolve, or the table has bought
      // nothing over the substring matching it replaced.
      Verify.check "a name that merely contains a known venue does not resolve"
          (fun (venue: string) -> (Scouting.tryParkByVenue venue).IsNone)
          "Old Yankee Stadium Site"
          "Yankee Stadium"

      // Written first as "no venue name resolves to two different parks", which
      // the harness returned NO TEETH for — correctly, and it is the better
      // catch of the two. `tryParkByVenue` returns an OPTION, so resolving to
      // two parks is not merely false, it is unrepresentable. The claim was
      // guaranteed by the return type and therefore said nothing, and the
      // empty-list counterexample passed vacuously through `List.forall` on top
      // of that. Six of these now, all found by the harness rather than by me.
      //
      // The claim with content is that each alias lands on the park it names —
      // an alias pointing at the WRONG park is the failure that would put one
      // stadium's run factor on another stadium's game.
      Verify.check "every alias lands on the park it names"
          (fun (pairs: (string * string) list) ->
              pairs
              |> List.forall (fun (alias, expected) ->
                  match Scouting.tryParkByVenue alias with
                  | Some f -> Scouting.venueOf f = expected
                  | None -> false))
          [ "Oriole Park at Camden Yards", "Camden Yards"
            "Oriole Park, Baltimore", "Camden Yards"
            "Guaranteed Rate Field", "Rate Field"
            "Angels Stadium", "Angel Stadium"
            "Oracle Park, San Francisco", "Oracle Park"
            "Progressive Field, Cleveland", "Progressive Field" ]
          [ "Oriole Park at Camden Yards", "Camden Yards"
            "Guaranteed Rate Field", "Wrigley Field" ]

      // --- pitchers and records, from the real statsapi capture -------------
      //
      // `data/statsapi-schedule-2026-06-29.json` is production's own recorded
      // response, verified BYTE-IDENTICAL against the upstream blob sha
      // (aba791bd…) rather than trusted as transcribed. Every value below is
      // that file's, not one I chose.

      Verify.check "a record renders as W–L"
          (fun (json: string) ->
              match Schedule.decodeSchedule json with
              | Ok [ g ] -> Schedule.recordText (Schedule.recordOf (Schedule.homeOf g)) = "39–46"
              | _ -> false)
          (Fixtures.statsapiSchedule ())
          ((Fixtures.statsapiSchedule ()).Replace("\"wins\": 39", "\"wins\": 40"))

      // The nested wire shape. A decoder proven only against the flattened
      // fixture would pass everything here and fail on the first live call.
      Verify.check "the live dates[].games envelope decodes to the same thing"
          (fun (json: string) ->
              Schedule.decodeSchedule json = Schedule.decodeSchedule (Fixtures.statsapiSchedule ()))
          (Fixtures.statsapiNested ())
          (Fixtures.statsapiNestedAltered ())

      // Production's Gap 2, which cannot be expressed here: `if (hT && aT)`
      // drops BOTH records when one nickname fails to match. The record is a
      // required field of a side, so a side that decodes has one.
      //
      // The counterexample removes the WHOLE `leagueRecord`, not a field inside
      // it. Written first as `.Replace("\"losses\": 46,", "")`, which exercises
      // the record decoder's own strictness and says nothing about whether the
      // field is required — so `record-becomes-optional` SURVIVED it. A
      // counterexample has to remove the thing the claim is about.
      Verify.check "a side with no record does not decode at all"
          (fun (json: string) -> (Schedule.decodeSchedule json).IsOk)
          (Fixtures.statsapiSchedule ())
          ((Fixtures.statsapiSchedule ()).Replace(
              "\"leagueRecord\": { \"wins\": 39, \"losses\": 46, \"ties\": 0, \"pct\": \".459\" },", ""))

      // And the field inside it, which is a different claim and needs its own
      // input: a record missing a number must not decode as a record.
      Verify.check "a record missing one of its numbers does not decode"
          (fun (json: string) -> (Schedule.decodeSchedule json).IsOk)
          (Fixtures.statsapiSchedule ())
          ((Fixtures.statsapiSchedule ()).Replace("\"losses\": 46,", ""))

      // A blank name would render as a labelled row with nothing in it —
      // indistinguishable from a real pitcher to a reader.
      Verify.check "an empty pitcher name is refused, not rendered blank"
          (fun (json: string) -> (Schedule.decodeSchedule json).IsOk)
          (Fixtures.statsapiSchedule ())
          ((Fixtures.statsapiSchedule ()).Replace("\"fullName\": \"Shane Baz\"", "\"fullName\": \"   \""))

      // The join. statsapi says "Oriole Park at Camden Yards" and the slate
      // says something else entirely; both go through the alias table.
      Verify.check "a game is found by the venue name the OTHER payload uses"
          (fun (venue: string) ->
              match Schedule.decodeSchedule (Fixtures.statsapiSchedule ()) with
              | Ok games ->
                  match Schedule.tryFindAtVenue venue games with
                  | Some g -> Schedule.teamOf (Schedule.homeOf g) = "Baltimore Orioles"
                  | None -> false
              | Error _ -> false)
          "Camden Yards"
          "Fenway Park"

      // A bare name is production's real output for an unrated umpire, and a
      // complete answer rather than a missing one.
      Verify.check "an unrated umpire renders as a bare name"
          (fun (rating: Scouting.UmpireRating option) ->
              Stats.rowValue (Stats.UmpireRow("Márquez", rating)) = "Márquez")
          None
          (Scouting.tryUmpire "jimenez") ]

// ---------------------------------------------------------------------------
// The URL grammar for view state. Every MustFail here is the answer a
// REBUILT query gives — the obvious implementation, `sprintf "?date=%s&tab=%s"`,
// which is correct on the case you are looking at and wrong on the four you
// are not.
// ---------------------------------------------------------------------------

let private route () =
    let rewrites (search, slug, expected) = Route.withTab search slug = expected

    [ Verify.check "a tab is appended and the date survives"
          rewrites
          ("?date=2026-08-29", "briefs", "?date=2026-08-29&tab=briefs")
          ("?date=2026-08-29", "briefs", "?tab=briefs")

      // Appending unconditionally leaves ?tab=stats&tab=briefs, and which one
      // wins is then a question about the reader's browser.
      Verify.check "switching surfaces REPLACES the tab, never appends a second"
          rewrites
          ("?date=2026-08-29&tab=stats", "briefs", "?date=2026-08-29&tab=briefs")
          ("?date=2026-08-29&tab=stats", "briefs", "?date=2026-08-29&tab=stats&tab=briefs")

      Verify.check "the default surface is omitted, so one link has one spelling"
          rewrites
          ("?date=2026-08-29&tab=briefs", "scoreboard", "?date=2026-08-29")
          ("?date=2026-08-29&tab=briefs", "scoreboard", "?date=2026-08-29&tab=scoreboard")

      // THE ONE THAT MATTERS MOST. A bare load means "today". Stamping today's
      // date in on a tab click pins a shared link to this calendar day, so
      // opening it tomorrow shows yesterday under a link that promised today.
      Verify.check "a bare url does NOT acquire a date from a tab click"
          rewrites
          ("", "briefs", "?tab=briefs")
          ("", "briefs", "?date=2026-09-01&tab=briefs")

      // `data=` pins the page to a committed capture and disables the date nav.
      // A rebuilt query drops it, and the page silently unpins on reload.
      Verify.check "pinning to a committed capture survives a tab click"
          rewrites
          ("?data=games-2026-08-09", "stats", "?data=games-2026-08-09&tab=stats")
          ("?data=games-2026-08-09", "stats", "?tab=stats")

      Verify.check "simulate survives too"
          rewrites
          ("?date=2026-08-29&simulate=1", "pickem", "?date=2026-08-29&simulate=1&tab=pickem")
          ("?date=2026-08-29&simulate=1", "pickem", "?date=2026-08-29&tab=pickem")

      // An empty url argument to replaceState resolves to the CURRENT url, so
      // returning "?" here would leave the parameter in place — the one case
      // this function exists for, failing in the way that looks like nothing.
      Verify.check "clearing the last parameter yields an empty query, not \"?\""
          rewrites
          ("?tab=briefs", "scoreboard", "")
          ("?tab=briefs", "scoreboard", "?")

      Verify.check "a url with no tab reads as the default surface"
          (fun (search, expected) -> Route.tabOf search = expected)
          ("?date=2026-08-29", "scoreboard")
          ("?date=2026-08-29", "briefs")

      Verify.check "a url with a tab reads as that surface"
          (fun (search, expected) -> Route.tabOf search = expected)
          ("?date=2026-08-29&tab=briefs", "briefs")
          ("?date=2026-08-29&tab=briefs", "scoreboard")

      Verify.check "the slug and the element id round-trip"
          (fun (tabId: string) -> Route.tabIdOf (Route.slugOf tabId) = tabId)
          "tab-scoreboard"
          "briefs" ]

// ---------------------------------------------------------------------------
// Team tints. Every MustFail here is the RAW BRAND HEX — the thing that was
// asked for, and the thing measurement rejected: thirteen of fifteen real club
// colours fail AA on this ground and seven fail even the 3.0 floor this palette
// already enforces. A check whose counterexample is "just use the team's colour"
// cannot go green on a build that quietly does.
// ---------------------------------------------------------------------------

let private teamTints () =
    let tint hex = Option.get (Palette.teamTint hex)
    // AGAINST THE CARD, not the page. Team names sit inside `.desk-card`, so
    // `bg` is the one surface they are never on — and a suite measuring `bg`
    // agreed with a bug a rendered check then caught at 4.35.
    let clears (hex: string) = Palette.contrastWithCard (tint hex) >= Palette.TEAM_TINT_CONTRAST

    [ // Navy on near-black is the ordinary case in American sport. 1.32 raw.
      Verify.check "the tint clears AA ON THE CARD, which is where it renders"
          (fun (hex, wantClear) ->
              (Palette.contrastWithCard (tint hex) >= Palette.TEAM_TINT_CONTRAST) = wantClear)
          ("#134a8e", true)
          ("#134a8e", false)

      Verify.check "the derived tint clears AA where the brand hex does not"
          (fun (hex, wantClear) -> clears hex = wantClear)
          ("#132448", true)
          ("#132448", false)

      // Black has no hue to preserve, and inventing one would be inventing data.
      Verify.check "a black club colour becomes GREY, not an invented hue"
          (fun (hex, wantSat) -> Palette.saturationOf (tint hex) = wantSat)
          ("#000000", 0.0)
          ("#000000", 0.5)

      Verify.check "THE HUE SURVIVES — that is the whole justification"
          (fun (hex, wantHue) -> abs (Palette.hueOf (tint hex) - wantHue) < 2.0)
          ("#005A9C", 205.0)
          ("#005A9C", 20.0)

      // The cap is the least saturated CHROMATIC semantic, computed from the
      // registry. A tint at full brand saturation would compete with colour that
      // carries meaning, which is the larger hazard than legibility.
      // ONE QUANTISATION STEP OF TOLERANCE, and that number is 1/255 rather than
      // a widened guess. The cap is applied in HSL and the result is then
      // rounded to a hex; reading the saturation back off that hex returns a
      // value up to one 8-bit step away. #CE1141 measured 0.0013 over, which is
      // a third of a step. A tighter tolerance would fail on rounding; a looser
      // one would stop catching a real breach of the cap.
      Verify.check "a fully saturated brand colour is capped, not passed through"
          (fun (hex, wantCapped) ->
              (Palette.saturationOf (tint hex) <= Palette.teamTintSaturationCap + (1.0 / 255.0)) = wantCapped)
          ("#CE1141", true)
          ("#CE1141", false)

      // Already legible, so nothing to do. A derivation that moves every colour
      // would be a filter, not a repair.
      Verify.check "a club colour that already clears AA is left alone"
          (fun (hex, wantSame) -> (Palette.cssValue (tint hex) = hex) = wantSame)
          ("#5d9741", true)
          ("#5d9741", false)

      // None is a third state. A default tint would put a colour on the page
      // that no source supplied.
      // PAIRWISE, which is the whole reason a club no longer drops globally.
      Verify.check "two clubs in the same white cannot be told apart"
          (fun (a, b) -> Palette.distinguishable (tint a) (tint b))
          ("#ffffff", "#a50044")
          ("#ffffff", "#ffffff")

      Verify.check "TWO REDS ARE AS BAD AS ONE RED — a distance, not an equality"
          (fun (a, b) -> Palette.distinguishable (tint a) (tint b))
          ("#007A33", "#CE1141")
          ("#f42727", "#e31837")

      // Derived from the registry: the closest pair among the five semantics is
      // the smallest separation this page already asks anyone to distinguish.
      // Found by looking at the rendered page, not at a number: a pale tint reads
      // as unstyled, and its partner's colour then reads as emphasis.
      Verify.check "A TINT TOO CLOSE TO THE TEXT COLOUR IS NOT A COLOUR"
          (fun (hex: string) -> Palette.readsAsColour (tint hex))
          "#005A9C"
          "#aec7e6"

      Verify.check "the separation floor comes from the palette, not from taste"
          (fun (floor: float) -> floor > 1.0 && floor < 100.0)
          Palette.tintSeparationFloor
          0.0

      Verify.check "a malformed colour yields NO tint, never a default one"
          (fun (hex, wantSome) -> (Palette.teamTint hex).IsSome = wantSome)
          ("not-a-hex", false)
          ("not-a-hex", true)

      // THE PER-CARD CHOICE. Real pairs from the frozen capture, because a
      // synthetic one would let the rule be right about nothing in particular.
      //
      // LAFC and D.C. United are both #000000 and derive the identical tint, so
      // the primaries are indistinguishable and the card rendered plain. D.C.
      // United's own second colour is #d61018.
      Verify.check "an alternate recovers a pair the primaries cannot"
          (fun (a, b) -> (Palette.choosePair a b).IsSome)
          ([ "#000000"; "#c7a36f" ], [ "#000000"; "#d61018" ])
          ([ "#000000" ], [ "#000000" ])

      // THE RULE, not the enumeration order. The first-named side keeps its
      // primary whenever changing only the second suffices — and the
      // counterexample is a card where the first side is the one that has to
      // move, Spurs' white against Newcastle's black.
      Verify.check "THE FEWEST-CHANGES COMBINATION WINS, first-named side first"
          (fun (a, b) ->
              match Palette.choosePair a b with
              | Some(x, _) -> Palette.cssValue x = Palette.cssValue (tint (List.head a))
              | None -> false)
          ([ "#000000"; "#c7a36f" ], [ "#000000"; "#d61018" ])
          ([ "#ffffff"; "#0b1426" ], [ "#000000" ])

      // Angers and Auxerre carry the same two colours in opposite order. No
      // combination separates them and the card must stay plain — a page that
      // showed a difference here would be inventing one.
      Verify.check "NO COMBINATION MEANS BOTH PLAIN, never a borrowed colour"
          (fun (a, b) -> (Palette.choosePair a b).IsNone)
          ([ "#1a1a1a"; "#ffffff" ], [ "#ffffff"; "#1a1a1a" ])
          ([ "#1a1a1a"; "#ffffff" ], [ "#da0308"; "#d4d4d4" ])

      // A spelling the table has never seen resolves to no colours at all, and
      // that is not the same failure as a club whose colours do not work.
      Verify.check "a club with no colours yields None rather than a half-tinted card"
          (fun (a, b) -> (Palette.choosePair a b).IsNone)
          ([], [ "#000000" ])
          ([ "#da0308" ], [ "#000000" ]) ]


/// Tennis: a scoreline that is an array, and the rules that constrain it.
///
/// Every row here was written AFTER `data/tennis-live.json` was captured, and
/// two of the five invariants drafted before the capture did not survive it —
/// see the header of `Tennis.fs`. The rows below are the ones the real payload
/// supports.
///
/// COVERAGE, stated where the result is read (Rule 91). The capture carries
/// statuses `live` and `interrupted` only. NO FINISHED MATCH is in it, so
/// `Finished` is exercised by constructed inputs and not by a captured one. A
/// finished tennis match is not a shape this fixture proves.
let private tennis () : Verify.Sealed list =
    [
      // The set a match is CURRENTLY playing sits in the same array as the ones
      // it has finished, with nothing marking it. What says which is which is
      // the summary falling one short of the list — measured on all 11 rows.
      Verify.check "the in-progress set is identified by the summary, not by a flag"
          (fun (won, sets) ->
              match Tennis.decode 1 "t" won sets with
              | Ok m -> Tennis.inPlay m && Tennis.currentSet m = Some(5, 5)
              | Error _ -> false)
          // Menšik v Tien, US Open R32, exactly as captured: 1-1 in sets, third
          // set live at 5-5.
          (2, [ (3, 6, None); (6, 1, None); (5, 5, None) ])
          // Same list, summary says all three are done. Then nothing is live.
          (3, [ (3, 6, None); (6, 1, None); (5, 5, None) ])

      // The summary and the list are two statements of the same fact, and a
      // payload where they disagree by more than the one live set is not a
      // match state — it is a decode error, and saying so is the point.
      Verify.check "A SUMMARY THAT DISAGREES WITH THE SET LIST IS REFUSED"
          (fun (won, sets) ->
              match Tennis.decode 1 "t" won sets with
              | Error(Tennis.SummaryDisagreesWithSets _) -> true
              | _ -> false)
          (0, [ (6, 3, None); (6, 4, None) ])
          (2, [ (6, 3, None); (6, 4, None) ])

      // The invariant the capture BROKE before it could ship. Applied to the
      // whole array, "a set ends 6-n, 7-5 or 7-6" calls every live match
      // corrupt: 5-5 is a perfectly good in-progress set. Applied to all but
      // the last, it is true of all 11 captured rows.
      Verify.check "a set BEFORE the last must be one a set can end on"
          (fun (won, sets) ->
              match Tennis.decode 1 "t" won sets with
              | Error(Tennis.IllegalCompletedSet _) -> true
              | _ -> false)
          // 5-5 as a FINISHED first set is impossible.
          (1, [ (5, 5, None); (2, 1, None) ])
          // The same 5-5 as the LAST set is ordinary live play.
          (0, [ (5, 5, None) ])

      // A tiebreak is played at 6-6 and nowhere else, so it may accompany a 7-6
      // and no other score. Both tiebreaks in the capture are on 7-6 sets.
      Verify.check "a tiebreak belongs to a 7-6 set and no other"
          (fun sets ->
              match Tennis.decode 1 "t" 1 sets with
              | Ok _ -> true
              | Error _ -> false)
          [ (7, 6, Some(8, 6)) ]
          [ (6, 3, Some(7, 5)) ]

      // The capture supplied this one; it was not guessed. `[8,6]` means a
      // tiebreak is first to seven WIN BY TWO, not a race capped at seven.
      Verify.check "A TIEBREAK IS WON BY TWO, so 7-6 in the breaker is refused"
          (fun tb ->
              match Tennis.decode 1 "t" 1 [ (7, 6, Some tb) ] with
              | Ok _ -> true
              | Error _ -> false)
          (8, 6)
          (7, 6)

      // Sets won are RECOMPUTED from the completed sets rather than read back
      // from the payload's summary. The summary chose which set is live; if the
      // two could disagree afterwards, one of them would be decoration.
      Verify.check "sets won are derived from the sets, not echoed from the summary"
          (fun (won, sets) ->
              match Tennis.decode 1 "t" won sets with
              | Ok m -> Tennis.setsWon m = (1, 1)
              | Error _ -> false)
          (2, [ (3, 6, None); (6, 1, None); (5, 5, None) ])
          (2, [ (6, 3, None); (6, 1, None); (5, 5, None) ])

      // A finished match cannot be level. Reported rather than made
      // unrepresentable: without a best-of — and the capture shows there is
      // none, with `circuit` reading ATP on a women's match — "3-1 is
      // impossible in a best-of-3" is not decidable here. "2-2 with nothing
      // left to play" is, and it is what a decoder bug would actually produce.
      Verify.check "A FINISHED MATCH CANNOT BE LEVEL"
          (fun (won, sets) ->
              match Tennis.decode 1 "t" won sets with
              | Ok m -> Tennis.endedLevel m
              | Error _ -> false)
          (4, [ (6, 3, None); (3, 6, None); (6, 4, None); (4, 6, None) ])
          (4, [ (6, 3, None); (3, 6, None); (6, 4, None); (6, 4, None) ])

      // The whole captured payload decodes. Not a spot check on one row: every
      // match in data/tennis-live.json, or this fails.
      Verify.check "EVERY MATCH IN THE REAL CAPTURE DECODES"
          (fun json -> Tennis.decodeAll json |> List.forall (fun r -> Result.isOk r))
          (Fixtures.tennisLive ())
          // The same capture with one completed set changed to 5-1, a score no
          // set can end on. The mutation guards its own anchor — see
          // (Fixtures.tennisLiveCorrupted ()). Written inline first, against a JSON
          // shape the file does not use, and this row reported NO TEETH.
          (Fixtures.tennisLiveCorrupted ())

      // ── Sets.Finished, from a real capture at last ──────────────────────
      //
      // The coverage note at the top of this list said `Finished` was exercised
      // by constructed inputs only, because the live capture comes from
      // /bsd/tennis/matches/live and carries `live` and `interrupted` and
      // nothing else. That note is now out of date, and this is why.
      Verify.check "A FINISHED SLAM DECODES, AND NOTHING IN IT IS STILL BEING PLAYED"
          (fun json ->
              let rows = Tennis.decodeDrawNodes json
              let ok = rows |> List.filter Result.isOk
              // A PROPORTION, not "all", and the reason is a real row: node
              // 36028 carries "tiebreak": [40, 15] on a 6-4 set. 40 and 15 are
              // game points, not a breaker, so `completedSet` refuses it —
              // correctly. Asserting all 127 would be asserting something
              // false about the vendor's data.
              //
              // Nine tenths rather than a count, because a count would couple
              // this row to one capture's contents. That coupling is what took
              // the tennis fixture row to NO TEETH when the capture workflow
              // ran a second time.
              not (List.isEmpty rows)
              && List.length ok * 10 >= List.length rows * 9
              && ok |> List.forall (fun r ->
                     match r with
                     | Ok m -> not (Tennis.inPlay m)
                     | Error _ -> false))
          (Fixtures.tennisDraw ())
          // Every set corrupted, not one — a proportion cannot be falsified by
          // breaking a single match out of 127.
          (Fixtures.tennisDrawSetCorrupted ())

      // The refusal above is not a shrug. Every failure must be a scoreline the
      // sport cannot produce, named as such — not a decoder that gave up.
      //
      // `IllegalTiebreak` ADDED 2026-09-07, and the reason is the row itself: the
      // capture's one refusal is match 36028, whose second set is 6-4 carrying
      // `tiebreak: [40, 15]`. That was reported as `IllegalCompletedSet` until
      // the Draw panel printed the message out loud — "set 2 is 6-4, which is not
      // a score a set ends on" — over a set whose games are perfectly legal. One
      // case for two defects named the half of the row that was fine.
      Verify.check "...and every match it refuses is refused for a stated reason"
          (fun json ->
              Tennis.decodeDrawNodes json
              |> List.forall (fun r ->
                     match r with
                     | Ok _ -> true
                     | Error(Tennis.IllegalCompletedSet _) -> true
                     | Error(Tennis.IllegalTiebreak _) -> true
                     | Error _ -> false))
          (Fixtures.tennisDraw ())
          // A payload whose sets list is empty: NoSets, which is a different
          // error and must not be waved through by this row.
          """{"nodes":[{"id":1,"round":"Final","sets":[{"p1":99,"p2":99}]}]}"""

      // The split itself, on the shape that forced it. A 6-4 set carrying a
      // tiebreak must report the TIEBREAK, because the games are legal and
      // saying otherwise is a report about the wrong half of the row.
      //
      // The counterexample is the same set with the same illegal tiebreak on a
      // score that is ALSO not a legal set — 4-3 — so it comes back as
      // `IllegalCompletedSet`. That is what gives this row teeth: a
      // `completedSetError` that always answered `IllegalTiebreak` whenever a
      // tiebreak was present would pass the first input and fail this one.
      Verify.check "an illegal tiebreak on a LEGAL set score is reported as a tiebreak"
          (fun json ->
              Tennis.decodeDrawNodes json
              |> List.exists (fun r ->
                     match r with
                     | Error(Tennis.IllegalTiebreak _) -> true
                     | Ok _ | Error _ -> false))
          """{"nodes":[{"id":1,"round":"Final","sets":[{"p1":6,"p2":4,"tiebreak":[40,15]},{"p1":6,"p2":0}]}]}"""
          """{"nodes":[{"id":1,"round":"Final","sets":[{"p1":4,"p2":3,"tiebreak":[40,15]},{"p1":6,"p2":0}]}]}"""

      // ...and the other direction, so the pair cannot both be satisfied by a
      // classifier that has stopped distinguishing. An illegal set score with NO
      // tiebreak must stay `IllegalCompletedSet`.
      Verify.check "...and an illegal set score with no tiebreak stays a set-score refusal"
          (fun json ->
              Tennis.decodeDrawNodes json
              |> List.exists (fun r ->
                     match r with
                     | Error(Tennis.IllegalCompletedSet _) -> true
                     | Ok _ | Error _ -> false))
          """{"nodes":[{"id":1,"round":"Final","sets":[{"p1":4,"p2":3},{"p1":6,"p2":0}]}]}"""
          """{"nodes":[{"id":1,"round":"Final","sets":[{"p1":6,"p2":4,"tiebreak":[40,15]},{"p1":6,"p2":0}]}]}"""

      // The three retirements. A match that ENDED on an unfinished set is not
      // in play and is not finished — measured in the capture, not anticipated:
      // 35384 (4-5), 35152 (3-6 6-0 4-1) and 35142 (7-6 2-1), all status
      // `finished`, all stopping mid-set.
      Verify.check "A RETIREMENT IS NEITHER IN PLAY NOR FINISHED"
          (fun json ->
              Tennis.decodeDrawNodes json
              |> List.choose (fun r -> match r with Ok m -> Some m | Error _ -> None)
              |> List.exists (fun m -> (Tennis.abandonedSet m).IsSome && not (Tennis.inPlay m)))
          (Fixtures.tennisDraw ())
          // A draw of one match played out to a completed set. No retirement in
          // it, so nothing should report an abandoned set — which is what makes
          // this row fail if `abandonedSet` ever answers on a finished match.
          """{"nodes":[{"id":1,"round":"Final","sets":[{"p1":6,"p2":3},{"p1":6,"p2":4}]}]}"""

      // ...and it is 127 matches, not one. `forall` is vacuous on an empty
      // list, and `decodeDrawNodes` DROPS nodes with no sets — so a capture of
      // an unplayed draw would satisfy the row above by having nothing in it.
      Verify.check "...and a finished slam is 127 matches, not a handful"
          (fun json -> List.length (Tennis.decodeDrawNodes json) >= 127)
          (Fixtures.tennisDraw ())
          // One node, played. Decodes cleanly, is not a slam.
          """{"nodes":[{"id":1,"round":"Final","sets":[{"p1":6,"p2":3}]}]}"""

      // A capture that decoded zero matches would satisfy `List.forall` on an
      // empty list, and the row above would pass while proving nothing. This is
      // that hole, closed.
      //
      // NOT a fixed count. This asserted `= 11` against a file that
      // capture-tennis-fixture.yml overwrites, so the next capture — eight
      // matches instead of eleven — turned a correct suite red. A recapture is
      // the fixture working as intended and must never read as a regression.
      // What the row actually needs is that the list is not empty, which is
      // exactly what makes forall vacuous.
      Verify.check "...and the capture is not empty, which forall would not catch"
          (fun json -> not (List.isEmpty (Tennis.decodeAll json)))
          (Fixtures.tennisLive ())
          "[]" ]

/// The knockout draw. Every row here was written against a real slam edition
/// read on 2026-09-06, and the split it exercises — what is REFUSED versus what
/// is only REPORTED — was decided by that reading rather than by taste.
///
/// COVERAGE, stated where the result is read (Rule 91). Six editions were read.
/// One of the six (Roland Garros Women 2026) has a canonical 64/32/16/8/4/2/1
/// ladder; the other five do not. That is why "rounds halve" is a query here and
/// not a construction law: as a law it would reject five real slams and pass on
/// the tidy one, which is the shape of every apparatus defect this repo has
/// counted.
///
/// The rows below use four-player mini draws (Semifinals + Final) rather than a
/// captured 127-match edition, because a mutation has to be READABLE to be
/// trustworthy — see the NO TEETH the tennis fixture row earned when its
/// mutation was anchored to a set score the next capture overwrote. The real
/// edition is exercised separately by the fixture rows at the end.
let private draw () : Verify.Sealed list =
    let p id name : Draw.Player =
        { Id = id; Name = name; ShortName = None; CountryCode = None; Rank = None }
    // A four-player draw: two semi-finals feeding one final.
    // (matchId, round, p1, p2, winnerId, status)
    let sf1 = (1, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
    let sf2 = (2, Draw.Semifinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 12, Some "finished")
    let fin = (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished")
    let ok = [ sf1; sf2; fin ]
    [
      // The join is what makes this module worth having, and ambiguity is the
      // one condition under which it must not answer. An `AmbiguousEdge` case
      // was written for exactly that — and this row could not be given an input
      // that reached it.
      //
      // For a winner to appear in two next-round matches, that player must
      // appear twice in that round, and the player-twice law refuses first. The
      // ambiguity check is strictly subsumed, so the case was deleted rather
      // than left as an unreachable refusal that reads like an enforced one.
      // This row is what remains: the shape that WOULD make a join ambiguous,
      // refused one step earlier and under the stronger name.
      //
      // The relay keeps its 409, and it is reachable there: /bsd/tennis/draw
      // performs the join with no player-twice law, so ambiguity is the only
      // guard standing at the boundary where the vendor's rows arrive.
      Verify.check "the shape that would make a join ambiguous is refused, one step earlier"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Error(Draw.PlayerTwiceInRound(r, pid)) -> r = "Final" && pid = 10
              | _ -> false)
          // One semi-final, two finals, Alcaraz in both — which is what joining
          // two editions of one tournament produces. BSD id 135 holds 477
          // matches across 2025 and 2026, and the first attempt at this join
          // read that as ambiguity in the data.
          [ sf1
            (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished")
            (4, Draw.Final, Some(p 10 "Alcaraz"), Some(p 13 "Zverev"), None, Some "scheduled") ]
          ok

      // A winner who is not one of the two players is not a winner. This is what
      // would catch a join performed against the wrong row — the failure mode
      // that produces a complete-looking bracket out of mismatched ids.
      Verify.check "a winner who did not play in the match REFUSES the draw"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Error(Draw.WinnerNotInMatch _) -> true
              | _ -> false)
          [ sf1; sf2; (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 99, Some "finished") ]
          ok

      // "A player appears in at most one match per round" is the premise the
      // whole join rests on. Without it a single hit is a coincidence rather
      // than an edge, so a violation is refused rather than reported.
      Verify.check "the same player twice in one round REFUSES the draw"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Error(Draw.PlayerTwiceInRound _) -> true
              | _ -> false)
          [ sf1
            (2, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 13 "Zverev"), Some 10, Some "finished")
            fin ]
          ok

      // Two matches sharing an id would make every edge address the wrong one,
      // silently — the edges would still resolve, and to the wrong match.
      Verify.check "two matches with one id REFUSE the draw"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Error(Draw.DuplicateMatchId _) -> true
              | _ -> false)
          [ sf1; (1, Draw.Semifinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 12, Some "finished"); fin ]
          ok

      // The other half of the split, and the one a construction law would have
      // got wrong. A Semifinals round holding ONE match is off canonical size —
      // and five of the six real slam editions read on 2026-09-06 are
      // off-canonical somewhere. It must BUILD.
      Verify.check "a round short of its size still builds — it is reported, not refused"
          (fun rows -> Draw.build "t" "2026" rows |> Result.isOk)
          // One semi-final where two belong: an INNER round short by one, which
          // is exactly Toronto 2025's Round of 32 = 15.
          [ (1, Draw.Quarterfinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
            (2, Draw.Quarterfinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 12, Some "finished")
            (3, Draw.Quarterfinals, Some(p 14 "Medvedev"), Some(p 15 "Rune"), Some 14, Some "finished")
            (4, Draw.Quarterfinals, Some(p 16 "Ruud"), Some(p 17 "Fritz"), Some 16, Some "finished")
            (5, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished")
            (7, Draw.Final, Some(p 10 "Alcaraz"), Some(p 14 "Medvedev"), Some 10, Some "finished") ]
          // Nothing builds from nothing, which is the only way this predicate
          // can be made to fail without breaking the very law it asserts.
          []

      // ...and having built, it says so. A draw that quietly returned an empty
      // anomaly list would satisfy the row above while hiding the thing the row
      // above exists to permit.
      Verify.check "...and the short INNER round is REPORTED on the built draw"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> Draw.roundsOffCanonicalSize d |> List.exists (fun (r, have, want) ->
                            r = "Semifinals" && have = 1 && want = 2)
              | Error _ -> false)
          [ (1, Draw.Quarterfinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
            (2, Draw.Quarterfinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 12, Some "finished")
            (3, Draw.Quarterfinals, Some(p 14 "Medvedev"), Some(p 15 "Rune"), Some 14, Some "finished")
            (4, Draw.Quarterfinals, Some(p 16 "Ruud"), Some(p 17 "Fritz"), Some 16, Some "finished")
            (5, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished")
            (7, Draw.Final, Some(p 10 "Alcaraz"), Some(p 14 "Medvedev"), Some 10, Some "finished") ]
          // The same one-semi-final shape with the quarter-finals removed. Now
          // Semifinals IS the entry round, holds whoever did not get a bye, and
          // has nothing to be short of. This row went red when that rule
          // landed, on this exact input — which is the rule working, not the
          // row: the old input asserted that an entry round reports.
          [ sf1; (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished") ]

      // US Open Men 2025 serves 31 second-round matches where 32 exist, so a
      // player reaches Round of 32 without a winning row behind them. Real, and
      // therefore a question rather than a refusal.
      Verify.check "a player who appears without winning the round before is reported"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> Draw.playersFromNowhere d |> List.exists (fun (pid, r) -> pid = 14 && r = "Final")
              | Error _ -> false)
          // Medvedev is in the final having played no semi-final.
          [ sf1; sf2; (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 14 "Medvedev"), None, Some "scheduled") ]
          ok

      // The champion is the Final's winner, read from the Final. A draw still
      // being played has no champion, and None is the answer rather than a
      // name-shaped placeholder.
      Verify.check "the champion is the winner OF THE FINAL, and is None while it is unplayed"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> Draw.champion d |> Option.map (fun p -> p.Name) = Some "Alcaraz"
              | Error _ -> false)
          ok
          // The same draw with the final unplayed. Alcaraz has still won a
          // semi-final, so a champion read from "whoever won most" or from the
          // last row would answer Alcaraz here.
          [ sf1; sf2; (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), None, Some "scheduled") ]

      // Edges are the product. Two semi-finals feeding one final is two edges,
      // and the final feeds nothing — the champion is not an edge.
      Verify.check "every completed match feeds exactly one edge, and the final feeds none"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> Draw.edgePairs d |> List.sort = [ (1, 3, 10); (2, 3, 12) ]
              | Error _ -> false)
          ok
          // The final marked as feeding onward would be a third edge. It cannot
          // be expressed as a Final row, so the mutation is the shape that
          // WOULD produce one: a semi-final whose winner is not in the final.
          [ sf1
            (2, Draw.Semifinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 13, Some "finished")
            fin ]

      // A qualifying round is not a round of the draw. The relay excludes them;
      // this is the second lock. A row carrying one must fail the decode rather
      // than be dropped, because a dropped row makes a payload with qualifying
      // in it build a clean-looking draw.
      Verify.check "a round name outside the draw fails the decode, it is not dropped"
          (fun json ->
              match Draw.decodeResponse json with
              | Error(Draw.UnknownRound n) -> n = "Qualification Final"
              | _ -> false)
          """{"tournament":{"name":"US Open, Men"},"season":"2025","nodes":[
             {"id":1,"round":"Qualification Final","p1":{"id":1,"name":"A"},"p2":{"id":2,"name":"B"},"winnerId":1}]}"""
          """{"tournament":{"name":"US Open, Men"},"season":"2025","nodes":[
             {"id":1,"round":"Final","p1":{"id":1,"name":"A"},"p2":{"id":2,"name":"B"},"winnerId":1}]}"""

      // A 96-draw Masters: 32 players get a bye, so the first round holds 32
      // matches where a 128 ladder says 64. Measured against the relay on
      // 2026-09-06 — nine of ten masters_1000 ids were flagged on their entry
      // round and not one was missing a match.
      Verify.check "the ENTRY round's size is never off-canonical, whatever the draw"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> Draw.roundsOffCanonicalSize d |> List.isEmpty
              | Error _ -> false)
          // A Masters shape in miniature: an entry round of ONE match where
          // Semifinals says two, feeding a final. Under the old rule this
          // reported Semifinals=1 want 2.
          [ (1, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
            (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished") ]
          // ...and an INNER round short by one still reports. Toronto 2025
          // serves Round of 32 = 15 where 16 belong, and that is a match the
          // vendor does not have. Two semi-finals, one quarter-final: the QF is
          // the entry round and exempt, the SF is inner and one short of two.
          [ (1, Draw.Quarterfinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
            (2, Draw.Quarterfinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 12, Some "finished")
            (3, Draw.Quarterfinals, Some(p 14 "Medvedev"), Some(p 15 "Rune"), Some 14, Some "finished")
            (4, Draw.Quarterfinals, Some(p 16 "Ruud"), Some(p 17 "Fritz"), Some 16, Some "finished")
            (5, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished")
            (7, Draw.Final, Some(p 10 "Alcaraz"), Some(p 14 "Medvedev"), Some 10, Some "finished") ]

      // The mirror. A draw still being played is filling its innermost round,
      // and that round's size is not a fact about it yet. Found on the live
      // page minutes after the entry-round rule shipped: US Open Women 2026
      // served Quarterfinals=1 and the page said three were missing.
      Verify.check "the innermost round of an UNFINISHED draw is not off-canonical"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> Draw.roundsOffCanonicalSize d |> List.isEmpty
              | Error _ -> false)
          // Four quarter-finals and ONE semi-final, no final at all: the
          // semi-final round is still being played.
          [ (1, Draw.Quarterfinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
            (2, Draw.Quarterfinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 12, Some "finished")
            (3, Draw.Quarterfinals, Some(p 14 "Medvedev"), Some(p 15 "Rune"), Some 14, Some "finished")
            (4, Draw.Quarterfinals, Some(p 16 "Ruud"), Some(p 17 "Fritz"), Some 16, Some "finished")
            (5, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished") ]
          // The same shape with the final PLAYED. The draw is finished, the
          // semi-final round is now interior, and one semi-final where two
          // belong is a match that does not exist — US Open Men 2025's Round of
          // 64 = 31 in miniature. It must still be found.
          [ (1, Draw.Quarterfinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
            (2, Draw.Quarterfinals, Some(p 12 "Sinner"), Some(p 13 "Zverev"), Some 12, Some "finished")
            (3, Draw.Quarterfinals, Some(p 14 "Medvedev"), Some(p 15 "Rune"), Some 14, Some "finished")
            (4, Draw.Quarterfinals, Some(p 16 "Ruud"), Some(p 17 "Fritz"), Some 16, Some "finished")
            (5, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished")
            (7, Draw.Final, Some(p 10 "Alcaraz"), Some(p 14 "Medvedev"), Some 10, Some "finished") ]

      // A Final that EXISTS is not a Final that has been played. It is
      // scheduled before it is played, so the innermost exemption keys on the
      // WINNER, not on the round being present.
      Verify.check "a scheduled final does not make a draw complete"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> not (Draw.isComplete d)
              | Error _ -> false)
          [ sf1; sf2
            (3, Draw.Final, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), None, Some "scheduled") ]
          ok

      // The entry round is the outermost one PRESENT, not Round of 128. Monte
      // Carlo and Paris start at Round of 64; Indian Wells, mid-tournament,
      // started at Round of 32.
      Verify.check "the entry round is the outermost round present, not a fixed one"
          (fun rows ->
              match Draw.build "t" "2026" rows with
              | Ok d -> Draw.entryRound d = Some Draw.Quarterfinals
              | Error _ -> false)
          [ (1, Draw.Quarterfinals, Some(p 10 "Alcaraz"), Some(p 11 "Djokovic"), Some 10, Some "finished")
            (5, Draw.Semifinals, Some(p 10 "Alcaraz"), Some(p 12 "Sinner"), Some 10, Some "finished") ]
          // A draw that starts a round earlier. If entryRound returned a fixed
          // round rather than the outermost present, both of these would answer
          // the same thing.
          [ (0, Draw.RoundOf16, Some(p 20 "A"), Some(p 21 "B"), Some 20, Some "finished")
            (1, Draw.Quarterfinals, Some(p 20 "A"), Some(p 11 "Djokovic"), Some 20, Some "finished")
            (5, Draw.Semifinals, Some(p 20 "A"), Some(p 12 "Sinner"), Some 20, Some "finished") ]

      // `pathOf` and `setScores` exist because a bracket prints both: which
      // matches a player appeared in, and what the scores were. Neither had a
      // caller until these rows, and `check:unused` said so by name.
      //
      // The champion's path is the draw's spine — one match per round, every
      // one won, in order.
      Verify.check "the champion's path is one match per round, all won, in order"
          (fun json ->
              match Draw.decodeResponse json with
              | Error _ -> false
              | Ok d ->
                  match Draw.champion d with
                  | None -> false
                  | Some c ->
                      let path = Draw.pathOf d c.Id
                      // Seven rounds, every one a win, and no round twice —
                      // which is the premise the whole winner-join rests on.
                      List.length path = List.length (Draw.roundsPresent d)
                      && path |> List.forall (fun (_, _, won) -> won)
                      && (path |> List.map (fun (_, r, _) -> r) |> List.distinct |> List.length)
                         = List.length path)
          (Fixtures.tennisDraw ())
          // A two-match draw where the "champion" lost their semi-final: the
          // final's winner never played the round before it. Decodes cleanly,
          // and no path through it is all wins.
          """{"tournament":{"name":"x"},"season":"2026","nodes":[
             {"id":1,"round":"Semifinals","p1":{"id":10,"name":"A"},"p2":{"id":11,"name":"B"},"winnerId":11},
             {"id":3,"round":"Final","p1":{"id":10,"name":"A"},"p2":{"id":11,"name":"B"},"winnerId":10}]}"""

      // Every completed set of the real capture is a score a set can end on.
      // Guaranteed by construction — `completedSet` is the only way to build
      // one — so this is the guarantee being READ BACK rather than a new claim,
      // and it is what gives `setScores` and `completedPair` a consumer.
      Verify.check "every completed set read back from a real slam is a legal set score"
          (fun json ->
              let ms = Tennis.decodeDrawNodes json
                       |> List.choose (fun r -> match r with Ok m -> Some m | Error _ -> None)
              let legal (a, b) =
                  let hi = max a b
                  let lo = min a b
                  (hi = 6 && lo <= 4) || (hi = 7 && (lo = 5 || lo = 6))
              not (List.isEmpty ms)
              && ms |> List.forall (fun m -> Tennis.setScores m |> List.forall legal)
              // ...and it read something. `forall` on a match with no completed
              // sets is vacuous, and a retirement in the first set has none.
              //
              // MORE SETS THAN MATCHES, which is true of any real tennis — the
              // shortest completed match is two sets — and false of a read that
              // returned nothing. The first version of this line said `> 300`,
              // a number picked by eye; the capture holds 284 completed sets
              // across 126 matches and the row went red. A floor guessed from
              // the shape of the data is a floor that fails on the next capture.
              && ms |> List.sumBy (fun m -> List.length (Tennis.setScores m))
                 > List.length ms)
          (Fixtures.tennisDraw ())
          // Every set corrupted to 9-n. If `setScores` returned the abandoned
          // or live set alongside the completed ones, this is where it would
          // show — those are exactly the scores that are not legal set scores.
          (Fixtures.tennisDrawSetCorrupted ())

      // ── the real capture ───────────────────────────────────────────────
      //
      // Roland Garros WTA 2026, 127 main-draw matches, captured from the
      // deployed relay. The eleven rows above use four-player mini draws so
      // their mutations stay readable; this is the one that proves the module
      // decodes an actual slam.
      Verify.check "A REAL SLAM DRAW DECODES AND BUILDS"
          (fun json -> Draw.decodeResponse json |> Result.isOk)
          (Fixtures.tennisDraw ())
          // The same capture with one match's round renamed to a qualifying
          // round. The mutation derives its anchor from the file rather than
          // naming a value in it — see (Fixtures.tennisDrawCorrupted ()), and the
          // NO TEETH the tennis fixture row earned for doing the opposite.
          (Fixtures.tennisDrawCorrupted ())

      // A capture that decoded to a one-match draw would satisfy the row above
      // while proving nothing about seven rounds. Not a fixed count: the
      // capture workflow can be pointed at a different edition, and a suite
      // coupled to the CONTENTS of a file a workflow rewrites turns a working
      // recapture into a red run. What the row needs is that the ladder is a
      // full one.
      Verify.check "...and it is a WHOLE draw — seven rounds, not one match"
          (fun json ->
              match Draw.decodeResponse json with
              | Ok d -> List.length (Draw.roundsPresent d) = 7 && Draw.matchCount d >= 127
              | Error _ -> false)
          (Fixtures.tennisDraw ())
          // A final and nothing else: decodes cleanly, and is not a draw.
          """{"tournament":{"name":"x"},"season":"2026","nodes":[
             {"id":1,"round":"Final","p1":{"id":1,"name":"A"},"p2":{"id":2,"name":"B"},"winnerId":1}]}"""

      // 126 edges from 127 matches: every match feeds the next except the
      // final. This is the product of the whole module and the number the
      // relay's own verify run re-derives independently.
      Verify.check "every match of the real draw but the final feeds exactly one edge"
          (fun json ->
              match Draw.decodeResponse json with
              | Ok d -> Draw.edgeCount d = Draw.matchCount d - 1
              | Error _ -> false)
          (Fixtures.tennisDraw ())
          // A draw whose semi-final winner never reaches the final: three
          // matches, one edge, and matchCount - 1 is two.
          """{"tournament":{"name":"x"},"season":"2026","nodes":[
             {"id":1,"round":"Semifinals","p1":{"id":10,"name":"A"},"p2":{"id":11,"name":"B"},"winnerId":10},
             {"id":2,"round":"Semifinals","p1":{"id":12,"name":"C"},"p2":{"id":13,"name":"D"},"winnerId":12},
             {"id":3,"round":"Final","p1":{"id":10,"name":"A"},"p2":{"id":99,"name":"E"},"winnerId":10}]}"""

      // The real draw is canonical, which is what makes it the right capture:
      // it is the one edition of the three the relay verifies where nothing is
      // off size. A row asserting the OPPOSITE would be satisfied by any draw
      // at all, so this asserts the empty list and falsifies with a real one.
      Verify.check "the captured draw is canonical in every round after the entry round"
          (fun json ->
              match Draw.decodeResponse json with
              | Ok d -> Draw.roundsOffCanonicalSize d |> List.isEmpty
              | Error _ -> false)
          (Fixtures.tennisDraw ())
          // An INNER round short by one — four quarter-finals and a single
          // semi-final. The first version of this row used a lone semi-final
          // and a final, which the entry-round rule made exempt: the row went
          // NO TEETH the moment that rule landed, and said so.
          """{"tournament":{"name":"x"},"season":"2026","nodes":[
             {"id":1,"round":"Quarterfinals","p1":{"id":10,"name":"A"},"p2":{"id":11,"name":"B"},"winnerId":10},
             {"id":2,"round":"Quarterfinals","p1":{"id":12,"name":"C"},"p2":{"id":13,"name":"D"},"winnerId":12},
             {"id":3,"round":"Quarterfinals","p1":{"id":14,"name":"E"},"p2":{"id":15,"name":"F"},"winnerId":14},
             {"id":4,"round":"Quarterfinals","p1":{"id":16,"name":"G"},"p2":{"id":17,"name":"H"},"winnerId":16},
             {"id":5,"round":"Semifinals","p1":{"id":10,"name":"A"},"p2":{"id":12,"name":"C"},"winnerId":10},
             {"id":7,"round":"Final","p1":{"id":10,"name":"A"},"p2":{"id":14,"name":"E"},"winnerId":10}]}"""

      // The relay's field names, not BSD's. The relay maps short_name to
      // shortName and current_ranking.position to rank before this sees a row,
      // and `rank` is a RANKING — there is no seed field anywhere on a BSD
      // tennis row or player, measured 2026-09-06.
      Verify.check "the relay's payload decodes, rank included"
          (fun json ->
              match Draw.decodeResponse json with
              | Ok d ->
                  Draw.champion d
                  |> Option.map (fun p -> p.Name, p.Rank)
                  |> (=) (Some("Alcaraz", Some 2))
              | Error _ -> false)
          """{"tournament":{"name":"US Open, Men"},"season":"2025","nodes":[
             {"id":3,"round":"Final","p1":{"id":10,"name":"Alcaraz","shortName":"C. Alcaraz","countryCode":"ES","rank":2},
              "p2":{"id":12,"name":"Sinner","shortName":"J. Sinner","countryCode":"IT","rank":1},
              "winnerId":10,"status":"finished"}]}"""
          // The same payload with rank absent. A decoder that defaulted a
          // missing rank to a number would pass this.
          """{"tournament":{"name":"US Open, Men"},"season":"2025","nodes":[
             {"id":3,"round":"Final","p1":{"id":10,"name":"Alcaraz"},
              "p2":{"id":12,"name":"Sinner"},"winnerId":10,"status":"finished"}]}"""
    ]

/// Everything, in one list. Order is presentation only.
/// The suite, in named groups.
///
// ---------------------------------------------------------------------------
// The forecaster. Provenance is a case, so the counterexample for every one of
// these is a DIFFERENT case rather than a different number — which is the
// property `docs/FORECAST-PROOF.md` proves at the compiler and these prove at
// runtime.
// ---------------------------------------------------------------------------

let private forecast () =
    let club name played points gf ga = Forecast.makeRow name name played points gf ga 0
    let strong = club "Strong" 5 15 13 5
    let weak = club "Weak" 5 2 3 11
    let priced f = match f with | Forecast.Modelled _ -> true | _ -> false
    let reason f = match f with | Forecast.NoForecast r -> Some r | _ -> None
    let home f = match f with | Forecast.Modelled m -> float (Market.threeWayHome m.Market) | _ -> nan
    let away f = match f with | Forecast.Modelled m -> float (Market.threeWayAway m.Market) | _ -> nan
    let draw f = match f with | Forecast.Modelled m -> float (Market.threeWayDraw m.Market) | _ -> nan
    let at (h: Forecast.TableRow) (a: Forecast.TableRow) = Forecast.forecastFor (Some 6) (Some h) (Some a)
    let obs tag = { Forecast.Subject = "fx"; Forecast.Forecast = Forecast.unscheduled; Forecast.ObservedAt = tag }

    [ // FPL's `event: null`. The counterexample is the OTHER refusal, not a
      // number: reading an unscheduled fixture as a failed join sends a reader
      // to the matcher when the answer is in the fixture list.
      Verify.check "an unscheduled fixture is FixtureUnscheduled, never a failed join"
          (fun event ->
              let f = Forecast.forecastFor event (Some strong) (Some weak)
              reason f = Some Forecast.FixtureUnscheduled)
          None
          (Some 6)

      // The mirror. The abbreviation join fails on two real clubs, so this
      // distinction decides whether a reader looks at FPL or at the matcher.
      Verify.check "a club missing from the table is SubstrateUnreachable, not unscheduled"
          (fun (h: Forecast.TableRow option) ->
              let f = Forecast.forecastFor (Some 6) h (Some weak)
              reason f = Some Forecast.SubstrateUnreachable)
          None
          (Some strong)

      // A promoted club before a ball is kicked. Played = 0 is not strength 0.
      Verify.check "a club that has played nothing yields no rating and no forecast"
          (fun played -> Forecast.rating (club "New" played 0 0 0) = None)
          0
          5

      Verify.check "a scheduled fixture with both clubs joined is priced"
          (fun (h, a) -> priced (at h a))
          (strong, weak)
          (club "Nil" 0 0 0 0, weak)

      // Direction. The counterexample is the same fixture REVERSED, so a model
      // that ignored its inputs entirely would fail rather than pass twice.
      Verify.check "the stronger club at home is favoured over the weaker visitor"
          (fun (h, a) ->
              let f = at h a
              home f > away f)
          (strong, weak)
          (weak, strong)

      // THE DRAW SHARE IS ONE NUMBER, and the pin is the point. `table-v2`'s
      // finding is that draws were as common where `table-v1` saw a wide gap as
      // a narrow one, so a share that falls with the gap would be a claim with
      // nothing under it. The pairs span the widest gap the model can see and a
      // level tie; the counterexample adds a fixture that is not priced at all
      // (a club that has played nothing), so a model that priced only SOME
      // fixtures at 0.27 would fail rather than pass.
      Verify.check "every priced fixture carries the same draw share, 0.27, whatever the gap"
          (fun (pairs: (Forecast.TableRow * Forecast.TableRow) list) ->
              pairs |> List.forall (fun (h, a) -> abs (draw (at h a) - 0.27) < 1e-9))
          [ (strong, weak); (weak, strong); (strong, strong); (weak, weak) ]
          [ (strong, weak); (club "Nil" 0 0 0 0, weak) ]

      // THE NUMBERS THEMSELVES, to nine decimals. The card pins below round to a
      // whole percent, so a home edge of 0.43 for 0.42 or a scale of 1.15 for 1.14
      // moves no printed digit: with only those pins both survived the mutation
      // table (run 2026-11-09, before this check existed) and would have shipped
      // as `table-v2` under a statement that no longer described them. Three
      // fixtures: two level clubs, where the gap is the home edge alone; and the
      // widest gap in each direction, where the scale and both rating weights
      // move the answer. Worked in JavaScript from the method statement the fit
      // printed, and compared with the compiled model on 21,136 inputs by
      // outbox/forecast-table-v2-oracle-2026-11-09.mjs. The counterexample is
      // `table-v1`'s own output for the same three fixtures.
      Verify.check "the three-way for worked fixtures is the declared model's, to nine decimals"
          (fun (expected: (float * float * float) list) ->
              List.zip [ (strong, weak); (strong, strong); (weak, strong) ] expected
              |> List.forall (fun ((h, a), (eh, ed, ea)) ->
                  let f = at h a
                  abs (home f - eh) < 1e-9 && abs (draw f - ed) < 1e-9 && abs (away f - ea) < 1e-9))
          [ (0.7091419507350, 0.27, 0.02085804926502)
            (0.4314864976619, 0.27, 0.2985135023381)
            (0.04226382875861, 0.27, 0.6877361712414) ]
          [ (0.9910952334403, 0.008079540949309, 0.0008252256104084)
            (0.4981303568761, 0.2131641082751, 0.2887055348487)
            (0.002438153852354, 0.01394037914300, 0.9836214670046) ]

      // THE STATEMENT IS THE ONE THE FIT PRINTED. outbox/forecast-fit-c-2026-11-09.txt
      // ends with it, `ModelRevised` compares methods by this string, and a drift
      // between the tag, the constants and the record would be a different model
      // under the same name. The counterexample is `table-v1`'s own statement.
      Verify.check "the method statement is the one the pre-registered fit printed, byte for byte"
          (fun (expected: string) -> Forecast.METHOD = expected)
          "table-v2: ppg + 0.25*gdpg + 0.10*gfpg, home +0.42, scale 1.14, draw 0.27 for every match"
          "table-v1: ppg + 0.25*gdpg + 0.10*gfpg, home +0.30"

      // A deduction is carried, and the question it raises is surfaced rather
      // than answered by guessing which reading of `points` ESPN serves.
      Verify.check "a club carrying a points deduction is named, not silently modelled"
          (fun d ->
              let rows = [ Forecast.makeRow "D" "D" 5 10 8 4 d ]
              Forecast.deductionsUnsettled rows = [ "D" ])
          (-6)
          0

      // THE FIRST RUN IS NOT AN UNCHANGED ONE. The counterexample is a real
      // prior, so a diff that always said NoPrior would fail here.
      Verify.check "a first observation reports no prior, never Unchanged"
          (fun (prior: Forecast.Observation option) ->
              let ctx = { Forecast.ResultSince = None; Forecast.ModelNote = None }
              Forecast.diff prior (obs "t1") ctx = Forecast.NoPrior)
          None
          (Some (obs "t0"))

      // OUR CHANGE OUTRANKS REALITY'S. If the model moved, attributing the
      // delta to a played match is the error ModelRevised exists to stop, so
      // the counterexample supplies a result and no model note.
      Verify.check "a model revision outranks a result when both are true"
          (fun (note, result) ->
              let ctx = { Forecast.ResultSince = result; Forecast.ModelNote = note }
              match Forecast.diff (Some (obs "t0")) (obs "t1") ctx with
              | Forecast.Delta (Forecast.ModelRevised _) -> true
              | _ -> false)
          (Some "table-v2", Some "fx-1")
          (None, Some "fx-1")

      // ── UEFA league-phase model (`uefa-table-v1`, 2026-11-28 replication) ──
      Verify.check "UEFA every eligible fixture carries the frozen draw share 0.18"
          (fun (pairs: (Forecast.TableRow * Forecast.TableRow) list) ->
              pairs |> List.forall (fun (h, a) -> abs (draw (Forecast.uefaForecastFor Forecast.LeaguePhase (Some h) (Some a)) - 0.18) < 1e-9))
          [ (strong, weak); (weak, strong); (strong, strong); (weak, weak) ]
          [ (strong, weak); (club "Two" 2 4 3 2, weak) ]

      Verify.check "UEFA three-way for worked fixtures matches frozen replication constants to nine decimals"
          (fun (expected: (float * float * float) list) ->
              List.zip [ (strong, weak); (strong, strong); (weak, strong) ] expected
              |> List.forall (fun ((h, a), (eh, ed, ea)) ->
                  let f = Forecast.uefaForecastFor Forecast.LeaguePhase (Some h) (Some a)
                  abs (home f - eh) < 1e-9 && abs (draw f - ed) < 1e-9 && abs (away f - ea) < 1e-9))
          [ (0.7582325846739, 0.18, 0.06176741532611)
            (0.5443028911444, 0.18, 0.2756971088556)
            (0.1976195083331, 0.18, 0.6223804916669) ]
          [ (0.7091419507350, 0.27, 0.02085804926502)
            (0.4314864976619, 0.27, 0.2985135023381)
            (0.04226382875861, 0.27, 0.6877361712414) ]

      Verify.check "UEFA method statement names uefa-table-v1 and the frozen 2026-11-28 constants"
          (fun (expected: string) -> Forecast.UEFA_METHOD = expected)
          "uefa-table-v1: ppg + 0.25*gdpg + 0.10*gfpg, home +1.34, scale 1.97, draw 0.18 for every match, K=3 (2026-11-28 replication)"
          Forecast.METHOD

      Verify.check "UEFA final stage is refused with KnockoutTie; a knockout leg is priced"
          (fun (stage: Forecast.UefaStage) ->
              reason (Forecast.uefaForecastFor stage (Some strong) (Some weak)) = Some Forecast.KnockoutTie)
          Forecast.KnockoutFinal
          Forecast.KnockoutLeg

      // `uefa-knockout-leg-v1` (2026-12-06): the constants did not move, the table's meaning did. The same
      // nine-decimal fixtures as the league-phase check above, so a leg cannot drift from the frozen model.
      Verify.check "UEFA knockout leg three-way for worked fixtures matches the frozen constants to nine decimals"
          (fun (expected: (float * float * float) list) ->
              List.zip [ (strong, weak); (strong, strong); (weak, strong) ] expected
              |> List.forall (fun ((h, a), (eh, ed, ea)) ->
                  let f = Forecast.uefaForecastFor Forecast.KnockoutLeg (Some h) (Some a)
                  abs (home f - eh) < 1e-9 && abs (draw f - ed) < 1e-9 && abs (away f - ea) < 1e-9))
          [ (0.7582325846739, 0.18, 0.06176741532611)
            (0.5443028911444, 0.18, 0.2756971088556)
            (0.1976195083331, 0.18, 0.6223804916669) ]
          [ (0.7091419507350, 0.27, 0.02085804926502)
            (0.4314864976619, 0.27, 0.2985135023381)
            (0.04226382875861, 0.27, 0.6877361712414) ]

      Verify.check "UEFA knockout leg row carries the knockout method statement and the league phase carries its own"
          (fun (stage: Forecast.UefaStage) ->
              let method = match Forecast.uefaForecastFor stage (Some strong) (Some weak) with | Forecast.Modelled m -> m.Method | _ -> ""
              (stage = Forecast.KnockoutLeg && method = Forecast.UEFA_KNOCKOUT_METHOD)
              || (stage = Forecast.LeaguePhase && method = Forecast.UEFA_METHOD))
          Forecast.KnockoutLeg
          Forecast.KnockoutFinal

      Verify.check "UEFA knockout method statement keeps the uefa-table-v1 tag and says it is 90 minutes of one leg"
          (fun (m: string) ->
              m.StartsWith(Forecast.UEFA_METHOD_TAG + ": ") && m.Contains "90 minutes of this leg only")
          Forecast.UEFA_KNOCKOUT_METHOD
          Forecast.UEFA_METHOD

      Verify.check "UEFA club with fewer than 3 league-phase matches is refused with FewerThanMinMatches 3"
          (fun played ->
              reason (Forecast.uefaForecastFor Forecast.LeaguePhase (Some(club "Early" played 6 4 2)) (Some weak)) = Some(Forecast.FewerThanMinMatches 3))
          2
          3 ]

/// ADDED FOR THE PAGE, and the flat `all` below is now DERIVED from it rather
/// than assembled a second time. Two lists of the same eleven bindings would be
/// two places to forget one, and forgetting one is not a compile error — it is a
/// suite that runs 137 rows and reports 137/137, which is the arithmetic this
/// repo already has a scar from.
/// FUNCTIONS, not values, all the way down — and this is not a style choice.
///
/// A group's rows carry their inputs, and the tennis and draw inputs are
/// `Fixtures.tennisDraw ()` and friends. A module-level `let zone = [ ... ]`
/// evaluates when the module is IMPORTED, and ES module imports are hoisted:
/// under node that is before `FixturesNode.loadAll ()` in `VerifyMain`'s body,
/// and in a browser it is before any fetch has resolved. Either way the suite
/// would throw while building itself, naming a fixture nobody had loaded yet.
///
/// So nothing here is built until a caller asks, by which time a host has filled
/// the registry.
// ---------------------------------------------------------------------------
// Lineups. Seven answers to one request, and the thing being asserted is that
// they stay seven.
//
// Every MustFail here is a DIFFERENT CASE OF THE SAME TYPE rather than
// malformed input, which is the only way these checks have teeth: the failure
// mode this guards against is not a decoder that throws, it is a decoder that
// quietly resolves a non-answer to a sheet. So "an empty sheet is not a missing
// one" is checked by handing it the missing one and requiring the predicate to
// refuse — not by handing it nonsense.
// ---------------------------------------------------------------------------

let private lineups () =
    // Inline rather than read from data/lineups-*.json ON PURPOSE. Those two
    // files are rewritten by capture-lineups-fixture.yml every time it runs, and
    // src/Fixtures.fs records what happens to a check anchored on a captured
    // value: the tennis suite dropped 119 -> 117 when a recapture changed a
    // scoreline the assertions named. The bodies below are the SHAPES, which are
    // the contract; the captures exercise the real bytes in the render check.
    let served = """{"lineups":{"home":{"team_name":"H","formation":"4-4-2","confidence":0.8,"players":[{"name":"A","position":"G","jersey_number":1,"ai_score":0.7}],"substitutes":[]},"away":{"team_name":"A","players":[{"name":"B"}],"substitutes":[]}}"""
    let body status = sprintf """%s,"lineup_status":%s}""" served status
    let predicted = body "\"predicted\""
    let confirmed = body "\"confirmed\""
    let unstated = served + "}"
    let nulled = body "null"
    let blankStatus = body "\"\""
    let unknown = body "\"probable\""
    let emptySheet = """{"lineups":{},"lineup_status":"predicted"}"""
    let noKey = """{"lineup_status":"predicted"}"""
    let nullSheet = """{"lineups":null,"lineup_status":"predicted"}"""
    let garbage = """{"lineups":{"home":"""
    // A name on the sheet AND on the injury list, and the same shape without it.
    let clash =
        """{"lineup_status":"confirmed","lineups":{"home":{"team_name":"H","players":[{"name":"A"}],"substitutes":[]},"away":{"team_name":"A","players":[{"name":"B"}],"substitutes":[]}},"unavailable_players":{"home":[{"name":"A","status":"injured","reason":"Knee Injury"}],"away":[]}}"""
    let noClash =
        """{"lineup_status":"confirmed","lineups":{"home":{"team_name":"H","players":[{"name":"A"}],"substitutes":[]},"away":{"team_name":"A","players":[{"name":"B"}],"substitutes":[]}},"unavailable_players":{"home":[{"name":"Z","status":"injured","reason":"Knee Injury"}],"away":[]}}"""
    let clashUnstated =
        """{"lineups":{"home":{"team_name":"H","players":[{"name":"A"}],"substitutes":[]},"away":{"team_name":"A","players":[{"name":"B"}],"substitutes":[]}},"unavailable_players":{"home":[{"name":"A","status":"injured","reason":"Knee Injury"}],"away":[]}}"""

    let answerOf (json: string) = (Lineups.fromString json).Answer

    /// A real decoded side, so a `Sheet` can be constructed for the
    /// standings-iteration check below without hand-building a record.
    let aSide =
        match Lineups.sidesOf (answerOf predicted) with
        | Some(h, _) -> h
        | None -> failwith "the predicted fixture body must decode to two sides"

    let isPredictedSheet json =
        match answerOf json with
        | Lineups.Sheet(Lineups.Standing.Predicted, _, _) -> true
        | _ -> false

    let isConfirmedSheet json =
        match answerOf json with
        | Lineups.Sheet(Lineups.Standing.Confirmed, _, _) -> true
        | _ -> false

    let isAnySheet json =
        match answerOf json with
        | Lineups.Sheet _ -> true
        | _ -> false

    let is (expected: Lineups.Answer) json = answerOf json = expected

    [ // --- the two answers ------------------------------------------------
      Verify.check "a predicted body decodes as a PREDICTED sheet" isPredictedSheet predicted confirmed
      Verify.check "a confirmed body decodes as a CONFIRMED sheet" isConfirmedSheet confirmed predicted

      // --- the five non-answers, each refusing a different neighbour ------
      //
      // THE ONE THAT MATTERS MOST. `status-unrecognised` is the non-answer the
      // commissioning document does not name — it lists three. A decoder built
      // to three falls through on the fourth, and falling through means drawing
      // the sheet under whichever standing the fall-through lands on. A sheet
      // drawn as confirmed over a status nobody has seen is the fabrication the
      // document exists to prevent.
      Verify.check "an unrecognised status is NOT a sheet of a known kind"
          (fun json -> not (isAnySheet json))
          unknown
          predicted

      Verify.check "an unrecognised status KEEPS THE WORD, so the page can name it"
          (fun json ->
              match answerOf json with
              | Lineups.SheetOfUnknownKind(s, _, _) -> s = "probable"
              | _ -> false)
          unknown
          unstated

      Verify.check "an absent status is UNSTATED, never predicted"
          (fun json ->
              match answerOf json with
              | Lineups.SheetOfUnstatedKind _ -> true
              | _ -> false)
          unstated
          predicted

      Verify.check "a NULL status is unstated too, not a sheet"
          (fun json ->
              match answerOf json with
              | Lineups.SheetOfUnstatedKind _ -> true
              | _ -> false)
          nulled
          confirmed

      Verify.check "an EMPTY-STRING status is unstated as well — the third of Rule 99's four"
          (fun json ->
              match answerOf json with
              | Lineups.SheetOfUnstatedKind _ -> true
              | _ -> false)
          blankStatus
          predicted

      // --- the three fills that are not a sheet ---------------------------
      //
      // Each MustFail is one of the OTHER two, so none of these can pass by
      // being generically "not a sheet".
      Verify.check "an EMPTY lineups object is served-empty, not a missing key"
          (is Lineups.ServedEmpty)
          emptySheet
          noKey

      Verify.check "a MISSING lineups key is not-in-payload, not served-empty"
          (is Lineups.NotInPayload)
          noKey
          emptySheet

      Verify.check "an explicit NULL lineups is its own case, not served-empty"
          (is Lineups.ExplicitlyNull)
          nullSheet
          emptySheet

      Verify.check "...and not a missing key either"
          (is Lineups.ExplicitlyNull)
          nullSheet
          noKey

      // --- the failure -----------------------------------------------------
      //
      // A body that will not parse means the state is UNKNOWN. Rendering it as
      // an empty sheet tells the reader nobody has been named, which the payload
      // never said.
      Verify.check "a body that does not decode is UPSTREAM FAILED, not an empty sheet"
          (fun json ->
              match answerOf json with
              | Lineups.UpstreamFailed _ -> true
              | _ -> false)
          garbage
          emptySheet

      // --- the seven sentences differ -------------------------------------
      //
      // Task 3: the non-answers "must not render as a thin team sheet" and they
      // are not each other. If two of these ever collapse to the same string,
      // two different facts are being reported identically, which is the defect
      // in a different place.
      Verify.check "ALL SEVEN HEADLINES ARE DISTINCT"
          (fun (answers: Lineups.Answer list) ->
              let said = answers |> List.map Lineups.headline
              List.length (List.distinct said) = List.length said)
          [ answerOf predicted
            answerOf confirmed
            answerOf unstated
            answerOf unknown
            answerOf emptySheet
            answerOf noKey
            answerOf nullSheet ]
          [ answerOf predicted; answerOf predicted ]

      // None of the seven may say the phrase the relay's own source forbids.
      //
      // THIS CHECK FAILED ON ITS FIRST RUN, on the code it was written against,
      // and it is the reason `headline` no longer interpolates anything into
      // the failure sentence. The original wrote the upstream detail into its
      // prose, so `UpstreamFailed "no lineup announced"` produced a page that
      // said the phrase in its own voice — through a field the page does not
      // control. The sentences are fixed text now and the detail is a separate
      // diagnostic line.
      //
      // The predicate takes SENTENCES rather than answers so it has a
      // counterexample at all: once the sentences are fixed, no `Answer` can
      // produce the phrase, and a check with no reachable failure is the
      // toothless shape this harness refuses.
      Verify.check "NO headline says \"no lineup announced\""
          (fun (said: string list) ->
              said |> List.forall (fun t -> not (t.Contains "no lineup announced")))
          [ Lineups.headline (answerOf predicted)
            Lineups.headline (answerOf confirmed)
            Lineups.headline (answerOf unstated)
            Lineups.headline (answerOf unknown)
            Lineups.headline (answerOf emptySheet)
            Lineups.headline (answerOf noKey)
            Lineups.headline (answerOf nullSheet)
            Lineups.headline (Lineups.UpstreamFailed "no lineup announced") ]
          [ Lineups.headline (answerOf predicted)
            "the vendor reports no lineup announced for this fixture" ]

      // The specific defect, asserted directly: the upstream detail does not
      // reach the sentence.
      //
      // The assertion is "the detail does not APPEAR", which is weaker than
      // "the detail is not interpolated" for a detail that happens to be a
      // substring of the fixed wording — which is exactly what the MustFail
      // below is, and why it fails. That boundary is stated rather than left
      // for a reader to discover.
      Verify.check "an upstream detail does not reach the headline"
          (fun (detail: string) ->
              not ((Lineups.headline (Lineups.UpstreamFailed detail)).Contains detail))
          "the response did not decode: Expecting an object at $.lineups"
          "The request failed."

      // ...and it is still reported, in its own channel.
      Verify.check "the detail is REPORTED, in a diagnostic rather than in prose"
          (fun (a: Lineups.Answer) -> Option.isSome (Lineups.failureDetail a))
          (Lineups.UpstreamFailed "boom")
          (answerOf predicted)

      // A status is a token, not a sentence. The word survives so the page can
      // name what it refused; a sentence smuggled through the same field does
      // not survive intact.
      Verify.check "an unrecognised status survives as a TOKEN"
          (fun (raw: string) -> Lineups.safeToken raw = Some "probable")
          "probable"
          "probable lineup, per the vendor"

      Verify.check "a status with nothing token-shaped in it yields None, not an empty quote"
          (fun (raw: string) -> Option.isNone (Lineups.safeToken raw))
          "   ...   "
          "xi"

      // --- the mark is a property of the row ------------------------------
      Verify.check "a predicted sheet and a confirmed one carry DIFFERENT row marks"
          (fun (a: Lineups.Answer, b: Lineups.Answer) ->
              match Lineups.markFor a, Lineups.markFor b with
              | Some x, Some y -> x <> y
              | _ -> false)
          (answerOf predicted, answerOf confirmed)
          (answerOf predicted, answerOf predicted)

      // ADDED 2026-11-28 from field-tonight, whose mutation run found this: swapping which standing gets which mark passed every row above, because they
      // compare the two marks with each other and with the words, never with a direction.
      Verify.check "a predicted sheet is marked Unannounced and a confirmed one Announced, not the other way round"
          (fun (a: Lineups.Answer, b: Lineups.Answer) ->
              Lineups.markFor a = Some Lineups.Unannounced && Lineups.markFor b = Some Lineups.Announced)
          (answerOf predicted, answerOf confirmed)
          (answerOf confirmed, answerOf predicted)

      Verify.check "an answer with no players has NO row mark rather than a default one"
          (fun (a: Lineups.Answer) -> Option.isNone (Lineups.markFor a))
          (answerOf emptySheet)
          (answerOf predicted)

      Verify.check "a sheet of unstated kind is marked as such, not as either answer"
          (fun (a: Lineups.Answer) -> Lineups.markFor a = Some Lineups.KindNotStated)
          (answerOf unstated)
          (answerOf confirmed)

      // THE TWO CHECKS ABOVE COMPARE CASES, AND THE PAGE PRINTS WORDS.
      //
      // That gap was not noticed by reading. It was found by mutation
      // (`lineups-mark-says-one-thing`): changing `markWord Announced` from
      // "confirmed" to "predicted" left every check above green, because
      // `Unannounced <> Announced` is still true — while every row of a
      // CONFIRMED team sheet rendered the word "predicted". Which is the
      // commissioning document's opening sentence, arrived at through the one
      // layer its checks were not looking at.
      //
      // So the word is asserted as well as the case. A mark is only a treatment
      // if what it prints differs.
      Verify.check "THE THREE MARKS PRINT THREE DIFFERENT WORDS"
          (fun (marks: Lineups.RowMark list) ->
              let words = marks |> List.map Lineups.markWord
              List.length (List.distinct words) = List.length words)
          [ Lineups.Unannounced; Lineups.Announced; Lineups.KindNotStated ]
          [ Lineups.Unannounced; Lineups.Announced; Lineups.Unannounced ]

      Verify.check "...and a predicted sheet's WORD is not a confirmed sheet's"
          (fun (a: Lineups.Answer, b: Lineups.Answer) ->
              match Lineups.markFor a, Lineups.markFor b with
              | Some x, Some y -> Lineups.markWord x <> Lineups.markWord y
              | _ -> false)
          (answerOf predicted, answerOf confirmed)
          (answerOf predicted, answerOf predicted)

      // The colours are the redundant channel and must not collapse either —
      // same failure one layer over.
      Verify.check "...and they resolve to different palette tokens"
          (fun (a: Lineups.Answer, b: Lineups.Answer) ->
              match Lineups.markFor a, Lineups.markFor b with
              | Some x, Some y -> Lineups.markSemantic x <> Lineups.markSemantic y
              | _ -> false)
          (answerOf predicted, answerOf confirmed)
          (answerOf predicted, answerOf predicted)

      // EVERY standing, iterated rather than spelled out. A third `Standing`
      // added without a distinct word would pass the pairwise check above,
      // which only knows about two.
      //
      // The predicate takes the list so it HAS a counterexample: the property
      // holds for every real `Standing`, so a predicate over `Standing` alone
      // could not be made to fail and would have no teeth.
      Verify.check "EVERY standing yields a mark, and no two standings share a word"
          (fun (standings: Lineups.Standing list) ->
              let words =
                  standings
                  |> List.map (fun st -> Lineups.markFor (Lineups.Sheet(st, aSide, aSide)))
                  |> List.choose id
                  |> List.map Lineups.markWord
              List.length words = List.length standings
              && List.length (List.distinct words) = List.length words)
          Lineups.allStandings
          [ Lineups.Standing.Predicted; Lineups.Standing.Predicted ]

      // `hasPlayers` and `markFor` are two functions over the same seven cases
      // and they must agree. Disagreement is either a marked sheet with nothing
      // to mark, or rows drawn with no mark on them — the second being the
      // failure this whole surface exists to prevent.
      //
      // Expectations are carried in the input so a wrong one is a real
      // counterexample, rather than a property no list of answers can violate.
      Verify.check "hasPlayers and markFor AGREE on all seven answers"
          (fun (pairs: (Lineups.Answer * bool) list) ->
              pairs
              |> List.forall (fun (a, expected) ->
                  Lineups.hasPlayers a = expected
                  && Option.isSome (Lineups.markFor a) = expected))
          [ answerOf predicted, true
            answerOf confirmed, true
            answerOf unstated, true
            answerOf unknown, true
            answerOf emptySheet, false
            answerOf noKey, false
            answerOf nullSheet, false
            Lineups.UpstreamFailed "boom", false ]
          [ answerOf predicted, true
            answerOf emptySheet, true ]

      // --- the name seal ---------------------------------------------------
      //
      // A nameless row renders as a player who has not been announced, which the
      // payload did not say. The MustFail is a real name: a predicate that
      // dropped everything would pass the first half and fail here.
      Verify.check "a BLANK name is dropped rather than rendered as an empty row"
          (fun (raw: string) -> Option.isNone (Lineups.tryPlayerName raw))
          "   "
          "Kristijan Kahlina"

      Verify.check "an empty name is dropped too"
          (fun (raw: string) -> Option.isNone (Lineups.tryPlayerName raw))
          ""
          "A"

      Verify.check "a player with no usable name does not shorten the sheet silently"
          (fun json ->
              match Lineups.playersSeen (answerOf json) with
              | Some(h, _) -> h = 1
              | None -> false)
          predicted
          emptySheet

      // --- the score is sealed ---------------------------------------------
      //
      // There is no formatter for a SealedScore, so "the number is not printed"
      // is a compile-time property and cannot be asserted at runtime. What CAN
      // be asserted is the thing the seal exists to enable: presence, used as
      // corroboration and nothing else.
      Verify.check "a predicted sheet's players carry a model score"
          (fun json ->
              match Lineups.sidesOf (answerOf json) with
              | Some(h, _) -> h.Players |> List.forall (fun p -> Lineups.isScored p.Score)
              | None -> false)
          predicted
          emptySheet

      // --- corroboration reports, never overrides --------------------------
      Verify.check "a CONFIRMED sheet still carrying model scores is reported as a disagreement"
          (fun (json: string) -> not (List.isEmpty (Lineups.disagreements(Lineups.fromString json))))
          confirmed
          predicted

      // The standing itself is NOT changed by the disagreement. The vendor's
      // statement stands; the note is for the reader.
      Verify.check "...and the standing is NOT rewritten by it"
          isConfirmedSheet
          confirmed
          predicted

      // --- a name on both lists --------------------------------------------
      //
      // NOT HYPOTHETICAL. data/lineups-confirmed.json names Idan Toklomati in
      // Charlotte FC's starting eleven and lists him under unavailable_players
      // as "injured · Knee Injury" — on a CONFIRMED sheet, the kind this page
      // tells the reader is the names as submitted. Both halves rendered, side
      // by side, and nothing said so.
      //
      // The MustFail is the SAME SHAPE with a different name on the injury
      // list, so the check cannot pass by firing on any sheet that has an
      // unavailable list at all.
      Verify.check "A NAME ON THE SHEET AND ON THE INJURY LIST IS REPORTED"
          (fun (json: string) ->
              Lineups.disagreements (Lineups.fromString json)
              |> List.exists (fun n -> n.Contains "AND listed unavailable"))
          clash
          noClash

      // It is a fact about two lists, not about the standing, so it must fire
      // on a sheet whose kind the vendor never stated.
      Verify.check "...on a sheet of unstated kind too, where there is no standing to contradict"
          (fun (json: string) ->
              Lineups.disagreements (Lineups.fromString json)
              |> List.exists (fun n -> n.Contains "AND listed unavailable"))
          clashUnstated
          noClash

      // Reported, never resolved. Which half is wrong is the vendor's question
      // and dropping either would be this page answering it.
      Verify.check "...and NEITHER half is dropped — the player stays on the sheet"
          (fun (json: string) ->
              match Lineups.sidesOf (Lineups.fromString json).Answer with
              | Some(h, _) -> h.Players |> List.exists (fun p -> Lineups.playerName p.Name = "A")
              | None -> false)
          clash
          emptySheet

      Verify.check "...and stays on the injury list"
          (fun (json: string) ->
              (Lineups.fromString json).UnavailableHome
              |> List.exists (fun u -> Lineups.playerName u.Who = "A"))
          clash
          noClash ]

// ---------------------------------------------------------------------------
// Flow (docs/CC-CMD-2026-10-15-empowerment-metrics.md, Task 1). Every input is
// JSON text or a clock: the Verify tab prints inputs with %A, and Flow's
// verdict never exists outside its module as a value. A verdict is read back
// only through the witness, as its accessible name or its opacity, which is
// what a renderer would see.
// ---------------------------------------------------------------------------

let private flowRow (home: bool) (minute: int) (added: int) (xg: string) (extra: string) =
    let addedPart = if added > 0 then sprintf ",\"added\":%d" added else ""
    sprintf "{\"min\":%d%s,\"home\":%b,\"xg\":%s,\"type\":\"miss\",\"sit\":\"regular\"%s}" minute addedPart home xg extra

let private homeShot minute xg = flowRow true minute 0 xg ""
let private awayShot minute xg = flowRow false minute 0 xg ""
let private homeAdded minute added xg = flowRow true minute added xg ""

/// A stats.json body. The shotmap is newest-first, as BSD writes it.
let private flowStats (rows: string list) =
    sprintf "{\"event_id\":7001,\"shotmap\":[%s]}" (rows |> List.rev |> String.concat ",")

let private flowPeriod (text: string) (minute: int) (live: bool) (score: (int * int) option) =
    let scorePart =
        match score with
        | Some(h, a) -> sprintf ",\"home_score\":%d,\"away_score\":%d" h a
        | None -> ""
    sprintf "{\"type\":\"period\",\"text\":\"%s\",\"minute\":%d,\"is_live\":%b%s}" text minute live scorePart

let private flowIncidentsOf (eventId: int) (periods: string list) =
    sprintf "{\"event_id\":%d,\"incidents\":[%s]}" eventId (String.concat "," periods)

let private flowIncidents = flowIncidentsOf 7001

let private fullTime = flowIncidents [ flowPeriod "HT" 45 false (Some(0, 0)); flowPeriod "FT" 90 false (Some(1, 0)) ]
let private secondHalfLive = flowIncidents [ flowPeriod "HT" 45 false (Some(0, 0)); flowPeriod "Second half" 90 true (Some(0, 0)) ]
let private extraTimeLive =
    flowIncidents [ flowPeriod "HT" 45 false (Some(0, 0)); flowPeriod "FT" 90 false (Some(1, 1)); flowPeriod "Extra time" 120 true (Some(1, 1)) ]

/// The capture's own event row: kickoff 23:30 ET on 1 July, which is 03:30 UTC
/// on the 2nd, so a UTC-day reading of it would be a day late.
let private flowEventRow (id: int) = sprintf "{\"id\":%d,\"event_date\":\"2026-07-02T03:30:00Z\"}" id
let private flowNow = at "2026-07-10T12:00:00Z"

let private flowClock minute added : Flow.Clock = { Minute = minute; Added = added }

/// The witness for a capture of event 7001, through its kickoff (the only route).
let private flowWitness (rows: string list) (incidents: string) =
    Flow.witnessAfterKickoff (Flow.decodeCapture (flowStats rows) (Some incidents)) (flowEventRow 7001) flowNow

/// The accessible name a renderer would get. "no witness" when there is none.
let private flowLabel (rows: string list) (incidents: string) (clock: Flow.Clock) =
    match flowWitness rows incidents with
    | Some f -> Flow.ariaLabel f Flow.Home clock
    | None -> "no witness"

let private flowPulse (rows: string list) (clock: Flow.Clock) =
    match flowWitness rows fullTime with
    | Some f -> Flow.pulseStyle f Flow.Home clock
    | None -> "no witness"

let private disjointed = "Disjointed state active"
let private flowAt14 = "InFlow state active, sequential xG 0.42"

let private flowReads (rows: string list) (incidents: string option) (clock: Flow.Clock) =
    match Flow.readingAt (Flow.decodeCapture (flowStats rows) incidents) Flow.Home clock with
    | Flow.Recorded -> "recorded"
    | Flow.NotRead -> "not read"
    | Flow.NotRecorded -> "not recorded"

let private flowCensusOf (rows: string list) (incidents: string) =
    Flow.flowCensus (Flow.decodeCapture (flowStats rows) (Some incidents))

/// Read from a committed capture's raw text with a generic decoder, never
/// through Flow, so a row can set Flow's answer against something Flow did not
/// compute: the shotmap's row count, the capture's own event id, and the clock
/// of its latest shotmap row. -1 or None when the text has no such field.
let private rawShotRows (stats: string) =
    match Thoth.Json.Decode.fromString (Thoth.Json.Decode.field "shotmap" (Thoth.Json.Decode.list Thoth.Json.Decode.value)) stats with
    | Ok rows -> List.length rows
    | Error _ -> -1

let private rawEventId (stats: string) =
    match Thoth.Json.Decode.fromString (Thoth.Json.Decode.field "event_id" Thoth.Json.Decode.int) stats with
    | Ok id -> id
    | Error _ -> -1

let private rawLastShot (stats: string) : Flow.Clock option =
    let clock =
        Thoth.Json.Decode.object (fun get ->
            ({ Minute = get.Required.Field "min" Thoth.Json.Decode.int
               Added = get.Optional.Field "added" Thoth.Json.Decode.int |> Option.defaultValue 0 } : Flow.Clock))
    match Thoth.Json.Decode.fromString (Thoth.Json.Decode.field "shotmap" (Thoth.Json.Decode.list clock)) stats with
    | Ok [] -> None
    | Ok clocks -> Some(List.max clocks)
    | Error _ -> None

let private isRecorded (r: Flow.Reading) =
    match r with
    | Flow.Recorded -> true
    | Flow.NotRead -> false
    | Flow.NotRecorded -> false

let private flow () =
    let run = [ homeShot 10 "0.10"; homeShot 12 "0.12"; homeShot 14 "0.20" ]
    [ Verify.check "two own shots are not Flow"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = disjointed)
          [ homeShot 10 "0.10"; homeShot 12 "0.12" ]
          run

      Verify.check "three own shots make InFlow, carrying their summed xG"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = flowAt14)
          run
          [ homeShot 10 "0.10"; homeShot 14 "0.20" ]

      Verify.check "an opposing shot between ends the run"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = disjointed)
          [ homeShot 10 "0.10"; homeShot 12 "0.12"; awayShot 13 "0.05"; homeShot 14 "0.20" ]
          run

      Verify.check "an opposing shot of 0 xG ends the run too"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = disjointed)
          [ homeShot 10 "0.10"; homeShot 12 "0.12"; awayShot 13 "0"; homeShot 14 "0.20" ]
          run

      Verify.check "an own shot of 0 xG is not counted"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = disjointed)
          [ homeShot 10 "0.10"; homeShot 12 "0"; homeShot 14 "0.20" ]
          run

      Verify.check "an own shot of 0 xG does not reset the run"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = flowAt14)
          [ homeShot 10 "0.10"; homeShot 11 "0"; homeShot 12 "0.12"; homeShot 14 "0.20" ]
          [ homeShot 10 "0.10"; awayShot 11 "0"; homeShot 12 "0.12"; homeShot 14 "0.20" ]

      Verify.check "an estimated xG is counted at its value"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = flowAt14)
          [ homeShot 10 "0.10"; flowRow true 12 0 "0.12" ",\"xg_estimated\":true"; homeShot 14 "0.20" ]
          [ homeShot 10 "0.10"; flowRow true 12 0 "0.13" ",\"xg_estimated\":true"; homeShot 14 "0.20" ]

      Verify.check "a minute in which both teams shot breaks the run"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = disjointed)
          [ homeShot 10 "0.10"; homeShot 12 "0.12"; homeShot 13 "0.05"; awayShot 13 "0.05"; homeShot 14 "0.20" ]
          [ homeShot 10 "0.10"; homeShot 12 "0.12"; homeShot 13 "0.05"; homeShot 14 "0.20" ]

      Verify.check "the shots in a shared minute count for neither team"
          (fun rows -> flowLabel rows fullTime (flowClock 15 0) = disjointed)
          [ homeShot 13 "0.10"; awayShot 13 "0.05"; homeShot 14 "0.12"; homeShot 15 "0.20" ]
          [ homeShot 13 "0.10"; homeShot 14 "0.12"; homeShot 15 "0.20" ]

      Verify.check "a run does not cross half time"
          (fun (rows, clock) -> flowLabel rows fullTime clock = disjointed)
          ([ homeShot 44 "0.1"; homeAdded 45 2 "0.1"; homeShot 46 "0.1" ], flowClock 46 0)
          ([ homeShot 44 "0.1"; homeShot 45 "0.1"; homeAdded 45 2 "0.1" ], flowClock 45 2)

      Verify.check "first-half stoppage is still the first half"
          (fun (rows, clock) -> flowLabel rows fullTime clock = "InFlow state active, sequential xG 0.30")
          ([ homeShot 44 "0.1"; homeShot 45 "0.1"; homeAdded 45 2 "0.1" ], flowClock 45 2)
          ([ homeShot 44 "0.1"; homeAdded 45 2 "0.1"; homeShot 46 "0.1" ], flowClock 46 0)

      Verify.check "a second-half run starts at 46'"
          (fun rows -> flowLabel rows fullTime (flowClock 48 0) = "InFlow state active, sequential xG 0.30")
          [ homeAdded 45 1 "0.1"; homeAdded 45 2 "0.1"; homeShot 46 "0.1"; homeShot 47 "0.1"; homeShot 48 "0.1" ]
          [ homeAdded 45 1 "0.1"; homeAdded 45 2 "0.1"; homeShot 46 "0.1"; awayShot 47 "0.1"; homeShot 48 "0.1" ]

      Verify.check "InFlow ends at the half-time whistle, with no later shot needed"
          (fun clock -> flowLabel [ homeShot 43 "0.1"; homeShot 44 "0.1"; homeShot 45 "0.1" ] fullTime clock = disjointed)
          (flowClock 46 0)
          (flowClock 45 0)

      Verify.check "a run does not cross full time into extra time"
          (fun (rows, clock) -> flowLabel rows extraTimeLive clock = disjointed)
          ([ homeShot 89 "0.1"; homeAdded 90 3 "0.1"; homeShot 91 "0.1" ], flowClock 91 0)
          ([ homeShot 89 "0.1"; homeShot 90 "0.1"; homeAdded 90 3 "0.1" ], flowClock 90 3)

      Verify.check "a run does not cross extra time's own interval"
          (fun (rows, clock) -> flowLabel rows extraTimeLive clock = disjointed)
          ([ homeShot 104 "0.1"; homeAdded 105 1 "0.1"; homeShot 106 "0.1" ], flowClock 106 0)
          ([ homeShot 104 "0.1"; homeShot 105 "0.1"; homeAdded 105 1 "0.1" ], flowClock 105 1)

      Verify.check "a run in extra time's second period starts at 106'"
          (fun rows -> flowLabel rows extraTimeLive (flowClock 108 0) = "InFlow state active, sequential xG 0.30")
          [ homeAdded 105 1 "0.1"; homeShot 106 "0.1"; homeShot 107 "0.1"; homeShot 108 "0.1" ]
          [ homeAdded 105 1 "0.1"; homeShot 106 "0.1"; awayShot 107 "0.1"; homeShot 108 "0.1" ]

      Verify.check "a shot with no xG number leaves the capture unread"
          (fun rows -> flowReads rows (Some fullTime) (flowClock 12 0) = "not read")
          [ homeShot 10 "null"; homeShot 12 "0.1" ]
          [ homeShot 10 "0.1"; homeShot 12 "0.1" ]

      Verify.check "a numeric string where a minute belongs leaves the capture unread"
          (fun rows -> flowReads rows (Some fullTime) (flowClock 12 0) = "not read")
          [ "{\"min\":\"10\",\"home\":true,\"xg\":0.1,\"type\":\"miss\"}"; homeShot 12 "0.1" ]
          [ "{\"min\":10,\"home\":true,\"xg\":0.1,\"type\":\"miss\"}"; homeShot 12 "0.1" ]

      Verify.check "an own-goal row is not a shot by the side it names"
          (fun rows -> flowLabel rows fullTime (flowClock 14 0) = disjointed)
          [ homeShot 10 "0.10"; homeShot 12 "0.12"; flowRow true 14 0 "0.20" ",\"gtype\":\"own\"" ]
          [ homeShot 10 "0.10"; homeShot 12 "0.12"; flowRow true 14 0 "0.20" ",\"gtype\":\"regular\"" ]

      Verify.check "an own-goal row with no xG does not leave the capture unread"
          (fun rows -> flowReads rows (Some fullTime) (flowClock 12 0) = "recorded")
          [ flowRow true 10 0 "null" ",\"gtype\":\"own\""; homeShot 12 "0.1" ]
          [ flowRow true 10 0 "null" ",\"gtype\":\"regular\""; homeShot 12 "0.1" ]

      Verify.check "a shootout kick is not a shot in the match"
          (fun sit ->
              let kick m = flowRow true m 0 "0.79" (sprintf ",\"sit\":\"%s\"" sit)
              let n = flowCensusOf [ kick 122; kick 123; kick 124 ] extraTimeLive
              n.FlowRuns = 0 && n.ShootoutKicks = 3)
          "shootout"
          "penalty"

      Verify.check "a minute after an in-play capture's last shot is not recorded"
          (fun incidents -> flowReads [ homeShot 10 "0.1"; homeShot 20 "0.1" ] (Some incidents) (flowClock 30 0) = "not recorded")
          secondHalfLive
          fullTime

      Verify.check "a full-time marker extends the record only when it is at 90'"
          (fun minute ->
              let incidents = flowIncidents [ flowPeriod "HT" 45 false (Some(0, 0)); flowPeriod "FT" minute false (Some(1, 0)) ]
              flowReads [ homeShot 10 "0.1"; homeShot 20 "0.1" ] (Some incidents) (flowClock 30 0) = "not recorded")
          45
          90

      Verify.check "incidents of another event are not this capture's"
          (fun eventId ->
              let incidents = flowIncidentsOf eventId [ flowPeriod "HT" 45 false (Some(0, 0)); flowPeriod "FT" 90 false (Some(1, 0)) ]
              let c = Flow.decodeCapture (flowStats [ homeShot 10 "0.1"; homeShot 20 "0.1" ]) (Some incidents)
              Flow.readingAt c Flow.Home (flowClock 30 0) = Flow.NotRecorded && (Flow.flowCensus c).Stage = "mismatched")
          7002
          7001

      Verify.check "a shot past 90' in a full-time capture is still recorded"
          (fun clock -> flowReads [ homeShot 80 "0.1"; homeShot 92 "0.1" ] (Some fullTime) clock = "recorded")
          (flowClock 92 0)
          (flowClock 93 0)

      Verify.check "minute 0 is not a minute of the match"
          (fun clock -> flowReads [ homeShot 10 "0.1" ] (Some fullTime) clock = "not recorded")
          (flowClock 0 0)
          (flowClock 10 0)

      Verify.check "a full-time marker alone does not make a witness: the kickoff needs two FIELD days"
          (fun now ->
              (Flow.witnessAfterKickoff (Flow.decodeCapture (flowStats run) (Some fullTime)) (flowEventRow 7001) now).IsSome)
          (at "2026-07-03T04:30:00Z")
          (at "2026-07-03T03:59:00Z")

      Verify.check "the kickoff route needs two FIELD days for a capture taken in play too"
          (fun now ->
              (Flow.witnessAfterKickoff (Flow.decodeCapture (flowStats run) (Some secondHalfLive)) (flowEventRow 7001) now).IsSome)
          (at "2026-07-03T04:30:00Z")
          (at "2026-07-03T03:59:00Z")

      Verify.check "the kickoff route reads only the capture's own event row"
          (fun row -> (Flow.witnessAfterKickoff (Flow.decodeCapture (flowStats run) (Some secondHalfLive)) row flowNow).IsSome)
          (flowEventRow 7001)
          (flowEventRow 7002)

      Verify.check "a capture whose shots could not all be read gets no witness"
          (fun rows -> (flowWitness rows fullTime).IsNone)
          [ homeShot 10 "null"; homeShot 12 "0.1" ]
          [ homeShot 10 "0.1"; homeShot 12 "0.1" ]

      Verify.check "the pulse is the run's xG as an opacity"
          (fun rows -> flowPulse rows (flowClock 14 0) = "opacity: 0.42")
          run
          [ homeShot 10 "0.10"; homeShot 12 "0.12"; homeShot 14 "0.30" ]

      Verify.check "the pulse is capped at one xG"
          (fun rows -> flowPulse rows (flowClock 14 0) = "opacity: 1.00")
          [ homeShot 10 "0.5"; homeShot 12 "0.5"; homeShot 14 "0.5" ]
          run

      Verify.check "Disjointed draws nothing"
          (fun rows -> flowPulse rows (flowClock 14 0) = "")
          [ homeShot 10 "0.10"; homeShot 12 "0.12" ]
          run

      // The witness of an InFlow minute, printed every way a value can be: each
      // piece must be a type or case name, never the capture inside it or a
      // number. The counterexample is the capture's own JSON.
      Verify.check "a witness and a reading print as names, never what they hold"
          (fun (pieces: string list) ->
              pieces |> List.forall (fun p -> List.contains p [ "Finished"; "\"Finished\""; "Recorded"; "\"Recorded\"" ]))
          (match flowWitness run fullTime with
           | Some f when Flow.ariaLabel f Flow.Home (flowClock 14 0) = flowAt14 ->
               let r = Flow.readingAt (Flow.decodeCapture (flowStats run) (Some fullTime)) Flow.Home (flowClock 14 0)
               [ string f; sprintf "%A" f; sprintf "%O" f; $"{f}"; Fable.Core.JS.JSON.stringify f
                 string r; sprintf "%A" r; $"{r}"; Fable.Core.JS.JSON.stringify r ]
           | _ -> [ "no InFlow witness to print" ])
          [ Fable.Core.JS.JSON.stringify (flowStats run) ]

      Verify.check "a census counts every shot, read or not"
          (fun rows ->
              let n = flowCensusOf rows fullTime
              n.Shots = 3 && n.Positive = 2 && n.WithoutXg = 1 && not n.Read)
          [ homeShot 10 "0.1"; homeShot 12 "null"; homeShot 14 "0.2" ]
          [ homeShot 10 "0.1"; homeShot 12 "0.3"; homeShot 14 "0.2" ]

      Verify.check "a census counts estimated xG"
          (fun rows -> (flowCensusOf rows fullTime).Estimated = 1)
          [ homeShot 10 "0.1"; flowRow true 12 0 "0.12" ",\"xg_estimated\":true" ]
          [ homeShot 10 "0.1"; homeShot 12 "0.12" ]

      Verify.check "a census reports its breaks at each of the three boundaries"
          (fun rows ->
              let n = flowCensusOf rows extraTimeLive
              [ n.SeparatorsHalfTime; n.SeparatorsFullTime; n.SeparatorsExtraInterval
                n.FlowClosedAtHalfTime; n.FlowClosedAtFullTime; n.FlowClosedAtExtraInterval ] = [ 1; 1; 1; 1; 1; 1 ])
          [ homeShot 41 "0.1"; homeShot 42 "0.1"; homeShot 43 "0.1"; awayShot 50 "0.1"
            homeShot 88 "0.1"; homeShot 89 "0.1"; homeShot 90 "0.1"; awayShot 95 "0.1"
            homeShot 102 "0.1"; homeShot 103 "0.1"; homeShot 104 "0.1"; awayShot 110 "0.1" ]
          [ homeShot 41 "0.1"; homeShot 42 "0.1"; homeShot 43 "0.1"; awayShot 50 "0.1"
            homeShot 88 "0.1"; homeShot 89 "0.1"; homeShot 90 "0.1" ]

      Verify.check "a census counts every boundary a gap crosses"
          (fun rows ->
              let n = flowCensusOf rows extraTimeLive
              n.SeparatorsFullTime = 1 && n.SeparatorsExtraInterval = 1)
          [ homeShot 89 "0.1"; awayShot 110 "0.1" ]
          [ homeShot 89 "0.1"; awayShot 100 "0.1" ]

      Verify.check "a census closes every run exactly once"
          (fun rows ->
              let n = flowCensusOf rows fullTime
              n.FlowRuns = 3
              && n.FlowClosedByOpponent + n.FlowClosedByOpponentZeroXg + n.FlowClosedByShared + n.FlowClosedAtHalfTime
                 + n.FlowClosedAtFullTime + n.FlowClosedAtExtraInterval + n.FlowClosedAtExtraEnd + n.FlowClosedByCaptureEnd = 3)
          [ homeShot 10 "0.1"; homeShot 11 "0.1"; homeShot 12 "0.1"; awayShot 13 "0"
            homeShot 20 "0.1"; homeShot 21 "0.1"; homeShot 22 "0.1"; awayShot 23 "0.1"
            homeShot 30 "0.1"; homeShot 31 "0.1"; homeShot 32 "0.1" ]
          [ homeShot 10 "0.1"; homeShot 11 "0.1"; homeShot 12 "0.1"; awayShot 13 "0" ]

      Verify.check "a census does not count a run still open at an in-play capture's end as closed at a boundary"
          (fun rows -> (flowCensusOf rows secondHalfLive).FlowClosedAtHalfTime = 1)
          [ homeShot 43 "0.1"; homeShot 44 "0.1"; homeShot 45 "0.1"; homeShot 46 "0.1" ]
          [ homeShot 43 "0.1"; homeShot 44 "0.1"; homeShot 45 "0.1" ]

      Verify.check "a census names a run ended by a 0-xG opposing shot"
          (fun rows -> (flowCensusOf rows fullTime).FlowClosedByOpponentZeroXg = 1)
          [ homeShot 10 "0.1"; homeShot 11 "0.1"; homeShot 12 "0.1"; awayShot 13 "0" ]
          [ homeShot 10 "0.1"; homeShot 11 "0.1"; homeShot 12 "0.1"; awayShot 13 "0.05" ]

      // --- the committed captures (real bytes) ---------------------------------
      // Relational: the capture workflow rewrites all four files, so no row is
      // anchored to a value inside them. What a row sets Flow's answer against is
      // read from the raw text by rawShotRows, rawEventId or rawLastShot, never
      // by Flow. Every input is JSON text, an id or an option of text, as above.
      Verify.check "the committed finished capture is read, and every shotmap row is counted once"
          (fun (stats: string) ->
              let n = Flow.flowCensus (Flow.decodeCapture stats (Some(Fixtures.bsdFlowFinishedIncidents ())))
              n.Read && rawShotRows stats > 0 && n.Shots = rawShotRows stats)
          (Fixtures.bsdFlowFinishedStats ())
          (Fixtures.bsdFlowFinishedStatsXgNull ())

      // The full-time route to a recorded minute, on the vendor's own marker
      // rather than on flowPeriod's. The clock one added minute past the last
      // shot is covered by nothing but that marker.
      Verify.check "the finished capture's own FT marker records the clock just past its last shot; with no incidents file it is not recorded"
          (fun (incidents: string option) ->
              let stats = Fixtures.bsdFlowFinishedStats ()
              match rawLastShot stats with
              | Some last when last.Minute <= 90 ->
                  let past = { last with Added = last.Added + 1 }
                  let c = Flow.decodeCapture stats incidents
                  isRecorded (Flow.readingAt c Flow.Home past) && isRecorded (Flow.readingAt c Flow.Away past)
              | _ -> false)
          (Some(Fixtures.bsdFlowFinishedIncidents ()))
          None

      Verify.check "the finished capture's stats and incidents name one event; its stats beside the in-play capture's incidents do not"
          (fun (incidents: string) ->
              (Flow.flowCensus (Flow.decodeCapture (Fixtures.bsdFlowFinishedStats ()) (Some incidents))).Stage <> "mismatched")
          (Fixtures.bsdFlowFinishedIncidents ())
          (Fixtures.bsdFlowInPlayIncidents ())

      // The event id is the capture's own, read from its raw text. The kickoff
      // and `now` are flowEventRow's and flowNow's, eight FIELD days apart.
      Verify.check "the finished capture's own event id joins its event row to the witness; the in-play capture's id does not"
          (fun (eventId: int) ->
              let c = Flow.decodeCapture (Fixtures.bsdFlowFinishedStats ()) (Some(Fixtures.bsdFlowFinishedIncidents ()))
              Option.isSome (Flow.witnessAfterKickoff c (flowEventRow eventId) flowNow))
          (rawEventId (Fixtures.bsdFlowFinishedStats ()))
          (rawEventId (Fixtures.bsdFlowInPlayStats ()))

      // What a renderer would receive, minute by minute, on a real match. The
      // labels and pulses are computed here and only compared, never returned.
      Verify.check "through the witness, minutes 1-90 of the finished capture name both teams in a sanctioned form, InFlow at least once and exactly where the pulse draws"
          (fun (stats: string) ->
              let c = Flow.decodeCapture stats (Some(Fixtures.bsdFlowFinishedIncidents ()))
              match Flow.witnessAfterKickoff c (flowEventRow (rawEventId stats)) flowNow with
              | None -> false
              | Some f ->
                  let readings =
                      [ for side in [ Flow.Home; Flow.Away ] do
                            for minute in 1..90 do
                                let clock = flowClock minute 0
                                yield Flow.ariaLabel f side clock, Flow.pulseStyle f side clock ]
                  let inFlow (label: string) = label.StartsWith "InFlow state active, sequential xG "
                  let sanctioned (label: string) =
                      label = disjointed
                      || label = "Flow not recorded at this minute"
                      || label = "Flow not read"
                      || System.Text.RegularExpressions.Regex.IsMatch(label, @"^InFlow state active, sequential xG \d+\.\d\d$")
                  readings |> List.forall (fun (label, pulse) -> sanctioned label && (inFlow label = (pulse <> "")))
                  && readings |> List.exists (fun (label, _) -> inFlow label))
          (Fixtures.bsdFlowFinishedStats ())
          (Fixtures.bsdFlowFinishedStatsXgNull ()) ]

// Gravity Well (NFL) and the vintage-typed frames it is decoded through.
//
// INLINE ENVELOPES, NOT THE CAPTURE, and for two reasons beyond the lineups
// one above. The capture is 1.8 MB, and every Fixtures path is fetched when
// the Verify tab opens. And this panel prints each row's must-hold input as
// visible text: an input built from wells would put drawn counts and
// accessible names in a <dd>, where the 2026-10-15 ADR-002 ruling allows them
// only in aria-label. So every input below is envelope text or a season; the
// wells, labels and encodings are computed INSIDE the predicates. What only
// the whole capture can show (every play accounted for, conservation on all
// 489 measured plays) is scripts/gravity-census.mjs.
//
// PLAY 1, the shape most rows read (yards, offense-right):
//
//   snap      C50 (50,26)  WR1 (49,5)  WR2 (49,48)  WR3 (49,30)  RB4 (45,26)
//             CB11 (61,6)  CB12 (61,47)  SS13 (62,40)  ILB14 (55,30)
//   release   C50 (49,26)  WR1 (60,10)  WR2 (60,45)  WR3 (56,30)  RB4 (50,20)
//             CB11 (62,12) CB12 (62,40)  SS13 (70,14)  ILB14 (57,31)
//
// The line is C50's snap x, 50. RB4 at the release is exactly on it, so he is
// not a route runner. Nearest runner at the release: CB11 WR1, CB12 WR2, SS13
// WR1, ILB14 WR3; at the snap: CB11 WR1, CB12 WR2, SS13 WR2, ILB14 WR3. So
// SS13 moved from WR2 to WR1: WR1 drew 1 of 4, WR2 ceded 1, WR3 is level.
// ---------------------------------------------------------------------------

let private gravityWell () : Verify.Sealed list =
    let season (year: int) = year * 1<Vintage.season>
    let current = season 2026
    let shown = season 2022

    let player (nflId: int, pos: string, side: string, x: float, y: float) =
        sprintf """{"nflId":%d,"team":"%s","pos":"%s","side":"%s","x":%s,"y":%s}"""
            nflId (if side = "offense" then "OFF" else "DEF") pos side (string x) (string y)
    let row (gameId: int) (playId: int) (event: string) players =
        sprintf """{"gameId":%d,"playId":%d,"event":"%s","players":[%s]}"""
            gameId playId event (players |> List.map player |> String.concat ",")
    let envelopeWith (head: string) (frame: string) (units: string) (rows: string list) =
        sprintf """{%s"coordinateConvention":{"frame":"%s","units":"%s"},"data":[%s]}"""
            head frame units (String.concat "," rows)
    let stated = "\"season\":2022,\"sourceDataset\":\"suite inline\","
    let envelope rows = envelopeWith stated "offense-right" "yards" rows
    let moved (nflId: int) (x: float) players =
        players |> List.map (fun (id, pos, side, px, py) -> if id = nflId then (id, pos, side, x, py) else (id, pos, side, px, py))
    let without (nflId: int) players = players |> List.filter (fun (id, _, _, _, _) -> id <> nflId)

    let snap1 =
        [ 50, "C", "offense", 50.0, 26.0
          1, "WR", "offense", 49.0, 5.0
          2, "WR", "offense", 49.0, 48.0
          3, "WR", "offense", 49.0, 30.0
          4, "RB", "offense", 45.0, 26.0
          11, "CB", "defense", 61.0, 6.0
          12, "CB", "defense", 61.0, 47.0
          13, "SS", "defense", 62.0, 40.0
          14, "ILB", "defense", 55.0, 30.0 ]
    let release1 =
        [ 50, "C", "offense", 49.0, 26.0
          1, "WR", "offense", 60.0, 10.0
          2, "WR", "offense", 60.0, 45.0
          3, "WR", "offense", 56.0, 30.0
          4, "RB", "offense", 50.0, 20.0
          11, "CB", "defense", 62.0, 12.0
          12, "CB", "defense", 62.0, 40.0
          13, "SS", "defense", 70.0, 14.0
          14, "ILB", "defense", 57.0, 31.0 ]
    let rows1 = [ row 1 1 "ball_snap" snap1; row 1 1 "pass_forward" release1 ]
    let play1 = envelope rows1
    // Nobody moved between the instants (the snapper keeps his snap spot): the
    // play has no counterfactual difference, so every route runner is Level.
    let still = envelope [ row 1 1 "ball_snap" (moved 50 50.0 release1); row 1 1 "pass_forward" release1 ]
    // Only one route runner past the line.
    let sole = envelope [ row 1 1 "ball_snap" snap1; row 1 1 "pass_forward" (release1 |> moved 2 48.0 |> moved 3 48.0) ]
    // A second C at the snap, behind the first, and the same with him ahead.
    let twoCentres x = envelope [ row 1 1 "ball_snap" (snap1 @ [ 51, "C", "offense", x, 24.3 ]); row 1 1 "pass_forward" release1 ]
    // Six plays, each refused for a different reason, in the order tested.
    let refusals (ilbAtSnap: bool) =
        [ row 2 1 "ball_snap" snap1
          row 2 2 "pass_forward" release1
          row 2 3 "ball_snap" (without 50 snap1)
          row 2 3 "pass_forward" release1
          row 2 4 "ball_snap" snap1
          row 2 4 "pass_forward" (release1 |> moved 1 48.0 |> moved 2 48.0 |> moved 3 48.0)
          row 2 5 "ball_snap" snap1
          row 2 5 "pass_forward" (release1 |> moved 11 49.0 |> moved 12 49.0 |> moved 13 49.0 |> moved 14 49.0)
          row 2 6 "ball_snap" (if ilbAtSnap then snap1 else without 14 snap1)
          row 2 6 "pass_forward" release1 ]

    let decoded (text: string) = Gridiron.decodeFrames current text
    let unitPayload (text: string) = Vintage.decodeEnvelope current (Thoth.Json.Decode.succeed ()) text
    let onlyPlay (text: string) =
        match decoded text |> Result.map (Vintage.valueAt shown) with
        | Ok(Ok [ play ]) -> Some play
        | _ -> None
    let results (text: string) =
        match decoded text with
        | Ok t ->
            match Gravity.measuredAt shown t with
            | Ok measured -> measured |> List.map (fun m -> m.Result)
            | Error _ -> []
        | Error _ -> []
    let archive (text: string) =
        match decoded text with
        | Ok t -> Gravity.archivedAt shown t
        | Error _ -> None
    let names (text: string) (ids: int list) =
        match archive text with
        | Some a -> ids |> List.map (Gravity.accessibleName a 1 1)
        | None -> []
    let drawnIn (name: string) =
        let marker = "defenders drawn "
        match name.IndexOf marker with
        | -1 -> None
        | i ->
            let rest = name.Substring(i + marker.Length)
            Some(int (rest.Substring(0, rest.IndexOf ' ')))
    let refusedAs (fragment: string) (text: string) =
        match decoded text with
        | Error(Vintage.Malformed m) -> m.Contains fragment
        | _ -> false
    let printings (values: obj list) =
        values |> List.collect (fun v -> [ string v; sprintf "%A" v; $"{v}"; Fable.Core.JS.JSON.stringify v ])
    let trackedPrinted =
        match decoded play1 with
        | Ok t -> printings [ box t ]
        | Error _ -> []
    let wellsPrinted =
        match decoded play1 with
        | Ok t ->
            let wells =
                match Gravity.measuredAt shown t with
                | Ok measured ->
                    measured
                    |> List.collect (fun m ->
                        match m.Result with
                        | Gravity.Measured receivers -> receivers |> List.map (fun r -> box r.Well)
                        | Gravity.Unmeasured _ -> [])
                | Error _ -> []
            printings (wells @ (Gravity.archivedAt shown t |> Option.toList |> List.map box))
        | Error _ -> []
    let unquoted (s: string) = s.Trim('"')

    [ // --- the envelope: what stamps a value with its season ---------------
      Verify.check "an envelope with no season is refused, never stamped with the current year"
          (fun (text: string) -> decoded text = Error Vintage.NoSeason)
          (envelopeWith "\"sourceDataset\":\"suite inline\"," "offense-right" "yards" rows1)
          play1

      // Thoth's integer decoder parses "2022" as 2022. The builder writes a
      // number, so a string is a different payload, refused rather than read.
      Verify.check "a season written as a string is refused, not parsed into a stamp"
          (fun (text: string) ->
              match unitPayload text with
              | Error(Vintage.Malformed m) -> m.Contains "season is not a JSON number"
              | _ -> false)
          """{"season":"2022","sourceDataset":"suite inline"}"""
          """{"season":2022,"sourceDataset":"suite inline"}"""

      Verify.check "a missing or blank sourceDataset is refused"
          (fun (texts: string list) -> texts |> List.forall (fun text -> unitPayload text = Error Vintage.NoSourceDataset))
          [ """{"season":2022}"""; """{"season":2022,"sourceDataset":""}"""; """{"season":2022,"sourceDataset":"  "}""" ]
          [ """{"season":2022,"sourceDataset":"suite inline"}""" ]

      Verify.check "a season later than the current one is refused, not stamped current"
          (fun (now: int<Vintage.season>) ->
              match Gridiron.decodeFrames now play1 with
              | Error(Vintage.FutureSeason _) -> true
              | _ -> false)
          (season 2021)
          (season 2022)

      Verify.check "an earlier season is an archive; the current season is not, whatever season is asked"
          (fun (cases: (int<Vintage.season> * int<Vintage.season> * bool) list) ->
              cases
              |> List.forall (fun (now, asked, expected) ->
                  match Gridiron.decodeFrames now play1 with
                  | Ok t -> (Vintage.archiveAt asked t).IsSome = expected
                  | Error _ -> false))
          [ season 2026, season 2022, true
            season 2022, season 2022, false
            season 2026, season 2026, false
            season 2026, season 2021, false ]
          [ season 2022, season 2022, true ]

      Verify.check "a tracked value is released only at its own season"
          (fun (asked: int<Vintage.season>) ->
              match decoded play1 with
              | Ok t -> Result.isOk (Vintage.valueAt asked t)
              | Error _ -> false)
          (season 2022)
          (season 2026)

      Verify.check "a month belongs to the NFL season by the August rule"
          (fun (cases: (int * int * int) list) ->
              cases |> List.forall (fun (year, month, expected) -> Vintage.nflSeasonOf year month = season expected))
          [ 2027, 1, 2026; 2026, 7, 2025; 2026, 8, 2026; 2026, 12, 2026 ]
          [ 2027, 1, 2027 ]

      Verify.check "a tracked value prints its type name and nothing it carries"
          (fun (printed: string list) ->
              not printed.IsEmpty && printed |> List.forall (fun p -> unquoted p = "Vintage.Tracked"))
          trackedPrinted
          [ "Tracked ([{ GameId = 1; PlayId = 1; Snapped = Some [...] }], Archive 2022)" ]

      // --- the frames payload: refused by name, never read past -----------
      Verify.check "a coordinate frame other than offense-right, or units other than yards, is refused by name"
          (fun (texts: string list) -> texts |> List.forall (refusedAs "coordinateConvention."))
          [ envelopeWith stated "raw" "yards" rows1; envelopeWith stated "offense-right" "meters" rows1 ]
          [ play1 ]

      Verify.check "an event this decoder does not read is refused, not read as another"
          (refusedAs "event pass_arrived")
          (envelope [ row 1 1 "ball_snap" snap1; row 1 1 "pass_arrived" release1 ])
          play1

      Verify.check "a play carrying the same event twice is refused, not resolved"
          (refusedAs "same event twice")
          (envelope [ row 1 1 "ball_snap" snap1; row 1 1 "ball_snap" snap1; row 1 1 "pass_forward" release1 ])
          play1

      Verify.check "a side other than offense or defense is refused, not guessed"
          (refusedAs "neither offense nor defense")
          (envelope
              [ row 1 1 "ball_snap" (snap1 |> List.map (fun (id, pos, side, x, y) -> if id = 11 then (id, pos, "special", x, y) else (id, pos, side, x, y)))
                row 1 1 "pass_forward" release1 ])
          play1

      // --- the geometry ----------------------------------------------------
      Verify.check "past the line means strictly beyond the snapper's x at the snap"
          (fun (text: string) ->
              match onlyPlay text with
              | Some play ->
                  match play.Snapped |> Option.bind Gridiron.snapperAt, play.Released with
                  | Some line, Some released ->
                      let past = released |> List.map (fun p -> p.NflId, Gridiron.pastLine (Gridiron.toScrimmage line p.At))
                      past = [ 50, false; 1, true; 2, true; 3, true; 4, false; 11, true; 12, true; 13, true; 14, true ]
                  | _ -> false
              | None -> false)
          play1
          (envelope [ row 1 1 "ball_snap" snap1; row 1 1 "pass_forward" (moved 4 50.5 release1) ])

      Verify.check "the snapper is the forward-most offensive C at the snap"
          (fun (text: string) ->
              match onlyPlay text |> Option.bind (fun play -> play.Snapped) with
              | Some snapped ->
                  match Gridiron.snapperAt snapped, snapped |> List.tryFind (fun p -> p.NflId = 50) with
                  | Some line, Some c50 -> float (Gridiron.distanceSq line c50.At) = 0.0
                  | _ -> false
              | None -> false)
          (twoCentres 49.4)
          (twoCentres 50.6)

      // --- which plays are measured, and why the others are not -----------
      Verify.check "every unmeasurable play names its own reason, in a fixed order"
          (fun (text: string) ->
              let expected =
                  [ Gravity.Unmeasured Gravity.NoReleaseFrame
                    Gravity.Unmeasured Gravity.NoSnapFrame
                    Gravity.Unmeasured Gravity.NoSnapper
                    Gravity.Unmeasured Gravity.NoRouteRunner
                    Gravity.Unmeasured Gravity.NoCoverage
                    Gravity.Unmeasured(Gravity.MissingAtSnap 14) ]
              results text = expected)
          (envelope (refusals false))
          (envelope (refusals true))

      Verify.check "a lone route runner is SoleRouteRunner, not a zero"
          (fun (text: string) -> results text = [ Gravity.Unmeasured Gravity.SoleRouteRunner ])
          sole
          play1

      Verify.check "the census accounts for every play exactly once"
          (fun (text: string) ->
              match decoded text with
              | Ok t ->
                  match Gravity.gravityCensus shown t with
                  | Ok c ->
                      c.Plays = 7 && c.MeasuredPlays = 1 && c.NoReleaseFramePlays = 1 && c.NoSnapFramePlays = 1
                      && c.NoSnapperPlays = 1 && c.NoRouteRunnerPlays = 1 && c.NoCoveragePlays = 1
                      && c.MissingAtSnapPlays = 1 && c.ConservationFailures = 0
                  | Error _ -> false
              | Error _ -> false)
          (envelope (rows1 @ refusals false))
          (envelope (refusals false))

      // --- the wells ------------------------------------------------------
      Verify.check "the receiver who gains a defender is Drawing and the one who loses him is Ceding"
          (fun (text: string) ->
              let expected =
                  [ Some "Drawing state active, defenders drawn 1 of 4"
                    Some "Ceding state active, defenders drawn -1 of 4"
                    Some "Level state active, defenders drawn 0 of 4"
                    Some "NotRouteRunner state active" ]
              names text [ 1; 2; 3; 4 ] = expected)
          play1
          still

      Verify.check "drawn cancels within a play: one receiver's gain is another's loss"
          (fun (text: string) ->
              let drawn = names text [ 1; 2; 3; 4 ] |> List.choose id |> List.choose drawnIn
              not drawn.IsEmpty && List.sum drawn = 0 && drawn |> List.exists (fun d -> d <> 0))
          play1
          still

      // --- what may reach the page ----------------------------------------
      Verify.check "Drawing, Level, Ceding and NotRouteRunner are drawn four different ways"
          (fun (text: string) ->
              match archive text with
              | Some a ->
                  let drawnAs = [ 1; 2; 3; 4 ] |> List.map (Gravity.encodeWell a 1 1)
                  let expected =
                      [ Some { Gravity.Opacity = 0.25; Gravity.Shape = Gravity.Expanding }
                        Some { Gravity.Opacity = 0.25; Gravity.Shape = Gravity.Contracting }
                        Some { Gravity.Opacity = 0.0; Gravity.Shape = Gravity.Steady }
                        None ]
                  List.length (List.distinct drawnAs) = 4 && drawnAs = expected
              | None -> false)
          play1
          still

      Verify.check "the gravity witness is granted to an archive season at that season, and to nothing else"
          (fun (cases: (int<Vintage.season> * int<Vintage.season> * bool) list) ->
              cases
              |> List.forall (fun (now, asked, expected) ->
                  match Gridiron.decodeFrames now play1 with
                  | Ok t -> (Gravity.archivedAt asked t).IsSome = expected
                  | Error _ -> false))
          [ season 2026, season 2022, true
            season 2022, season 2022, false
            season 2026, season 2026, false
            season 2027, season 2026, false ]
          [ season 2022, season 2022, true ]

      Verify.check "a well and its witness print their type names and nothing they carry"
          (fun (printed: string list) ->
              List.contains "Gravity.Archived" printed
              && List.contains "Gravity.Well" printed
              && printed |> List.forall (fun p -> unquoted p = "Gravity.Well" || unquoted p = "Gravity.Archived"))
          wellsPrinted
          [ "Drawing { AtRelease = 2; AtSnap = 1; Coverage = 4 }" ] ]

// Second Wind (NHL). CC-CMD 2026-10-15 Task 3, src/Stamina.fs.
//
// Every input below is a raw shape: counts, clock strings, JSON text. None is a
// reading or a label, so the Verify tab never prints one. Boundary values are
// written here as literals and never read from the module, so a threshold
// mutation cannot move a row's input along with the code it breaks.
//
// Every classification goes the whole way: a synthetic finished game is
// decoded, windowed, witnessed, and read through `staminaLabel` or
// `staminaMark`, which are the only ways a reading leaves the module.
//
// The "declining" population (1250 first, 1000 last in every band, an expected
// last-third share of 4/9) is a TEST INPUT. The measured 2025-26 population is
// not declining under this measure: last/first is 1.06, 1.00 and 1.04 across
// the three bands (premise run 38962367310).
// ---------------------------------------------------------------------------

let private secondWind () =
    let clock (seconds: int) = sprintf "%02d:%02d" (seconds / 60) (seconds % 60)
    let play (key: string) (details: string) (period: int) (at: string) =
        sprintf """{"typeDescKey":"%s","periodDescriptor":{"number":%d},"timeInPeriod":"%s","details":{%s}}""" key period at details
    let shot (player: int) (period: int) (at: string) = play "shot-on-goal" (sprintf "\"shootingPlayerId\":%d" player) period at
    let goal (player: int) (period: int) (at: string) = play "goal" (sprintf "\"scoringPlayerId\":%d" player) period at
    let penalty (player: int) (period: int) (at: string) = play "penalty" (sprintf "\"committedByPlayerId\":%d" player) period at
    let skater (id: int) (position: string) = sprintf """{"playerId":%d,"positionCode":"%s"}""" id position
    let game (state: string) (scored: bool) (plays: string list) (roster: string list) =
        sprintf """{"id":1,"gameType":2,"gameState":"%s",%s"plays":[%s],"rosterSpots":[%s]}"""
            state
            (if scored then "\"homeTeam\":{\"score\":3},\"awayTeam\":{\"score\":2}," else "")
            (String.concat "," plays)
            (String.concat "," roster)
    let row (gameId: int) (typeCode: int) (player: int) (period: int) (from: string) (until: string) =
        sprintf """{"gameId":%d,"typeCode":%d,"playerId":%d,"period":%d,"startTime":"%s","endTime":"%s"}""" gameId typeCode player period from until
    let chartWith (total: int) (rows: string list) = sprintf """{"data":[%s],"total":%d}""" (String.concat "," rows) total
    let chart (rows: string list) = chartWith (List.length rows) rows
    // Player 10's period-3 shifts, 40 s each: 120 s of regulation ice.
    let third = [ row 1 517 10 3 "00:00" "00:40"; row 1 517 10 3 "05:00" "05:40"; row 1 517 10 3 "10:00" "10:40" ]

    let windowed (pbpJson: string) (chartJson: string) : Stamina.Windowed option =
        match Stamina.staminaPlayByPlay pbpJson, Stamina.staminaShifts chartJson with
        | Ok p, Ok c ->
            match Stamina.staminaPlayerGames p c with
            | Ok w -> Some w
            | Error _ -> None
        | _ -> None
    let countsOf (player: int) (w: Stamina.Windowed option) =
        w
        |> Option.bind (fun w -> w.Players |> List.tryFind (fun g -> g.Player = player))
        |> Option.map (fun g -> g.FirstThird, g.LastThird)
    let coverageOf (clockShift: int) (plays: string list) (rows: string list) : Stamina.CreditCoverage option =
        match Stamina.staminaPlayByPlay (game "OFF" true plays [ skater 10 "C" ]), Stamina.staminaShifts (chart rows) with
        | Ok p, Ok c -> Some(Stamina.staminaCoverage clockShift p c)
        | _ -> None

    let pg (toi: int) (first: int) (last: int) : Stamina.PlayerGame =
        { Stamina.OfGame = 0; Player = 0; RegulationToi = toi; FirstThird = first; LastThird = last }
    let population (spec: (int * int * int) list) = Stamina.staminaCurve (spec |> List.map (fun (toi, first, last) -> pg toi first last))
    let everyBand (first: int) (last: int) = [ 600, first, last; 900, first, last; 1200, first, last ]
    let declining = everyBand 1250 1000
    let level = everyBand 1000 1000

    // One skater with `toi` seconds of regulation ice in a single P1 shift,
    // `first` attempts at 00:01 and `last` attempts one second before his
    // shift ends, in a game the vendor says is OFF with both scores.
    let finishedWith (toi: int) (first: int) (last: int) : Stamina.FinishedGame option =
        let plays = List.replicate first (shot 10 1 "00:01") @ List.replicate last (shot 10 1 (clock (toi - 1)))
        match Stamina.staminaPlayByPlay (game "OFF" true plays [ skater 10 "C" ]), Stamina.staminaShifts (chart [ row 1 517 10 1 "00:00" (clock toi) ]) with
        | Ok p, Ok c -> Stamina.staminaWitness p c
        | _ -> None
    let labelOf spec (toi: int, first: int, last: int) : string option =
        match population spec, finishedWith toi first last with
        | Ok curve, Some finished -> Stamina.staminaLabel curve finished 10
        | _ -> None
    let stateOf spec reading = labelOf spec reading |> Option.map (fun (label: string) -> label.Split(' ').[0])
    let markOf spec (toi: int, first: int, last: int) : Stamina.Mark option =
        match population spec, finishedWith toi first last with
        | Ok curve, Some finished -> Stamina.staminaMark curve finished 10
        | _ -> None

    let witnessed (state: string) (scored: bool) : bool option =
        match Stamina.staminaPlayByPlay (game state scored [ shot 10 1 "00:10" ] [ skater 10 "C" ]), Stamina.staminaShifts (chart [ row 1 517 10 1 "00:00" "00:40" ]) with
        | Ok p, Ok c -> Some(Stamina.staminaWitness p c |> Option.isSome)
        | _ -> None

    [ // --- the reading: Insufficient, and the two denominators ------------
      Verify.check "below the fewest attempts at which BOTH verdicts are reachable the reading is Insufficient, naming the count"
          (fun (toi, first, last) ->
              labelOf declining (toi, first, last) = Some(sprintf "Insufficient state active, %d attempts in the first and last thirds" (first + last)))
          (900, 0, 6)
          (900, 0, 7)

      Verify.check "Insufficient is a sibling of TrailingRate, not a fall-through to it, and draws no tick"
          (fun reading -> stateOf declining reading = Some "Insufficient" && markOf declining reading = Some Stamina.TrackOnly)
          (900, 6, 0)
          (900, 7, 0)

      Verify.check "SecondWind and TrailingRate each need their own tail at 2.5% against the band's expected share"
          (fun (toward, away) -> stateOf declining toward = Some "SecondWind" && stateOf declining away = Some "TrailingRate")
          ((900, 1, 7), (900, 8, 0))
          ((900, 2, 6), (900, 7, 1))

      Verify.check "flat is not the null: level thirds against a band whose last third is lower read SecondWind"
          (fun reading -> stateOf declining reading = Some "SecondWind")
          (900, 200, 200)
          (900, 222, 178)

      Verify.check "level thirds against a level band read PopulationRate, a case of its own and not TrailingRate"
          (fun (bandFirst, bandLast) -> stateOf (everyBand bandFirst bandLast) (900, 200, 200) = Some "PopulationRate")
          (1000, 1000)
          (1250, 1000)

      Verify.check "a band's expected share, its last-to-first ratio and its fewest readable attempts come from its own counts"
          (fun (bandFirst, bandLast) ->
              match population (everyBand bandFirst bandLast) with
              | Ok curve ->
                  let readings = Stamina.staminaBands curve
                  List.length readings = 3
                  && readings
                     |> List.forall (fun b ->
                         abs (b.ExpectedShare - 1000.0 / 2250.0) < 1e-12 && abs (b.PopulationRatio - 0.8) < 1e-12 && b.EligibleFrom = 7)
              | Error _ -> false)
          (1250, 1000)
          (1000, 1000)

      // Bands by position: 0 under 720 s, 1 from 720 to 1079 s, 2 from 1080 s.
      Verify.check "bands cut at 12 and 18 minutes of regulation ice"
          (fun (cases: (int * int) list) ->
              let bands = [ Stamina.Band.Under12; Stamina.Band.From12To18; Stamina.Band.From18 ]
              cases |> List.forall (fun (toi, band) -> Stamina.staminaBand toi = List.item band bands))
          [ 719, 0; 720, 1; 1079, 1; 1080, 2 ]
          [ 720, 0 ]

      Verify.check "a population curve exists only when every band has 1000 attempts in each third, and the curves these rows use clear it"
          (fun (specs: (int * int * int) list list) -> specs |> List.forall (fun spec -> Result.isOk (population spec)))
          [ declining; level ]
          [ declining; [ 600, 999, 1000; 900, 1000, 1000; 1200, 1000, 1000 ] ]

      Verify.check "1300 attempts all in the first third is not SecondWind: the tails do not underflow to zero"
          (fun reading ->
              match stateOf declining reading with
              | Some state -> state <> "SecondWind"
              | None -> false)
          (900, 1300, 0)
          (900, 0, 1300)

      // --- the two projections ---------------------------------------------
      Verify.check "a label is the state's name and the counts that produced it, and nothing else"
          (fun reading -> labelOf declining reading = Some "SecondWind state active, last third 7 attempts against 3.6 expected")
          (900, 1, 7)
          (900, 2, 6)

      Verify.check "a verdict's mark is the band's expected share and the skater's observed share, drawn at full strength"
          (fun reading ->
              match markOf declining reading with
              | Some(Stamina.Ticks(expected, observed, opacity)) ->
                  abs (expected - 1000.0 / 2250.0) < 1e-12 && abs (observed - 0.875) < 1e-12 && opacity = 1.0
              | _ -> false)
          (900, 1, 7)
          (900, 2, 6)

      // --- windows over the skater's own ice time ---------------------------
      Verify.check "the first third ends before one third of the skater's regulation ice, not of the game clock"
          (fun at -> countsOf 10 (windowed (game "OFF" true [ shot 10 3 at ] [ skater 10 "C" ]) (chart third)) |> Option.map fst = Some 1)
          "00:39"
          "00:40"

      Verify.check "the last third begins at two thirds of it"
          (fun at -> countsOf 10 (windowed (game "OFF" true [ shot 10 3 at ] [ skater 10 "C" ]) (chart third)) |> Option.map snd = Some 1)
          "05:40"
          "05:39"

      Verify.check "overtime is outside the windows: its attempts are counted apart and its shifts add no regulation ice"
          (fun period ->
              match windowed (game "OFF" true [ shot 10 period "00:10" ] [ skater 10 "C" ]) (chart (third @ [ row 1 517 10 period "01:00" "01:30" ])) with
              | Some w ->
                  w.BeyondRegulation = 1
                  && w.Players |> List.exists (fun g -> g.Player = 10 && g.RegulationToi = 120 && g.FirstThird = 0 && g.LastThird = 0)
              | None -> false)
          4
          3

      Verify.check "a goalie on the roster is not a player-game, though his shift chart covers the period"
          (fun position ->
              match windowed (game "OFF" true [] [ skater 30 position ]) (chart [ row 1 517 30 1 "00:00" "20:00" ]) with
              | Some w -> List.isEmpty w.Players
              | None -> false)
          "G"
          "D"

      Verify.check "a goal counts for its scorer by name even when his shift ends on that second"
          (fun scorer ->
              countsOf 10 (windowed (game "OFF" true [ goal scorer 1 "00:40" ] [ skater 10 "C" ]) (chart [ row 1 517 10 1 "00:00" "00:40" ])) = Some(0, 1))
          10
          99

      Verify.check "a penalty is excluded by name: counted apart, credits no window"
          (fun (call: string) ->
              let w = windowed (game "OFF" true [ call ] [ skater 10 "C" ]) (chart [ row 1 517 10 1 "00:00" "00:40" ])
              (w |> Option.map (fun w -> w.PenaltiesNotCredited)) = Some 1 && countsOf 10 w = Some(0, 0))
          (penalty 10 1 "00:20")
          (shot 10 1 "00:20")

      Verify.check "an attempt by a skater with no regulation shift is NoShiftData, never windowed"
          (fun shooter ->
              match windowed (game "OFF" true [ shot shooter 3 "00:20" ] [ skater 10 "C"; skater 11 "D" ]) (chart third) with
              | Some w -> w.NoShiftData = 1 && not (w.Players |> List.exists (fun g -> g.Player = 11))
              | None -> false)
          11
          10

      Verify.check "a non-shift row is counted, not summed into ice time"
          (fun (rows: string list) ->
              match windowed (game "OFF" true [] [ skater 10 "C" ]) (chart rows) with
              | Some w -> w.NonShiftRows = 1 && w.Players |> List.exists (fun g -> g.Player = 10 && g.RegulationToi = 120)
              | None -> false)
          (third @ [ row 1 505 10 3 "00:50" "00:50" ])
          third

      Verify.check "a chart shorter than its own total is refused, and so is another game's chart"
          (fun (charts: string list) ->
              match Stamina.staminaPlayByPlay (game "OFF" true [] [ skater 10 "C" ]) with
              | Ok p ->
                  charts
                  |> List.forall (fun c ->
                      match Stamina.staminaShifts c with
                      | Ok shifts -> Result.isError (Stamina.staminaPlayerGames p shifts)
                      | Error _ -> true)
              | Error _ -> false)
          [ chartWith 4 third; chart [ row 2 517 10 3 "00:00" "00:40" ] ]
          [ chartWith 4 third; chart third ]

      // --- the boundary, measured -------------------------------------------
      Verify.check "a goal on its scorer's shift-end second is end-inclusive, not start-inclusive"
          (fun at ->
              match coverageOf 0 [ goal 10 1 at ] [ row 1 517 10 1 "00:00" "00:40" ] with
              | Some c -> c.Goals.EndInclusive = 1 && c.Goals.StartInclusive = 0
              | None -> false)
          "00:40"
          "00:20"

      Verify.check "an instant at a period's 20:00 is in no interval when only the next period's 00:00 shift touches it"
          (fun (rows: string list) ->
              match coverageOf 0 [ shot 10 1 "20:00" ] rows with
              | Some c -> c.OtherAttempts.InstantInNoInterval = 1
              | None -> false)
          [ row 1 517 10 2 "00:00" "00:40" ]
          [ row 1 517 10 2 "00:00" "00:40"; row 1 517 10 1 "19:30" "20:00" ]

      Verify.check "the moved-clock control moves an instant inside its own period, wrapping past its end"
          (fun clockShift ->
              match coverageOf clockShift [ shot 10 1 "15:20" ] [ row 1 517 10 1 "05:00" "05:40" ] with
              | Some c -> c.OtherAttempts.StartInclusive = 1 && c.OtherAttempts.InstantInNoInterval = 0
              | None -> false)
          600
          0

      // --- the witness --------------------------------------------------------
      Verify.check "every vendor state word decodes, an unseen one included, so no witness row can pass on a decode error"
          (fun (bodies: string list) -> bodies |> List.forall (fun body -> Result.isOk (Stamina.staminaPlayByPlay body)))
          [ for state in [ "FUT"; "PRE"; "LIVE"; "CRIT"; "FINAL"; "OFF"; "SUSP" ] -> game state true [ shot 10 1 "00:10" ] [ skater 10 "C" ] ]
          [ game "OFF" true [] [ skater 10 "C" ]; """{"gameState":"OFF","plays":[],"rosterSpots":[]}""" ]

      Verify.check "only FINAL or OFF with both scores yields the witness; LIVE, CRIT, PRE, FUT, an unseen word and a scoreless final do not"
          (fun (cases: (string * bool * bool) list) -> cases |> List.forall (fun (state, scored, expected) -> witnessed state scored = Some expected))
          [ "OFF", true, true
            "FINAL", true, true
            "OFF", false, false
            "FINAL", false, false
            "LIVE", true, false
            "CRIT", true, false
            "PRE", true, false
            "FUT", true, false
            "SUSP", true, false ]
          [ "LIVE", true, true ]

      // --- the committed capture (real bytes) ----------------------------------
      Verify.check "the committed NHL capture decodes and windows: 30 or more skaters, an attempt past regulation"
          (fun (pbpJson: string, chartJson: string) ->
              match windowed pbpJson chartJson with
              | Some w -> List.length w.Players >= 30 && w.BeyondRegulation >= 1
              | None -> false)
          (Fixtures.nhlPlayByPlay (), Fixtures.nhlShiftChart ())
          (Fixtures.nhlPlayByPlay (), Fixtures.nhlShiftChartTruncated ())

      Verify.check "on the capture, named credit sits inside the shooter's own shifts for 95% of other attempts; the +600 s control does not"
          (fun clockShift ->
              match Stamina.staminaPlayByPlay (Fixtures.nhlPlayByPlay ()), Stamina.staminaShifts (Fixtures.nhlShiftChart ()) with
              | Ok p, Ok c ->
                  let other = (Stamina.staminaCoverage clockShift p c).OtherAttempts
                  other.Bearing > 0 && float (other.Bearing - other.InstantInNoInterval) >= 0.95 * float other.Bearing
              | _ -> false)
          0
          600

      Verify.check "the capture's own gameState yields the witness; the same bytes marked LIVE do not"
          (fun (pbpJson: string) ->
              match Stamina.staminaPlayByPlay pbpJson, Stamina.staminaShifts (Fixtures.nhlShiftChart ()) with
              | Ok p, Ok c -> Option.isSome (Stamina.staminaWitness p c)
              | _ -> false)
          (Fixtures.nhlPlayByPlay ())
          (Fixtures.nhlPlayByPlayLive ()) ]

// Tactical Lock (empowerment Task 2). No real window reaches the spec's table:
// every capture's windows hold dead time that cannot be taken out, and no
// territory reading exists at window grain. So the table, its refusals and its
// string paths are held here on evidence written by hand, and the census
// function is held on captures written inline.
// ---------------------------------------------------------------------------

let private tacticalLock () =
    // A witness for drawing and naming. The compiler checks that one is held,
    // not where it came from: this one is minted from a Final written here,
    // which compiles in any module (docs/AMNESTY-PROOF.md says so).
    let finished = Option.get (amnestyZone (Final(0, 0, false)))
    // TEST BARS, not a threshold: no measurable window exists to set one from.
    // Binary fractions, and so is every input that must land exactly on one.
    // Fable compiles `float32 x` to `x * 1`, with no rounding to single
    // precision: 0.10 typed in a check stays 0.1 while a 0.10f bar is
    // 0.10000000149011612, so an "equal to the bar" input written in decimals
    // sits below the bar and tests nothing. A mutation found exactly that.
    let bars = Option.get (TacticalLock.lockBars 0.5f<Units.xg> 0.125f<Units.xg>)

    let barsOf (total: float, best: float) =
        TacticalLock.lockBars (float32 total * 1.0f<Units.xg>) (float32 best * 1.0f<Units.xg>)

    // A window as plain data, so the Verify page prints evidence and never a state.
    let evidence (territory: string, chances: float list) =
        let xs = chances |> List.map (fun x -> float32 x * 1.0f<Units.xg>)

        match territory with
        | "dead" -> TacticalLock.DeadTimeIn
        | "high" -> TacticalLock.ActivePlayOnly(TacticalLock.OpponentHigh, xs)
        | "low" -> TacticalLock.ActivePlayOnly(TacticalLock.OpponentLow, xs)
        | other -> failwithf "no such window: %s" other

    let verdict window = TacticalLock.lockClassify bars (evidence window)
    let drawn window = TacticalLock.lockShapeOf (TacticalLock.lockEncode finished (verdict window))
    let named window = TacticalLock.lockAriaLabel finished (verdict window)

    let locked = verdict ("high", [ 0.05; 0.04 ])
    let encoded = TacticalLock.lockEncode finished locked
    let shape = TacticalLock.lockShapeOf encoded

    // One window per cell of the spec's table, plus both unmeasured cases.
    let table =
        [ "dead", []
          "low", [ 0.05 ]
          "high", [ 0.05; 0.04 ]
          "high", [ 0.5 ]
          "low", [ 0.5 ]
          "high", [ -1.0 ] ]

    // The same windows, each pair swapped.
    let permuted =
        [ "low", [ 0.05 ]
          "dead", []
          "high", [ 0.5 ]
          "high", [ 0.05; 0.04 ]
          "high", [ -1.0 ]
          "low", [ 0.5 ] ]

    let census (stats: string, incidents: string option) =
        match TacticalLock.lockWindows stats incidents with
        | Ok w -> Some(w.TeamWindows, w.RestartsUnclocked, w.ShotsUnclocked, w.Unmeasured, w.Clocked, w.LockedOnPossible, w.XgMissing)
        | Error _ -> None

    // Shaped like a real capture: a clock below the minute on a PERIOD incident
    // (the premise pass found `period_second` on 66 incident objects) and a
    // throw-in inside a goal's build-up, neither of which places a stoppage.
    let unclockedStats =
        """{"event_id":1,"shotmap":[{"min":46,"home":false,"xg":0.31},{"min":12,"home":true,"xg":0.05},{"min":7,"home":false,"xg":null}],"momentum":[{"m":1,"v":4},{"m":50,"v":-3}]}"""

    let unclockedIncidents =
        """{"incidents":[{"type":"period","text":"HT","minute":45,"period_second":2700},{"type":"goal","minute":12,"is_home":true,"sequence":[{"event":"throw-in"}]}]}"""

    let clockedRestart = """{"incidents":[{"type":"throw-in","minute":2,"period_second":95}]}"""

    let clockedShots =
        """{"shotmap":[{"min":5,"home":true,"xg":0.2,"sec":20},{"min":6,"home":false,"xg":null,"sec":40}],"momentum":[{"m":8,"v":1}]}"""

    let oneShotUnclocked =
        """{"shotmap":[{"min":5,"home":true,"xg":0.2,"sec":20},{"min":6,"home":false,"xg":null}],"momentum":[{"m":8,"v":1}]}"""

    [ // The exact mapping, both ways round. A check that only says "not a lock"
      // lets Quiet vanish, or under siege read as Quiet, and still pass.
      Verify.check "each window is drawn as exactly its own state's shape"
          (fun windows ->
              List.map drawn windows = [ TacticalLock.LockShape.Hatch
                                         TacticalLock.LockShape.Ring
                                         TacticalLock.LockShape.Shield
                                         TacticalLock.LockShape.OpenArc
                                         TacticalLock.LockShape.OpenArc
                                         TacticalLock.LockShape.Stipple ])
          table
          permuted

      Verify.check "each window is named exactly by its own state and the numbers that produced it"
          (fun windows ->
              List.map named windows = [ "ActivePlayUnmeasured state active"
                                         "Quiet state active"
                                         "LockedOn state active, opponent xG 0.09, opponent best chance xG 0.05"
                                         "Searching state active"
                                         "Searching state active"
                                         "ChanceUnmeasured state active" ])
          table
          permuted

      // Quiet is the sibling the original spec collapsed into the lock: the same
      // chances, told apart only by the territory denominator.
      Verify.check "few chances with the territory low is Quiet, not a lock"
          (fun window -> drawn window = TacticalLock.LockShape.Ring)
          ("low", [ 0.05; 0.04 ])
          ("high", [ 0.05; 0.04 ])

      Verify.check "many chances with the territory high is under siege, never Quiet or a lock"
          (fun window -> drawn window = TacticalLock.LockShape.OpenArc)
          ("high", [ 0.5 ])
          ("high", [ 0.05 ])

      // A chance with no number is not a small chance. NaN fails every
      // comparison, so without its own case it falls to whichever branch the
      // comparison's else happens to be.
      Verify.check "a chance whose xG is not a number, territory low, is unmeasured, never Quiet"
          (fun window -> drawn window = TacticalLock.LockShape.Stipple)
          ("low", [ 0.04; nan ])
          ("low", [ 0.04 ])

      Verify.check "a negative chance is unmeasured, never a lock with a negative number in its name"
          (fun window -> TacticalLock.lockAriaLabel finished (verdict window) = "ChanceUnmeasured state active")
          ("high", [ -1.0 ])
          ("high", [ 0.05 ])

      // The constructor refuses a chance that EXCEEDS the bar. Equal does not.
      Verify.check "a best chance equal to the best-chance bar still locks; one over it does not"
          (fun window -> drawn window = TacticalLock.LockShape.Shield)
          ("high", [ 0.125 ])
          ("high", [ 0.126 ])

      // Eight sixteenths sum to the total bar exactly, each one under the
      // best-chance bar, so only the total is at its boundary.
      Verify.check "a total equal to the total bar still locks; one more small chance does not"
          (fun window -> drawn window = TacticalLock.LockShape.Shield)
          ("high", List.replicate 8 0.0625)
          ("high", List.replicate 9 0.0625)

      // A best chance is part of the total, so it never exceeds it: under a
      // best-chance bar at or above the total bar, the refusal refuses nothing.
      Verify.check "bars refuse a best-chance bar at or above the total bar"
          (fun pair -> Option.isNone (barsOf pair))
          (0.5, 0.5)
          (0.5, 0.125)

      Verify.check "bars refuse a best-chance bar that is negative or not a number"
          (fun pairs -> pairs |> List.forall (fun pair -> Option.isNone (barsOf pair)))
          [ 0.5, -0.01; 0.5, nan ]
          [ 0.5, 0.0 ]

      // The paths the compiler cannot refuse. The counterexamples are what
      // Fable writes for these values with the overrides removed (measured).
      Verify.check "a state, its encoding and its shape print only their type names"
          (fun (printed: string list) ->
              printed = [ "DefenseState"; "DefenseState"; "DefenseState"
                          "LockEncoding"; "LockEncoding"; "LockEncoding"
                          "LockShape"; "LockShape"; "LockShape" ])
          [ string locked; sprintf "%A" locked; $"{locked}"
            string encoded; sprintf "%A" encoded; $"{encoded}"
            string shape; sprintf "%A" shape; $"{shape}" ]
          [ "LockedOn (0.09, 0.05)"; "LockedOn (0.09, 0.05)"; "LockedOn (0.09, 0.05)"
            "LockEncoding Shield"; "LockEncoding Shield"; "LockEncoding Shield"
            "Shield"; "Shield"; "Shield" ]

      Verify.check "a state, its encoding and its shape serialise to JSON as their type names only"
          (fun (json: string list) -> json = [ "\"DefenseState\""; "\"LockEncoding\""; "\"LockShape\"" ])
          [ Fable.Core.JS.JSON.stringify locked
            Fable.Core.JS.JSON.stringify encoded
            Fable.Core.JS.JSON.stringify shape ]
          [ """["LockedOn",0.09,0.05]"""
            """["LockEncoding","Shield"]"""
            "\"Shield\"" ]

      // The census. 50 minutes is 44 windows on Task 0's grid, two defences each.
      Verify.check "a capture with no clocked restart leaves every window unmeasured"
          (fun capture -> census capture = Some(88, 88, 0, 88, 0, 0, 4))
          (unclockedStats, Some unclockedIncidents)
          (unclockedStats, Some clockedRestart)

      // Clocked windows, so the territory alone is missing. Judged high, a window
      // with no opponent shot locks at zero; one holding a shot with no xG
      // number does not lock at all.
      Verify.check "a clocked capture never counts a window whose chance has no xG as a possible lock"
          (fun capture -> census capture = Some(10, 0, 0, 0, 10, 7, 3))
          (clockedShots, Some clockedRestart)
          (oneShotUnclocked, Some clockedRestart)

      Verify.check "a capture with no shotmap is unreadable, not a capture of empty windows"
          (fun (stats: string) ->
              match TacticalLock.lockWindows stats None with
              | Error _ -> true
              | Ok _ -> false)
          """{"event_id":1,"momentum":[{"m":30,"v":2}]}"""
          """{"shotmap":[],"momentum":[{"m":30,"v":2}]}""" ]

// BDB scout rows (NFL). docs/CC-CMD-2026-10-18-bdb-scout-mirror.md, src/Bdb.fs.
//
// Inline envelopes, as the gravity block above, and for its reasons: the
// capture is 1648 rows, and every input here is printed on the Verify page.
// The whole-capture claims (1626 named, 11 shared, the starters that carry a
// floor) are scripts/bdb-census.mjs. Speeds are the 2022 file's own values for
// these names: Metcalf 19.64, Allen BUF 20.31 / JAX 18, Walker 22.09,
// Mahomes 19.29.
// ---------------------------------------------------------------------------

let private bdbScout () =
    let season (year: int) = year * 1<Vintage.season>
    let now = season 2026
    let archive = season 2022

    let speedRow (id: int, name: string, team: string, mph: string) =
        sprintf "\"%d\":{\"name\":\"%s\",\"team\":\"%s\",\"maxSpeedMph\":%s}" id name team mph
    let speedFile (head: string) rows =
        sprintf "{%s\"data\":{%s}}" head (rows |> List.map speedRow |> String.concat ",")
    let stated = "\"season\":2022,\"sourceDataset\":\"suite inline\","
    let shared =
        [ 1, "DK Metcalf", "SEA", "19.64"
          2, "Josh Allen", "BUF", "20.31"
          3, "Josh Allen", "JAX", "18"
          4, "Kenneth Walker", "SEA", "22.09"
          5, "Patrick Mahomes", "KC", "19.29" ]
    let distinct = shared |> List.filter (fun (id, _, _, _) -> id <> 3)
    let fileShared = speedFile stated shared
    let fileDistinct = speedFile stated distinct
    let metcalfUntracked = speedFile stated (shared |> List.map (fun (id, n, t, v) -> if id = 1 then (id, n, t, "null") else (id, n, t, v)))

    let chartOf (starters: (string * (string * string) list) list) =
        let team (abbr: string, ps: (string * string) list) =
            sprintf "\"%s\":{%s}" abbr (ps |> List.map (fun (pos, n) -> sprintf "\"%s\":\"%s\"" pos n) |> String.concat ",")
        sprintf "{\"season\":2026,\"sourceDataset\":\"suite inline\",\"data\":{%s}}" (starters |> List.map team |> String.concat ",")
    let chart =
        chartOf
            [ "PIT", [ "QB", "Aaron Rodgers"; "WR", "DK Metcalf" ]
              "BUF", [ "QB", "Josh Allen" ]
              "KC", [ "QB", "Patrick Mahomes"; "RB", "Kenneth Walker III" ] ]
    let chartSwapped = chartOf [ "KC", [ "QB", "Kenneth Walker III"; "RB", "Patrick Mahomes" ] ]

    let indexOf (text: string) =
        Bdb.decodeSpeed now text |> Result.toOption |> Option.bind (Bdb.speedIndex archive)
    let chartFrom (text: string) =
        Bdb.decodeDepthChart now text |> Result.toOption |> Option.bind (fun t -> Vintage.valueAt now t |> Result.toOption)
    let side (speeds: string) (charts: string) (team: string) (nick: string) =
        match indexOf speeds, chartFrom charts with
        | Some idx, Some c -> Some(Bdb.speedSide idx c team nick)
        | _ -> None

    [ Verify.check "a name two 2022 rows share carries no floor, and a unique name keeps its own"
          (fun (text: string) ->
              match indexOf text with
              | Some idx -> (Bdb.floorOf idx "Josh Allen").IsNone && (Bdb.floorOf idx "DK Metcalf").IsSome
              | None -> false)
          fileShared
          fileDistinct

      Verify.check "loading the file again leaves every floor it held: no load reads another's names"
          (fun (loads: string list) ->
              match loads |> List.map indexOf with
              | Some first :: rest -> rest |> List.forall (fun i -> i |> Option.map Bdb.indexCounts = Some(Bdb.indexCounts first))
              | _ -> false)
          [ fileShared; fileShared; fileShared ]
          [ fileShared; fileDistinct ]

      Verify.check "a floor reaches the page with its mark: D.Metcalf ≥19.6"
          (fun (text: string) -> side text chart "PIT" "Steelers" = Some "Steelers D.Metcalf ≥19.6")
          fileShared
          metcalfUntracked

      Verify.check "a starter whose name two 2022 players share shows no value, not either one's"
          (fun (text: string) -> side text chart "BUF" "Bills" = Some "Bills —")
          fileShared
          fileDistinct

      Verify.check "starters are listed in position order, not by speed: the QB before a faster RB"
          (fun (charts: string) -> side fileShared charts "KC" "Chiefs" = Some "Chiefs P.Mahomes ≥19.3 · K.Walker III ≥22.1")
          chart
          chartSwapped

      Verify.check "the speed row is labelled with the season it was released at, and only an archive is released"
          (fun (asked: int<Vintage.season>) ->
              match Bdb.decodeSpeed now fileShared |> Result.toOption |> Option.bind (Bdb.speedIndex asked) with
              | Some idx -> Bdb.speedLabel idx = "Speed floor mph (2022)"
              | None -> false)
          archive
          now

      Verify.check "Tendencies is labelled (2022), and a file that says 2026 does not reach that row"
          (fun (head: string) ->
              let text = sprintf "{%s\"data\":{\"CIN\":{\"team\":\"CIN\",\"plays\":551,\"dropbackRate\":0.648,\"playActionRate\":0.103,\"topFormation\":\"SHOTGUN\"}}}" head
              match Bdb.decodeTendency now text |> Result.toOption |> Option.bind (Bdb.tendencyRow archive) with
              | Some row -> row.Label = "Tendencies (2022)" && row.ByTeam.ContainsKey "CIN"
              | None -> false)
          stated
          "\"season\":2026,\"sourceDataset\":\"suite inline\","

      Verify.check "an envelope with no sourceDataset is refused by name, as the six files were until 2026-10-18"
          (fun (head: string) ->
              match Bdb.decodeSpeed now (speedFile head shared) with
              | Error Vintage.NoSourceDataset -> true
              | _ -> false)
          "\"season\":2022,\"source\":\"kaggle x (BDB tracking)\","
          stated

      Verify.check "the join key: D.J. Moore is DJ Moore and Kyle Pitts Sr. is Kyle Pitts"
          (fun (pairs: (string * string) list) -> pairs |> List.forall (fun (a, b) -> Bdb.nameKey a = Bdb.nameKey b))
          [ "D.J. Moore", "DJ Moore"; "Kyle Pitts Sr.", "Kyle Pitts"; "Kenneth Walker III", "Kenneth Walker" ]
          [ "Josh Allen", "Josh Jacobs" ]

      Verify.check "a floor prints its type name and not its speed"
          (fun (printed: string list) -> printed |> List.forall (fun p -> p = "Bdb.SpeedFloor"))
          (match indexOf fileShared |> Option.bind (fun idx -> Bdb.floorOf idx "DK Metcalf") with
           | Some f -> [ string f ]
           | None -> [ "no floor" ])
          [ "19.64" ] ]

// ---------------------------------------------------------------------------
// Lineup cards. A soccer card finds its game's lineup through the BSD event id
// the relay joined the row to (docs/CC-CMD-2026-10-27-lineups-on-game-cards.md).
//
// Rows are decoded from JSON text through the real `gameDecoder`, not built by
// hand: the point of the first four is what the DECODER does with a missing key,
// a null and a number, and a hand-built `Game` would skip the decoder entirely.
// Every MustFail is the neighbouring case, so a predicate that stopped looking at
// the field would fail here rather than pass.
// ---------------------------------------------------------------------------

let private lineupCards () =
    let row (sport: string) (extra: string) =
        sprintf """{"id":"g1","sport":"%s","home":"H","away":"A"%s}""" sport extra
    let decoded (json: string) = Thoth.Json.Decode.fromString gameDecoder json
    let idOf (json: string) =
        match decoded json with
        | Ok g -> g.BsdEventId
        | Error _ -> Some "decode failed"
    let stateOf (json: string) =
        match decoded json with
        | Ok g -> Some(Scoreboard.lineupStateOf g)
        | Error _ -> None
    let withId = row "MLS" (""","bsd_event_id":"5243" """.Trim())
    let withoutId = row "MLS" ""
    let nulled = row "MLS" ""","bsd_event_id":null"""
    let blank = row "MLS" (""","bsd_event_id":"  " """.Trim())
    let numeric = row "MLS" ""","bsd_event_id":5243"""

    [ Verify.check "a row carrying bsd_event_id decodes to that id"
          (fun (json: string) -> idOf json = Some "5243")
          withId
          withoutId

      Verify.check "a row without the field decodes to None, not to an empty id"
          (fun (json: string) -> idOf json = None)
          withoutId
          withId

      Verify.check "a null is NOT JOINED: None, never Some \"\""
          (fun (json: string) -> idOf json = None)
          nulled
          withId

      Verify.check "a number is refused by name rather than read as an id"
          (fun (json: string) ->
              match decoded json with
              | Error message -> message.Contains "bsd_event_id"
              | Ok _ -> false)
          numeric
          withId

      Verify.check "a soccer row with an id is Joined to that id"
          (fun (json: string) -> stateOf json = Some(Scoreboard.Joined "5243"))
          withId
          withoutId

      Verify.check "a soccer row with no id, a null or a blank id is NotJoined, and is not fetched for"
          (fun (jsons: string list) -> jsons |> List.forall (fun j -> stateOf j = Some Scoreboard.NotJoined))
          [ withoutId; nulled; blank ]
          [ withoutId; withId ]

      Verify.check "a row that is not soccer has no lineup affordance even when it carries an id"
          (fun (json: string) -> stateOf json = Some Scoreboard.NotSoccer)
          (row "NBA" (""","bsd_event_id":"5243" """.Trim()))
          withId

      Verify.check "an unpinned page asks the relay for the event's own lineups route"
          (fun (id: string) ->
              let expected =
                  LineupsView.FromRelay(sprintf "https://field-relay-nba.jeffunglesbee.workers.dev/bsd/events/%s/lineups" id)
              LineupsView.sourceForEvent false id = expected)
          "5243"
          "5a43"

      Verify.check "a pinned page resolves 5327 and 220230 to the committed captures the Lineups tab uses"
          (fun (pairs: (string * string) list) ->
              pairs |> List.forall (fun (id, file) -> LineupsView.sourceForEvent true id = LineupsView.FromCapture file))
          [ "5327", "./data/lineups-confirmed.json"; "220230", "./data/lineups-predicted.json" ]
          [ "5327", "./data/lineups-predicted.json" ]

      Verify.check "a pinned page makes no request for an event it holds no capture of"
          (fun (id: string) -> LineupsView.sourceForEvent true id = LineupsView.NoCaptureHere id)
          "5243"
          "5327"

      Verify.check "an id that is not ASCII digits is never put in a URL"
          (fun (ids: string list) ->
              ids |> List.forall (fun id ->
                  LineupsView.sourceForEvent false id = LineupsView.NotAnEventId id
                  && LineupsView.sourceForEvent true id = LineupsView.NotAnEventId id))
          [ ""; " 5243"; "5243/../x"; "5243?x=1"; "\u0665\u0662\u0664\u0663" ]
          [ "5243" ] ]

// ---------------------------------------------------------------------------
// The forecast line on an EPL card (docs/CC-CMD-2026-09-11-epl-forecaster-phase1.md).
//
// Two things are proved here and they fail differently. The DECODER is proved on
// the real table the relay served, and every refusal is proved on a table
// derived from it. The LINE is proved on rows decoded from JSON text through the
// real `gameDecoder`, not built by hand, at fixed instants.
//
// Every MustFail is the neighbouring case. The look-ahead guards are the ones
// that matter most: a Final card, and a card whose kickoff has passed, must carry
// no forecast, and the counterexample for each is the SAME card one step earlier
// — Scheduled, kickoff still ahead — so a guard that stopped looking would fail
// here rather than pass twice.
//
// The fixtures sit at 2026-11-21, after the committed table's own date, so a
// forecast built here is never a forecast built from a table that already
// contains its result.
// ---------------------------------------------------------------------------

let private cardForecast () =
    let tableJson = Fixtures.standingsEng1 ()
    let rows =
        match Standings.fromString tableJson with
        | Ok r -> r
        | Error _ -> []
    let loaded = CardForecast.Loaded rows

    // Matchday 11's first kickoff, and an instant either side of it.
    let kickoff = ",\"start_time\":\"2026-11-21T12:30Z\""
    let before = at "2026-11-21T09:00Z"
    let after = at "2026-11-21T12:31Z"

    let game (sport: string) (home: string) (away: string) (extra: string) : Game =
        let json = sprintf "{\"id\":\"g1\",\"sport\":\"%s\",\"home\":\"%s\",\"away\":\"%s\"%s}" sport home away extra
        match Thoth.Json.Decode.fromString gameDecoder json with
        | Ok g -> g
        | Error why -> failwithf "card-forecast fixture did not decode: %s" why

    let lineAt (now: DateTimeOffset) (g: Game) (state: GameState) (table: CardForecast.TableState) =
        CardForecast.lineFor now g state table
    let kindAt now g state table = CardForecast.kind (lineAt now g state table)
    let textAt now g state table = CardForecast.text g (lineAt now g state table)

    let arsSpurs = game "EPL" "Arsenal" "Spurs" kickoff
    let spursArs = game "EPL" "Spurs" "Arsenal" kickoff
    let newcastle = game "EPL" "Newcastle" "Nottm Forest" kickoff

    // A market price on the same fixture. The odds are a JSON string inside the
    // JSON, which is how the archive serves them.
    let priced =
        game "EPL" "Arsenal" "Spurs"
            (kickoff + ",\"opening_odds\":\"{\\\"source\\\":\\\"dk\\\",\\\"moneyline\\\":{\\\"home\\\":-250,\\\"away\\\":650,\\\"draw\\\":380}}\"")

    let withRow (team: string) (change: Forecast.TableRow -> Forecast.TableRow) =
        rows |> List.map (fun r -> if r.Team = team then change r else r)

    [ // ── the decoder ──────────────────────────────────────────────────────
      Verify.check "the committed standings capture decodes to twenty clubs"
          (fun (json: string) ->
              match Standings.fromString json with
              | Ok r -> List.length r = 20
              | Error _ -> false)
          tableJson
          "{}"

      // A stat that is not there is an error and not a zero. Reading it as 0
      // would hand the model a club that "has played nothing".
      Verify.check "a table with a stat missing is refused by name, never read as zero"
          (fun (json: string) ->
              match Standings.fromString json with
              | Error why -> why.Contains "gamesPlayed" && why.Contains "Arsenal"
              | Ok _ -> false)
          (tableJson.Replace("\"name\":\"gamesPlayed\"", "\"name\":\"gamesPlayedX\""))
          tableJson

      Verify.check "a count that is not a whole number is refused, not rounded"
          (fun (json: string) ->
              match Standings.fromString json with
              | Error why -> why.Contains "not a whole number"
              | Ok _ -> false)
          (tableJson.Replace("\"type\":\"gamesplayed\",\"value\":10.0", "\"type\":\"gamesplayed\",\"value\":10.5"))
          tableJson

      Verify.check "a table in which two rows answer to one name is refused whole"
          (fun (json: string) ->
              match Standings.fromString json with
              | Error why -> why.Contains "more than one row answers to: Brighton"
              | Ok _ -> false)
          (tableJson.Replace("\"shortDisplayName\":\"Arsenal\"", "\"shortDisplayName\":\"Brighton\""))
          tableJson

      Verify.check "a table with no entries is refused, not an empty table"
          (fun (json: string) ->
              match Standings.fromString json with
              | Error why -> why.Contains "no entries"
              | Ok _ -> false)
          "{\"children\":[{\"standings\":{\"entries\":[]}}]}"
          tableJson

      // A points deduction is carried, so `deductionsUnsettled` can refuse it.
      // Rounded to zero here, it would be silently modelled instead.
      Verify.check "a points deduction in the payload reaches the row and is not zeroed"
          (fun (json: string) ->
              match Standings.fromString json with
              | Ok r -> r |> List.forall (fun row -> row.Deductions = -6)
              | Error _ -> false)
          (tableJson.Replace("\"type\":\"deductions\",\"value\":0.0", "\"type\":\"deductions\",\"value\":-6.0"))
          tableJson

      // ── when the line is drawn at all ──────────────────────────────────
      Verify.check "an EPL card that is Scheduled with kickoff ahead carries a forecast"
          (fun (state: GameState) -> kindAt before arsSpurs state loaded = "model")
          Scheduled
          (Final(2, 1, false))

      // THE LOOK-AHEAD GUARD. The table contains a match the moment it ends, so a
      // Final card's "forecast" is hindsight under a forecast's label.
      Verify.check "a Final EPL card carries no forecast, though the table is loaded"
          (fun (state: GameState) -> lineAt before arsSpurs state loaded = CardForecast.NoLine)
          (Final(2, 1, false))
          Scheduled

      Verify.check "an EPL card in play carries no forecast"
          (fun (state: GameState) -> lineAt before arsSpurs state loaded = CardForecast.NoLine)
          (InProgress(0, 1))
          Scheduled

      // `gameStateAt` calls ANY unscored row Scheduled, including a match that
      // kicked off minutes ago. Man Utd v Aston Villa was one on 2026-11-08.
      Verify.check "a Scheduled card whose kickoff has passed carries no forecast"
          (fun (now: DateTimeOffset) -> lineAt now arsSpurs Scheduled loaded = CardForecast.NoLine)
          after
          before

      Verify.check "a Scheduled card with no kickoff time is refused by name, not given a forecast"
          (fun (g: Game) -> lineAt before g Scheduled loaded = CardForecast.NoModelLine CardForecast.KickoffUnknown)
          (game "EPL" "Arsenal" "Spurs" "")
          arsSpurs

      Verify.check "a card that is not EPL carries no forecast line at all"
          (fun (g: Game) -> lineAt before g Scheduled loaded = CardForecast.NoLine)
          (game "MLS" "Arsenal" "Spurs" kickoff)
          arsSpurs

      // ── the refusals, each named ───────────────────────────────────────
      Verify.check "a club the table does not list is named in the refusal"
          (fun (g: Game) ->
              let shown = textAt before g Scheduled loaded
              shown = "model table-v2 — no forecast: not in the standings table: Man United")
          (game "EPL" "Man United" "Arsenal" kickoff)
          (game "EPL" "Man Utd" "Arsenal" kickoff)

      Verify.check "when both clubs are missing both are named"
          (fun (g: Game) ->
              let expected = CardForecast.NoModelLine(CardForecast.ClubsNotInTable [ "Atlantis"; "Gotham" ])
              lineAt before g Scheduled loaded = expected)
          (game "EPL" "Atlantis" "Gotham" kickoff)
          (game "EPL" "Atlantis" "Arsenal" kickoff)

      // The missing side is the side that is named. "Man United" above is a home
      // club; the away branch is a separate line of `decide` and needs its own pin,
      // and its counterexample is the card with the OTHER club missing.
      Verify.check "a missing away club is named, and the home club is not"
          (fun (g: Game) ->
              let expected = CardForecast.NoModelLine(CardForecast.ClubsNotInTable [ "Atlantis" ])
              lineAt before g Scheduled loaded = expected)
          (game "EPL" "Arsenal" "Atlantis" kickoff)
          (game "EPL" "Gotham" "Arsenal" kickoff)

      // EXACT equality. Both sides are ESPN's shortDisplayName, so a name that
      // differs by case or by a stray space is a different name and the card says
      // so. A client that folded it quietly would be inventing the alias
      // convention the relay owns (Rule 60, Rule 64). The counterexample is the
      // club spelled exactly as the table spells it, which joins.
      Verify.check "a club joins to the table by exact name: case and spacing make a different name"
          (fun (names: string list) ->
              names
              |> List.forall (fun n ->
                  let expected = CardForecast.NoModelLine(CardForecast.ClubsNotInTable [ n ])
                  lineAt before (game "EPL" n "Spurs" kickoff) Scheduled loaded = expected))
          [ "arsenal"; "ARSENAL"; "Arsenal "; " Arsenal" ]
          [ "arsenal"; "Arsenal" ]

      Verify.check "a club carrying a points deduction is named, not modelled"
          (fun (table: Forecast.TableRow list) ->
              let expected = CardForecast.NoModelLine(CardForecast.PointsDeducted [ "Arsenal" ])
              lineAt before arsSpurs Scheduled (CardForecast.Loaded table) = expected)
          (withRow "Arsenal" (fun r -> { r with Deductions = -3 }))
          rows

      // The same guard, on the away side. `deductionsUnsettled` is handed both
      // clubs, and a deduction carried by the visitor must refuse as the host's does.
      Verify.check "a visiting club carrying a points deduction is named too"
          (fun (table: Forecast.TableRow list) ->
              let expected = CardForecast.NoModelLine(CardForecast.PointsDeducted [ "Spurs" ])
              lineAt before arsSpurs Scheduled (CardForecast.Loaded table) = expected)
          (withRow "Spurs" (fun r -> { r with Deductions = -3 }))
          rows

      Verify.check "a club that has played nothing is named, not modelled"
          (fun (table: Forecast.TableRow list) ->
              let expected = CardForecast.NoModelLine(CardForecast.NoMatchesPlayed [ "Spurs" ])
              lineAt before arsSpurs Scheduled (CardForecast.Loaded table) = expected)
          (withRow "Spurs" (fun r -> { r with Played = 0 }))
          rows

      Verify.check "a hosting club that has played nothing is named too"
          (fun (table: Forecast.TableRow list) ->
              let expected = CardForecast.NoModelLine(CardForecast.NoMatchesPlayed [ "Arsenal" ])
              lineAt before arsSpurs Scheduled (CardForecast.Loaded table) = expected)
          (withRow "Arsenal" (fun r -> { r with Played = 0 }))
          rows

      Verify.check "a card whose standings have not arrived says so rather than drawing nothing"
          (fun (table: CardForecast.TableState) -> kindAt before arsSpurs Scheduled table = "standings-pending")
          CardForecast.Pending
          loaded

      Verify.check "a card whose standings request failed carries the reason"
          (fun (table: CardForecast.TableState) ->
              (textAt before arsSpurs Scheduled table).Contains "HTTP 503")
          (CardForecast.Unavailable "HTTP 503")
          CardForecast.Pending

      // A decoder's failure names a path into the payload and can run long; the
      // card has room for 80 characters of it and marks the cut. Two checks, one
      // per side of the boundary: 80 itself is shown whole, 81 is cut. Each one's
      // counterexample is the other one's input.
      Verify.check "a failure reason longer than 80 characters is cut at 80 and the cut is marked"
          (fun (why: string) ->
              let shown = textAt before arsSpurs Scheduled (CardForecast.Unavailable why)
              shown = "model table-v2 — no forecast: standings unavailable (" + String.replicate 80 "x" + "…)")
          (String.replicate 200 "x")
          (String.replicate 80 "x")

      Verify.check "a failure reason of exactly 80 characters is shown whole and unmarked"
          (fun (why: string) ->
              let shown = textAt before arsSpurs Scheduled (CardForecast.Unavailable why)
              shown = "model table-v2 — no forecast: standings unavailable (" + why + ")")
          (String.replicate 80 "x")
          (String.replicate 81 "x")

      // ── what the line says ─────────────────────────────────────────────
      // PINNED to the model's own output, worked independently of the F# from the
      // committed table: Arsenal 27 pts, goals 15-5 in 10 (rating 3.100); Spurs 12
      // pts, 10-11 in 10 (rating 1.275); home +0.42 gives a gap of 2.245, a draw
      // share of 27% as for every match, home 0.73/(1+exp(-2.245/1.14)) = 64.1%,
      // away 8.9%.
      //
      // The pin is the point: a change to the model's constants moves this number,
      // fails here, and has to be answered with a new `METHOD_TAG` and a
      // `ModelRevised` row rather than a card that quietly says something else.
      Verify.check "the line states the model's number for the fixture, home side first"
          (fun (g: Game) ->
              let shown = textAt before g Scheduled loaded
              shown = "model table-v2 — Arsenal 64% · draw 27% · Spurs 9%")
          arsSpurs
          spursArs

      // THE STRUCTURAL HALF OF "NO EDGE". `lineFor` has no market parameter, so a
      // card cannot render a difference from the market; this proves the other
      // half — that a market price on the card does not change the line.
      Verify.check "the model line is the same whether or not the card carries a market price"
          (fun (a: Game, b: Game) -> textAt before a Scheduled loaded = textAt before b Scheduled loaded)
          (arsSpurs, priced)
          (arsSpurs, newcastle)

      // The ruling: divergence is never rendered as edge. The counterexample is a
      // line that does render it.
      Verify.check "no line, however the card is placed, names an edge or a gap"
          (fun (texts: string list) ->
              let banned = [ "edge"; "value"; "gap"; "vs market"; "pts" ]
              let names (t: string) =
                  let lower = t.ToLowerInvariant()
                  banned |> List.exists (fun w -> lower.Contains w)
              texts |> List.forall (fun t -> not (names t)))
          [ textAt before arsSpurs Scheduled loaded
            textAt before arsSpurs Scheduled CardForecast.Pending
            textAt before arsSpurs Scheduled (CardForecast.Unavailable "HTTP 503")
            textAt before (game "EPL" "Man United" "Arsenal" kickoff) Scheduled loaded
            textAt before (game "EPL" "Arsenal" "Spurs" "") Scheduled loaded ]
          [ "model table-v2 — Arsenal 64% · draw 27% · Spurs 9% · edge +12 pts vs market" ]

      // ── UEFA league-phase cards (`uefa-table-v1`, 2026-11-28 replication) ──
      Verify.check "all three UEFA league-phase competitions carry uefa-table-v1 on Scheduled pre-kickoff cards"
          (fun (sports: string list) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" 5 12 11 5 0
                        Forecast.makeRow "Barcelona" "BAR" 5 10 10 6 0 ]
              sports
              |> List.forall (fun s ->
                  let g = game s "Real Madrid" "Barcelona" kickoff
                  kindAt before g Scheduled uefaTable = "model"
                  && (textAt before g Scheduled uefaTable).StartsWith "model uefa-table-v1 — "))
          [ "UEFA Champions League"; "UEFA Europa League"; "UEFA Europa Conference League" ]
          [ "UEFA Champions League Qualifying"; "UEFA Europa League Qualifying"; "UEFA Europa Conference League Qualifying" ]

      Verify.check "UEFA qualifying cards carry no forecast line"
          (fun (s: string) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" 5 12 11 5 0
                        Forecast.makeRow "Barcelona" "BAR" 5 10 10 6 0 ]
              lineAt before (game s "Real Madrid" "Barcelona" kickoff) Scheduled uefaTable = CardForecast.NoLine)
          "UEFA Champions League Qualifying"
          "UEFA Champions League"

      Verify.check "UEFA club with fewer than 3 league-phase matches is refused by name"
          (fun played ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" 5 12 11 5 0
                        Forecast.makeRow "Barcelona" "BAR" played 4 3 2 0 ]
              let g = game "UEFA Champions League" "Real Madrid" "Barcelona" kickoff
              lineAt before g Scheduled uefaTable = CardForecast.NoModelLine(CardForecast.TooFewLeaguePhaseMatches [ "Barcelona" ])
              && kindAt before g Scheduled uefaTable = "too-few-matches"
              && textAt before g Scheduled uefaTable = "model uefa-table-v1 — no forecast: fewer than 3 league-phase matches played by Barcelona")
          2
          3

      // The stage is read from the table. EXACTLY the league-phase count (8 UCL/UEL, 6 UECL) is the finished table a
      // knockout leg is priced from (`uefa-knockout-leg-v1`); anything else with a finished club is refused.
      Verify.check "UEFA knockout leg (both clubs on the finished count) is priced uefa-table-v1 and says it is 90 minutes of this leg"
          (fun (s, played) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" played 18 16 7 0
                        Forecast.makeRow "Barcelona" "BAR" played 14 12 8 0 ]
              let g = game s "Real Madrid" "Barcelona" kickoff
              let t = textAt before g Scheduled uefaTable
              kindAt before g Scheduled uefaTable = "model"
              && t.StartsWith "model uefa-table-v1 — Real Madrid "
              && t.EndsWith " · 90 min, this leg only")
          ("UEFA Europa Conference League", 6)
          ("UEFA Europa Conference League", 5)

      Verify.check "UEFA knockout leg carries the knockout method statement in data-method; a league-phase card carries the league one"
          (fun (played: int) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" played 18 16 7 0
                        Forecast.makeRow "Barcelona" "BAR" played 14 12 8 0 ]
              let g = game "UEFA Champions League" "Real Madrid" "Barcelona" kickoff
              match lineAt before g Scheduled uefaTable with
              | CardForecast.ModelLine m -> m.Method = Forecast.UEFA_KNOCKOUT_METHOD
              | _ -> false)
          8
          5

      Verify.check "UEFA card past the finished table (more than 8 UCL/UEL, 6 UECL played) is refused as KnockoutTie, not priced"
          (fun played ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" played 18 16 7 0
                        Forecast.makeRow "Barcelona" "BAR" played 14 12 8 0 ]
              let g = game "UEFA Champions League" "Real Madrid" "Barcelona" kickoff
              lineAt before g Scheduled uefaTable = CardForecast.NoModelLine CardForecast.KnockoutTie
              && kindAt before g Scheduled uefaTable = "knockout-tie")
          9
          8

      Verify.check "UEFA pair with one club on the finished count and the other short of it is refused as KnockoutTie"
          (fun (s, played) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" played 18 16 7 0
                        Forecast.makeRow "Barcelona" "BAR" 5 10 10 6 0 ]
              let g = game s "Real Madrid" "Barcelona" kickoff
              lineAt before g Scheduled uefaTable = CardForecast.NoModelLine CardForecast.KnockoutTie
              && kindAt before g Scheduled uefaTable = "knockout-tie")
          ("UEFA Europa Conference League", 6)
          ("UEFA Europa Conference League", 5)

      Verify.check "UEFA card with a final note is refused as KnockoutTie on a finished table; a semi-final note is priced"
          (fun (note: string option, localNote: string option) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" 8 18 16 7 0
                        Forecast.makeRow "Barcelona" "BAR" 8 14 12 8 0 ]
              let g = { game "UEFA Champions League" "Real Madrid" "Barcelona" kickoff with Note = note; LocalNote = localNote }
              lineAt before g Scheduled uefaTable = CardForecast.NoModelLine CardForecast.KnockoutTie)
          (Some "Final", None)
          (Some "Semi-final - 2nd Leg", None)

      Verify.check "UEFA round-of-16 first leg on a finished table is priced; the same note on a mid-league table is not"
          (fun (played: int) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" played 18 16 7 0
                        Forecast.makeRow "Barcelona" "BAR" played 14 12 8 0 ]
              let g = { game "UEFA Champions League" "Real Madrid" "Barcelona" kickoff with Note = Some "Round of 16 - 1st Leg" }
              kindAt before g Scheduled uefaTable = "model")
          8
          5

      Verify.check "UEFA final named only in the local note is also refused; a quarter-final there is priced"
          (fun (note: string option, localNote: string option) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" 8 18 16 7 0
                        Forecast.makeRow "Barcelona" "BAR" 8 14 12 8 0 ]
              let g = { game "UEFA Champions League" "Real Madrid" "Barcelona" kickoff with Note = note; LocalNote = localNote }
              kindAt before g Scheduled uefaTable = "knockout-tie")
          (None, Some "Champions League final")
          (None, Some "Quarter-final - 1st Leg")

      Verify.check "UEFA card with a knockout note on a table still mid-league-phase is refused as KnockoutTie while a League Phase note is modelled"
          (fun (note: string option) ->
              let uefaTable =
                  CardForecast.Loaded
                      [ Forecast.makeRow "Real Madrid" "RMA" 5 12 11 5 0
                        Forecast.makeRow "Barcelona" "BAR" 5 10 10 6 0 ]
              let g = { game "UEFA Champions League" "Real Madrid" "Barcelona" kickoff with Note = note }
              lineAt before g Scheduled uefaTable = CardForecast.NoModelLine CardForecast.KnockoutTie)
          (Some "Round of 16 - 1st Leg")
          (Some "UEFA Champions League, League Phase") ]

// ---------------------------------------------------------------------------
// The live score's pure half (docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 6). Every check carries the input that must
// fail it, so "always true" and "always false" both fail the harness's own teeth test.
// ---------------------------------------------------------------------------

let private liveScore () =
    let game (sport: Sport) (start: DateTimeOffset option) (finalized: string option) home away =
        { Id = "g1"
          Sport = sport
          League = "x"
          Day = Some(fieldDayAt (at "2026-11-21T12:00:00Z"))
          Home = "Home"
          Away = "Away"
          HomeScore = home
          AwayScore = away
          Venue = None
          Streams = None
          Note = None
          LocalNote = None
          Crew = None
          Tags = NotPresent
          StartTime = start
          RawStartTime = None
          DramaPeak = None
          DramaArc = NotPresent
          OpeningOdds = NotPresent
          ClosingOdds = NotPresent
          Overtime = RegulationOnly
          EspnEventId = Some "401879233"
          BsdEventId = None
          FinalizedAt = finalized }

    let kickoff = Some(at "2026-11-21T12:30:00Z")
    let epl = game Sport.EPL kickoff None None None
    let finalised = game Sport.EPL kickoff (Some "2026-11-21 14:35:00") (Some 2) (Some 1)

    [ Verify.check "a feed key is known for a sport the relay serves a feed for and not for one it does not (CFL)"
          (fun sport -> (LiveScore.liveSportKey sport).IsSome)
          Sport.EPL
          Sport.CFL

      // The hold input is DERIVED from the sport list, so a soccer sport added without a key fails here.
      Verify.check "every laboratory soccer sport has a feed key"
          (fun sports -> sports |> List.forall (fun s -> (LiveScore.liveSportKey s).IsSome))
          (allSports |> List.filter (fun s -> (sportMeta s).IsSoccer))
          allSports

      Verify.check "the keys are the relay's: EPL is epl"
          (fun (sport, key) -> LiveScore.liveSportKey sport = Some key)
          (Sport.EPL, "epl")
          (Sport.EPL, "premier")

      Verify.check "the keys are the relay's: the EFL Trophy is efltrophy"
          (fun (sport, key) -> LiveScore.liveSportKey sport = Some key)
          (Sport.EFLTrophy, "efltrophy")
          (Sport.EFLTrophy, "efltroph")

      // All sixteen, by value, so a key mistyped for a league nobody has checked (FA Cup, a UEFA qualifying slug) fails here. The values are
      // the relay's V2_LEAGUES keys; on 2026-11-11 each answered 200 on the deployed relay (see `LiveScore.liveSportKey`).
      Verify.check "each of the sixteen soccer sports asks for the relay's key for it"
          (fun pairs -> pairs |> List.forall (fun (sport, key) -> LiveScore.liveSportKey sport = Some key))
          [ (Sport.EPL, "epl"); (Sport.MLS, "mls"); (Sport.LaLiga, "laliga"); (Sport.SerieA, "seriea"); (Sport.Bundesliga, "bundesliga")
            (Sport.Ligue1, "ligue1"); (Sport.UEFAChampionsLeague, "ucl"); (Sport.UEFAChampionsLeagueQualifying, "uclqual")
            (Sport.UEFAEuropaLeague, "europa"); (Sport.UEFAEuropaLeagueQualifying, "europaqual")
            (Sport.UEFAEuropaConferenceLeague, "conference"); (Sport.UEFAEuropaConferenceLeagueQualifying, "conferencequal")
            (Sport.FIFAWorldCup, "wc26"); (Sport.EFLCup, "eflcup"); (Sport.EFLTrophy, "efltrophy"); (Sport.FACup, "facup") ]
          [ (Sport.EPL, "epl"); (Sport.FACup, "fa") ]

      // The three EFL leagues, by value. On 2026-12-01 each key answered 200 on the deployed relay and an unknown key's 400 named all three as supported
      // (see `LiveScore.liveSportKey`); they are the relay's `V2_LEAGUES` keys, not the labels lower-cased.
      Verify.check "the EFL Championship, League One and League Two ask for the relay's keys eflchamp, eflone and efltwo"
          (fun pairs -> pairs |> List.forall (fun (sport, key) -> LiveScore.liveSportKey sport = Some key))
          [ (Sport.EFLChampionship, "eflchamp"); (Sport.EFLLeagueOne, "eflone"); (Sport.EFLLeagueTwo, "efltwo") ]
          [ (Sport.EFLChampionship, "eflchampionship") ]

      Verify.check "no two soccer sports share a feed key"
          (fun sports -> (sports |> List.choose LiveScore.liveSportKey |> List.distinct |> List.length) = List.length sports)
          (allSports |> List.filter (fun s -> (sportMeta s).IsSoccer))
          [ Sport.EPL; Sport.EPL ]

      Verify.check "the window includes the start time itself"
          (fun now -> LiveScore.inLiveWindowAt (at now) epl)
          "2026-11-21T12:30:00Z"
          "2026-11-21T12:29:59Z"

      Verify.check "the window includes its last instant, three hours after the start"
          (fun now -> LiveScore.inLiveWindowAt (at now) epl)
          "2026-11-21T15:30:00Z"
          "2026-11-21T15:30:01Z"

      // CC-CMD Open question 1 (owner, 2026-11-22, "Go with Claude's best recommendations"): the named state when a card's window ends.
      Verify.check "a card's window has not ended at its last instant and has ended one second after"
          (fun now -> not (LiveScore.windowEndedAt (at now) epl))
          "2026-11-21T15:30:00Z"
          "2026-11-21T15:30:01Z"

      Verify.check "a row with no start time has no window to end"
          (fun start -> not (LiveScore.windowEndedAt (at "2026-11-22T09:00:00Z") (game Sport.EPL start None None None)))
          None
          kickoff

      Verify.check "a live answer becomes LiveStopped when the window ends, and keeps its score"
          (fun reading -> LiveScore.stoppedFrom reading = LiveScore.LiveStopped(2, 1))
          (LiveScore.LiveNow(2, 1, Some "88'"))
          (LiveScore.LiveNow(2, 2, Some "88'"))

      Verify.check "half time becomes LiveStopped too, because the break can outlast the window"
          (fun reading -> LiveScore.stoppedFrom reading = LiveScore.LiveStopped(0, 1))
          (LiveScore.HalfTime(0, 1))
          (LiveScore.HalfTime(1, 0))

      Verify.check "full time, an unavailable feed and no reading are left as they are when the window ends"
          (fun reading -> LiveScore.stoppedFrom reading = reading)
          (LiveScore.FullTime(2, 1))
          (LiveScore.LiveNow(2, 1, None))

      Verify.check "an unavailable feed is left as it is, with its reason"
          (fun reading -> LiveScore.stoppedFrom reading = reading)
          (LiveScore.LiveUnavailable "the feed did not answer: HTTP 503")
          (LiveScore.HalfTime(0, 0))

      Verify.check "a stopped card keeps its score and stays In progress (the archive has not finalised it)"
          (fun archive -> LiveScore.foldReading archive (LiveScore.LiveStopped(2, 1)) = InProgress(2, 1))
          Scheduled
          (Final(2, 1, false))

      Verify.check "a stopped card says live updates stopped, and says nothing once the archive finalises"
          (fun archive -> LiveScore.liveNoteFor archive (LiveScore.LiveStopped(2, 1)) = "live updates stopped")
          Scheduled
          (Final(2, 1, false))

      Verify.check "a row with no start time is never in a window"
          (fun start -> LiveScore.inLiveWindowAt (at "2026-11-21T13:00:00Z") (game Sport.EPL start None None None))
          kickoff
          None

      Verify.check "one key per sport with a card in its window, and none for a card outside it"
          (fun now ->
              let slate = [ epl; { epl with Id = "g2" }; game Sport.EFLTrophy (Some(at "2026-11-21T09:00:00Z")) None None None ]
              let keys = LiveScore.liveKeysAt (at now) slate
              keys = [ "epl" ])
          "2026-11-21T13:00:00Z"
          "2026-11-21T09:30:00Z"

      // Until 2026-11-22 the counterexample was MLB; MLB has a key now (the other sports are asked about), so the property is about a sport the relay has NO key for.
      Verify.check "a sport with no feed key (CFL) is never asked about, even inside its window"
          (fun sport -> List.isEmpty (LiveScore.liveKeysAt (at "2026-11-21T13:00:00Z") [ game sport kickoff None None None ]))
          Sport.CFL
          Sport.EPL

      // Fix-review 2026-11-11, defence F18: `pollableAt`'s window test mutated to the END of the window alone kept every check green, because the pair
      // above fails at 09:30Z for a reason that is not epl's lower bound (the efltrophy card's own kickoff is the only thing that moves). ONE card, one second either side of its kickoff:
      // the fail input can fail only on the lower bound. Asked before kickoff, a viewer would cost the relay a request a minute for the hours before the match.
      Verify.check "a card is asked about from its kickoff and not a second before it"
          (fun now -> LiveScore.liveKeysAt (at now) [ epl ] = [ "epl" ])
          "2026-11-21T12:30:00Z"
          "2026-11-21T12:29:59Z"

      // Three separate instants, because one check with a before and an after never asked about DURING: `now <= start + 3h` mutated to
      // `now <= start` kept the old check green while the poll's timer would have stopped at kickoff (review 2026-11-11, semantics F3).
      // Review 2026-11-11 (poll S4, S18): the deadline is longer than the period so the in-flight guard can hold a key across a tick (a shorter one ends every request
      // first and the guard could never fire), and no longer than three periods so a hung request is reported within three ticks.
      Verify.check "a poll request's deadline is longer than the period and at most three periods"
          (fun deadline -> deadline > LiveScore.LivePollMs && deadline <= 3 * LiveScore.LivePollMs)
          LiveScore.LivePollTimeoutMs
          LiveScore.LivePollMs

      Verify.check "work is ahead before a window"
          (fun now -> LiveScore.liveWorkAheadAt (at now) [ epl ])
          "2026-11-21T10:00:00Z"
          "2026-11-21T15:30:01Z"

      Verify.check "work is ahead while a match is in play, which is what keeps the timer running"
          (fun now -> LiveScore.liveWorkAheadAt (at now) [ epl ])
          "2026-11-21T13:15:00Z"
          "2026-11-21T15:30:01Z"

      Verify.check "work is ahead at the last instant of the window and not after it"
          (fun now -> LiveScore.liveWorkAheadAt (at now) [ epl ])
          "2026-11-21T15:30:00Z"
          "2026-11-21T15:30:01Z"

      Verify.check "a slate with no card of a sport the feed is asked about has no live work ahead"
          (fun sport -> LiveScore.liveWorkAheadAt (at "2026-11-21T10:00:00Z") [ game sport kickoff None None None ])
          Sport.EPL
          Sport.CFL

      // Review 2026-11-11, poll S20: only inLiveWindowAt had a start-less case, so a start-less soccer row could keep the timer armed unseen.
      Verify.check "a soccer row with no start time has no live work ahead, as it is never in a window"
          (fun start -> LiveScore.liveWorkAheadAt (at "2026-11-21T10:00:00Z") [ game Sport.EPL start None None None ])
          kickoff
          None

      // Review 2026-11-11, poll S1: the archive's Final wins over any reading, so an answer about a finalised card changes nothing.
      Verify.check "a card the archive has finalised is not asked about, though it is inside its window"
          (fun g -> LiveScore.liveKeysAt (at "2026-11-21T14:50:00Z") [ g ] = [ "epl" ])
          epl
          finalised

      Verify.check "a slate with one finalised card and one card in play asks for the card in play's key only"
          (fun slate -> LiveScore.liveKeysAt (at "2026-11-21T14:50:00Z") slate = [ "efltrophy" ])
          [ finalised; game Sport.EFLTrophy kickoff None None None ]
          [ epl; game Sport.EFLTrophy kickoff None None None ]

      Verify.check "no live work is ahead when the only soccer card is finalised"
          (fun g -> LiveScore.liveWorkAheadAt (at "2026-11-21T14:50:00Z") [ g ])
          epl
          finalised

      // Review 2026-11-11, poll S9 and S16: the selection of cards an answer is told was an inline closure nothing pinned.
      Verify.check "an answer for the epl key is told the epl cards and no other league's"
          (fun other ->
              [ epl; game other kickoff None None None ]
              |> List.filter (LiveScore.answersTo "epl" (at "2026-11-21T13:00:00Z"))
              |> List.length = 1)
          Sport.MLS
          Sport.EPL

      Verify.check "an answer is told only the cards inside their window"
          (fun now -> LiveScore.answersTo "epl" (at now) epl)
          "2026-11-21T13:00:00Z"
          "2026-11-21T16:00:00Z"

      // Fix-review 2026-11-11, defence F19: the pair above tests only the far end of the window, so `answersTo` reduced to `now <= start + 3h` kept every check green
      // and a failed feed would stamp `live score unavailable` on every card of the league hours before its kickoff. One second either side of the kickoff.
      Verify.check "an answer is told a card from its kickoff and not a second before it"
          (fun now -> LiveScore.answersTo "epl" (at now) epl)
          "2026-11-21T12:30:00Z"
          "2026-11-21T12:29:59Z"

      // THE CASE (CC-CMD fact 1: a synthetic row read `Scheduled` 45 minutes in, 2026-11-11): no score in the archive, 45 minutes in. A reading turns it into in progress.
      Verify.check "a started row with no score and a live reading is in progress with that score"
          (fun reading -> LiveScore.foldReading (gameStateAt (at "2026-11-21T13:15:00Z") epl) reading = InProgress(1, 0))
          (LiveScore.LiveNow(1, 0, Some "45'"))
          LiveScore.NoReading

      Verify.check "a half-time reading keeps the card in progress with its score, never final"
          (fun reading -> LiveScore.foldReading (gameStateAt (at "2026-11-21T13:15:00Z") epl) reading = InProgress(1, 0))
          (LiveScore.HalfTime(1, 0))
          LiveScore.NoReading

      // Fix-review round 3 (defence F5): the guard was checked with a live reading only, so HalfTime and FullTime could take a card back from Final unseen.
      Verify.check "a card the archive has finalised is never taken back by any reading: none, live, half time, full time or unavailable"
          (fun archive ->
              [ LiveScore.NoReading
                LiveScore.LiveNow(0, 0, None)
                LiveScore.LiveNow(1, 0, Some "34'")
                LiveScore.HalfTime(1, 0)
                LiveScore.FullTime(2, 1)
                LiveScore.LiveUnavailable "x" ]
              |> List.forall (fun reading -> LiveScore.foldReading archive reading = archive))
          (Final(2, 1, false))
          Scheduled

      Verify.check "a reading that says full time keeps the card in progress, never final"
          (fun reading -> LiveScore.foldReading (gameStateAt (at "2026-11-21T14:40:00Z") epl) reading = InProgress(2, 2))
          (LiveScore.FullTime(2, 2))
          (LiveScore.LiveNow(2, 1, None))

      // Final opens the amnesty zone and Pick'em grading; only the archive may say a game is over, and a reading cannot take it back.
      Verify.check "the archive's Final is never taken back by a reading"
          (fun g ->
              let state = LiveScore.foldReading (gameStateAt (at "2026-11-21T16:00:00Z") g) (LiveScore.LiveNow(0, 0, None))
              state = Final(2, 1, false))
          (game Sport.EPL kickoff (Some "2026-11-21 14:35:00") (Some 2) (Some 1))
          (game Sport.EPL kickoff None (Some 2) (Some 1))

      Verify.check "no reading and an unavailable reading leave the archive's own answer"
          (fun reading -> LiveScore.foldReading (gameStateAt (at "2026-11-21T13:15:00Z") epl) reading = Scheduled)
          (LiveScore.LiveUnavailable "the feed did not answer")
          (LiveScore.LiveNow(1, 0, None))

      // The card folds over its CURRENT state signal, so a state set from outside the page's data is the archive it folds over.
      Verify.check "no reading leaves any archive state exactly as it is"
          (fun archive -> LiveScore.foldReading archive LiveScore.NoReading = InProgress(1, 0))
          (InProgress(1, 0))
          Scheduled

      Verify.check "a score reading turns a Scheduled archive state into in progress with that score"
          (fun archive -> LiveScore.foldReading archive (LiveScore.LiveNow(1, 0, None)) = InProgress(1, 0))
          Scheduled
          (Final(1, 0, false))

      Verify.check "a placeholder score before kickoff is still Scheduled under no reading"
          (fun now -> LiveScore.foldReading (gameStateAt (at now) (game Sport.EPL kickoff None (Some 0) (Some 0))) LiveScore.NoReading = Scheduled)
          "2026-11-21T12:00:00Z"
          "2026-11-21T13:00:00Z"

      Verify.check "the note beside the score is the feed's clock, the words Full time, or the reason, and nothing otherwise"
          (fun (reading, text) -> LiveScore.liveNoteText reading = text)
          (LiveScore.LiveNow(1, 0, Some "45'"), "45'")
          (LiveScore.LiveNow(1, 0, Some "45'"), "")

      Verify.check "full time is worded Full time"
          (fun (reading, text) -> LiveScore.liveNoteText reading = text)
          (LiveScore.FullTime(1, 0), "Full time")
          (LiveScore.FullTime(1, 0), "Final")

      Verify.check "an unavailable score is said in words"
          (fun (reading, text) -> LiveScore.liveNoteText reading = text)
          (LiveScore.LiveUnavailable "x", "live score unavailable")
          (LiveScore.LiveUnavailable "x", "")

      Verify.check "a game the archive has finalised carries no live note, whatever the reading says"
          (fun archive -> LiveScore.liveNoteFor archive (LiveScore.FullTime(2, 1)) = "")
          (Final(2, 1, false))
          (InProgress(2, 1))

      Verify.check "a game that is not final carries the reading's note"
          (fun archive -> LiveScore.liveNoteFor archive (LiveScore.FullTime(2, 1)) = "Full time")
          (InProgress(2, 1))
          (Final(2, 1, false))

      Verify.check "a half-time reading says Half time, and a game the archive has finalised carries no such note"
          (fun archive -> LiveScore.liveNoteFor archive (LiveScore.HalfTime(1, 0)) = "Half time")
          (InProgress(1, 0))
          (Final(1, 0, false))

      Verify.check "half time and full time are different words"
          (fun reading -> LiveScore.liveNoteText reading = "Half time")
          (LiveScore.HalfTime(1, 0))
          (LiveScore.FullTime(1, 0))

      Verify.check "no reading and a live reading with no clock say nothing"
          (fun reading -> LiveScore.liveNoteText reading = "")
          (LiveScore.LiveNow(1, 0, None))
          (LiveScore.FullTime(1, 0))

      // Review 2026-11-11 (decoder S8, S10, S24): the reason behind `live score unavailable` was carried and never read.
      Verify.check "the reason is the reading's own while the note says unavailable"
          (fun reading -> LiveScore.liveWhyFor Scheduled reading = "the feed has no game for this card")
          (LiveScore.LiveUnavailable "the feed has no game for this card")
          (LiveScore.LiveUnavailable "another reason")

      // Fix-review 2026-11-11, defence F22: the titles said "a clock, full time or no reading" and "a game the archive has finalised", and the inputs were ONE of each (a clock; a regulation final), so
      // `| _, FullTime _ -> "full time"` added above the catch-all, or the Final arm narrowed to `Final(_, _, false)`, kept every check green. Each class is now every member.
      Verify.check "a clock, half time, full time or no reading carries no reason"
          (fun readings -> readings |> List.forall (fun reading -> LiveScore.liveWhyFor Scheduled reading = ""))
          [ LiveScore.LiveNow(1, 0, Some "34'"); LiveScore.LiveNow(1, 0, None); LiveScore.HalfTime(1, 0); LiveScore.FullTime(1, 0); LiveScore.NoReading ]
          [ LiveScore.LiveNow(1, 0, Some "34'"); LiveScore.LiveUnavailable "x" ]

      Verify.check "a game the archive has finalised carries no reason, in regulation or after extra time, as it carries no live note"
          (fun archives -> archives |> List.forall (fun archive -> LiveScore.liveWhyFor archive (LiveScore.LiveUnavailable "x") = ""))
          [ Final(2, 1, false); Final(2, 1, true) ]
          [ Final(2, 1, true); Scheduled ] ]

// ---------------------------------------------------------------------------
// The live feed (docs/CC-CMD-2026-11-11-soccer-live-scores.md, Task 6). The bodies below are EXCERPTS of what the relay served
// on 2026-11-11, the keys as served with the per-game lists (`matchEvents`, `streams`, `recentWPHistory`) and the win-probability objects left out:
// a probe of /v2/games?sport=epl&date=2026-11-08 (`finalBody`) and ?sport=efltrophy&date=2026-11-11 before kickoff (`preBody`), and THREE BODIES OF ONE GAME (Barnsley v Oldham Athletic) CAPTURED THE SAME EVENING by
// `live-shape-capture` (`outbox/live-capture-efltrophy-2026-11-11-<HHMM>Z.json`, `v2.body`; each capture held two games, the second (Sheffield Wednesday v Accrington) is dropped here and `count` is set to 1): `liveRealBody` is the capture of 19:18:54Z (Barnsley v Oldham Athletic, 18', 0-0),
// `halftimeRealBody` the capture of 19:54:02Z (the same game at half time, 3-0, clock `45'+3'`, `situation.isHalftime: true`; the state word stays `live`, only the flag says so), and
// `finalRealBody` the capture of 20:59:30Z (the same game at 5-2, `final`, clock `90'+3'`, `situation: null`) taken while the archive row still had no score: it was finalised at
// 21:00:26Z (the capture of 21:21:25Z shows it scored). Read through the relay but NOT in a committed capture: the second half (74' and 76', `periodNum` 2, `isHalftime: false`, 20:34Z).
// Not captured: stoppage time of the second half while live, extra time, a shootout.
// ---------------------------------------------------------------------------

let private liveFeed () =
    let finalBody =
        """{"sport":"epl","date":"2026-11-08","games":[{"id":"espn:401879240","espnEventId":"401879240","sport":"epl","league":"EPL","state":"final","start":"2026-11-08T16:30Z","home":{"name":"Manchester United","abbr":"MAN","score":4},"away":{"name":"Aston Villa","abbr":"AVL","score":4},"clock":"90'+9'","periodNum":0,"periodLabel":"","venue":"Old Trafford","round":"English Premier League","situation":null}],"count":1,"source":"espn-wc","ts":1794378859941}"""

    let preBody =
        """{"sport":"efltrophy","date":"2026-11-11","games":[{"id":"espn:401911177","espnEventId":"401911177","sport":"efltrophy","league":"EFL Trophy","state":"pre","start":"2026-11-11T19:00Z","home":{"name":"Barnsley","abbr":"BAR","score":0},"away":{"name":"Oldham Athletic","abbr":"OLD","score":0},"clock":"0'","periodNum":0,"periodLabel":"","venue":"Oakwell","round":"EFL Trophy, Northern Group G","situation":null,"matchEvents":[],"streams":[]}],"count":1,"source":"espn-wc","ts":1794378915750}"""

    let feedGame id state home away clock : LiveFeed.FeedGame =
        { EspnEventId = Some id
          HomeName = None
          AwayName = None
          PeriodLabel = None
          State = state
          HomeScore = home
          AwayScore = away
          Clock = clock
          IsHalftime = false }
    // The fields the checks of this group are about. A served body also carries the club names and the period label (asserted in "Live scores, other sports"), which these checks do not compare.
    let core (g: LiveFeed.FeedGame) = (g.EspnEventId, g.State, g.HomeScore, g.AwayScore, g.Clock, g.IsHalftime)
    let decodedCore (body: string) = LiveFeed.decodeFeed body |> Result.map (List.map core)

    let liveRealBody =
        """{"sport":"efltrophy","date":"2026-11-11","games":[{"id":"espn:401911177","espnEventId":"401911177","sport":"efltrophy","league":"EFL Trophy","state":"live","start":"2026-11-11T19:00Z","home":{"name":"Barnsley","abbr":"BAR","score":0},"away":{"name":"Oldham Athletic","abbr":"OLD","score":0},"clock":"18'","periodNum":1,"periodLabel":"18'","venue":"Oakwell","round":"EFL Trophy, Northern Group G","situation":{"elapsed":18,"isStoppage":false,"isHalftime":false,"isShootout":false,"manAdvantage":null,"homeSOT":0,"awaySOT":0,"hasStats":false}}],"count":1,"source":"espn-wc","ts":1794424735294}"""

    let finalRealBody =
        """{"sport":"efltrophy","date":"2026-11-11","games":[{"id":"espn:401911177","espnEventId":"401911177","sport":"efltrophy","league":"EFL Trophy","state":"final","start":"2026-11-11T19:00Z","home":{"name":"Barnsley","abbr":"BAR","score":5},"away":{"name":"Oldham Athletic","abbr":"OLD","score":2},"clock":"90'+3'","periodNum":0,"periodLabel":"","venue":"Oakwell","round":"EFL Trophy, Northern Group G","situation":null}],"count":1,"source":"espn-wc","ts":1794430770749}"""

    let halftimeRealBody =
        """{"sport":"efltrophy","date":"2026-11-11","games":[{"id":"espn:401911177","espnEventId":"401911177","sport":"efltrophy","league":"EFL Trophy","state":"live","start":"2026-11-11T19:00Z","home":{"name":"Barnsley","abbr":"BAR","score":3},"away":{"name":"Oldham Athletic","abbr":"OLD","score":0},"clock":"45'+3'","periodNum":1,"periodLabel":"45'","venue":"Oakwell","round":"EFL Trophy, Northern Group G","situation":{"elapsed":45,"isStoppage":true,"isHalftime":true,"isShootout":false,"manAdvantage":null,"homeSOT":0,"awaySOT":0,"hasStats":false}}],"count":1,"source":"espn-wc","ts":1794426843196}"""

    let card (espn: string option) : Game =
        { Id = "g1"
          Sport = Sport.EPL
          League = "EPL"
          Day = Some(fieldDayAt (at "2026-11-08T12:00:00Z"))
          Home = "Man Utd"
          Away = "Aston Villa"
          HomeScore = None
          AwayScore = None
          Venue = None
          Streams = None
          Note = None
          LocalNote = None
          Crew = None
          Tags = NotPresent
          StartTime = Some(at "2026-11-08T16:30:00Z")
          RawStartTime = None
          DramaPeak = None
          DramaArc = NotPresent
          OpeningOdds = NotPresent
          ClosingOdds = NotPresent
          Overtime = RegulationOnly
          EspnEventId = espn
          BsdEventId = None
          FinalizedAt = None }

    let one (game: string) : string = sprintf """{"games":[%s]}""" game

    // Half time (owner approved 2026-11-11, after the capture of 19:54Z): the feed says `live` and `situation.isHalftime: true`. Bodies for the flag's every shape.
    let liveHalf = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"45'+2'","situation":{"isHalftime":true}}"""
    let liveHalfNoScore = one """{"espnEventId":"7","state":"live","home":{},"away":{},"clock":"45'","situation":{"isHalftime":true}}"""
    let finalHalf = one """{"espnEventId":"7","state":"final","home":{"score":2},"away":{"score":1},"clock":"90'","situation":{"isHalftime":true}}"""
    let preHalf = one """{"espnEventId":"7","state":"pre","home":{"score":0},"away":{"score":0},"clock":"0'","situation":{"isHalftime":true}}"""
    let situationNull = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"34'","situation":null}"""
    let situationNoFlag = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"34'","situation":{"elapsed":34}}"""
    let situationFlagNull = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"34'","situation":{"isHalftime":null}}"""
    let situationFlagFalse = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"34'","situation":{"isHalftime":false}}"""
    let flagString = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"situation":{"isHalftime":"true"}}"""
    let flagNumber = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"situation":{"isHalftime":1}}"""
    let situationString = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"situation":"x"}"""
    // Fix-review round 3 (defence F3): `isStoppage` (the clock has a `+`) and `isHalftime` (ESPN's status) are set independently by the relay, and every captured body had them equal
    // (false/false at 18', true/true at the break). A game in ADDED TIME with the ball in play is stoppage true and half time false: the case the feature exists to tell apart.
    let liveStoppage = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"45'+2'","situation":{"elapsed":45,"isStoppage":true,"isHalftime":false}}"""
    let liveStoppageLate = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"90'+4'","situation":{"elapsed":90,"isStoppage":true,"isHalftime":false}}"""
    // Two live games in ONE feed, the first at the break and the second in play (defence F4).
    let twoGamesOneAtTheBreak =
        """{"games":[{"espnEventId":"1","state":"live","home":{"score":1},"away":{"score":0},"clock":"45'+2'","situation":{"isHalftime":true}},{"espnEventId":"2","state":"live","home":{"score":2},"away":{"score":2},"clock":"34'","situation":{"isHalftime":false}}]}"""

    let halftimeFlags (body: string) : Result<bool list, string> =
        LiveFeed.decodeFeed body |> Result.map (List.map (fun g -> g.IsHalftime))

    let readReal (body: string) : Result<LiveScore.LiveReading, string> =
        LiveFeed.decodeFeed body |> Result.map (fun parsed -> LiveFeed.readingFor parsed (card (Some "401911177")))

    let readThrough (body: string) : Result<LiveScore.LiveReading, string> =
        LiveFeed.decodeFeed body |> Result.map (fun parsed -> LiveFeed.readingFor parsed (card (Some "7")))

    let isUnavailable (r: Result<LiveScore.LiveReading, string>) : bool =
        match r with
        | Ok(LiveScore.LiveUnavailable _) -> true
        | _ -> false

    let errorMentions (text: string) (r: Result<LiveFeed.FeedGame list, string>) : bool =
        match r with
        | Error e -> e.Contains text
        | Ok _ -> false

    let liveAsym = one """{"espnEventId":"7","state":"live","home":{"score":2},"away":{"score":1},"clock":"34'"}"""
    let liveSwapped = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":2},"clock":"34'"}"""
    let liveHomeNull = one """{"espnEventId":"7","state":"live","home":{"score":null},"away":{"score":1},"clock":"34'"}"""
    let liveNoScoreKey = one """{"espnEventId":"7","state":"live","home":{},"away":{},"clock":"34'"}"""
    let liveClock = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":"12'"}"""
    let liveNullClock = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":null}"""
    let liveAbsentClock = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0}}"""
    let finalBoth = one """{"espnEventId":"7","state":"final","home":{"score":2},"away":{"score":1},"clock":"90'"}"""
    let finalNoScore = one """{"espnEventId":"7","state":"final","home":{},"away":{}}"""
    let finalOneSide = one """{"espnEventId":"7","state":"final","home":{"score":2},"away":{}}"""
    let preScored = one """{"espnEventId":"7","state":"pre","home":{"score":2},"away":{"score":1},"clock":"0'"}"""
    let stateMissing = one """{"espnEventId":"7","home":{"score":1},"away":{"score":0}}"""
    let scoreFloat = one """{"espnEventId":"7","state":"live","home":{"score":1.5},"away":{"score":0}}"""
    let scoreString = one """{"espnEventId":"7","state":"live","home":{"score":"1"},"away":{"score":"0"}}"""
    let scoreHuge = one """{"espnEventId":"7","state":"live","home":{"score":2147483648},"away":{"score":0}}"""
    let scoreNegative = one """{"espnEventId":"7","state":"live","home":{"score":-1},"away":{"score":0}}"""
    // Fix-review 2026-11-11, decoder F5: HomeScore and AwayScore are two call sites, and every bad body above put its bad value on `home` (scoreString put it on both, where the home
    // error arrives first). Each of these has a good home score, so the error can only come from the away side.
    let awayFloat = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":1.5}}"""
    let awayString = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":"0"}}"""
    let awayHuge = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":2147483648}}"""
    let awayNegative = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":-1}}"""
    let awayBool = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":true}}"""
    let clockNumber = one """{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0},"clock":34}"""

    let oneBadOfTwo =
        """{"games":[{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0}},{"espnEventId":"8","home":{"score":1},"away":{"score":0}}]}"""

    let twoGood =
        """{"games":[{"espnEventId":"7","state":"live","home":{"score":1},"away":{"score":0}},{"espnEventId":"8","state":"pre","home":{"score":0},"away":{"score":0}}]}"""

    let feed =
        [ feedGame "401879240" "live" (Some 1) (Some 0) (Some "34'")
          feedGame "401879241" "pre" (Some 0) (Some 0) (Some "0'")
          feedGame "401879242" "final" (Some 2) (Some 1) (Some "90'+4'") ]

    [ Verify.check "a served final game decodes to its id, state, both scores and the clock as served"
          (fun body ->
              let expected = Ok [ core (feedGame "401879240" "final" (Some 4) (Some 4) (Some "90'+9'")) ]
              decodedCore body = expected)
          finalBody
          preBody

      Verify.check "a served pre game decodes with its score 0 and clock 0' (so a score is never read without the state)"
          (fun body ->
              let expected = Ok [ core (feedGame "401911177" "pre" (Some 0) (Some 0) (Some "0'")) ]
              decodedCore body = expected)
          preBody
          finalBody

      Verify.check "a body with no games list is an error, never an empty slate"
          (fun body -> (LiveFeed.decodeFeed body |> Result.isError))
          """{"sport":"epl","date":"2026-11-08","count":0}"""
          finalBody

      Verify.check "a game with no espnEventId is an error that names it"
          (fun body -> (LiveFeed.decodeFeed body |> Result.isError))
          """{"games":[{"id":"espn:1","state":"pre","home":{"score":0},"away":{"score":0}}]}"""
          finalBody

      Verify.check "a body that is not JSON is an error"
          (fun body -> (LiveFeed.decodeFeed body |> Result.isError))
          "<html>502</html>"
          finalBody

      Verify.check "the path asks for the sport key and the ET day"
          (fun (key, day) -> LiveFeed.feedPath key day = "/v2/games?sport=efltrophy&date=2026-11-11")
          ("efltrophy", "2026-11-11")
          ("efltrophy", "2026-11-10")

      Verify.check "a card joins its game by ESPN event id, not by position"
          (fun espn -> LiveFeed.readingFor feed (card espn) = LiveScore.LiveNow(1, 0, Some "34'"))
          (Some "401879240")
          (Some "401879242")

      Verify.check "a game the feed says is pre is no reading, whatever score it reports"
          (fun espn -> LiveFeed.readingFor feed (card espn) = LiveScore.NoReading)
          (Some "401879241")
          (Some "401879240")

      Verify.check "a game the feed says is final is full time, not live"
          (fun espn -> LiveFeed.readingFor feed (card espn) = LiveScore.FullTime(2, 1))
          (Some "401879242")
          (Some "401879240")

      Verify.check "a card the feed has no game for says so"
          (fun espn -> (match LiveFeed.readingFor feed (card espn) with LiveScore.LiveUnavailable _ -> true | _ -> false))
          (Some "999")
          (Some "401879240")

      Verify.check "a card with no ESPN event id cannot be joined and says so, rather than reading nothing"
          (fun espn -> (match LiveFeed.readingFor feed (card espn) with LiveScore.LiveUnavailable _ -> true | _ -> false))
          None
          (Some "401879240")

      Verify.check "a state word the page does not read is named, not guessed"
          (fun state ->
              match LiveFeed.readingFor [ feedGame "7" state (Some 1) (Some 0) None ] (card (Some "7")) with
              | LiveScore.LiveUnavailable why -> why.Contains state
              | _ -> false)
          "suspended"
          "live"

      Verify.check "a live game with no score is unavailable, not 0-0"
          (fun (home, away) ->
              match LiveFeed.readingFor [ feedGame "7" "live" home away None ] (card (Some "7")) with
              | LiveScore.LiveUnavailable _ -> true
              | _ -> false)
          (None, None)
          (Some 1, Some 0)

      Verify.check "an empty clock is no clock"
          (fun clock -> LiveFeed.readingFor [ feedGame "7" "live" (Some 1) (Some 0) clock ] (card (Some "7")) = LiveScore.LiveNow(1, 0, None))
          (Some "")
          (Some "12'")

      // The decoder's own contracts (review 2026-11-11, decoder S6 and S19). Everything above builds `FeedGame` values by hand, so the decoder was off the
      // path of every "no score" check; these run a served-shaped body through `decodeFeed` and then `readingFor`, the way the page does. Each pair is a
      // body the claim holds for and one it does not, so a check that always passes cannot pass here. The bodies are written to the keys the relay emits
      // (`adaptESPNWCSoccer`: `Number(x)` or null for a score, `displayClock` text for the clock); none is a capture of a game in play.
      Verify.check "a live body reads home first and away second, with its clock (an asymmetric score, so a swap shows)"
          (fun body -> readThrough body = Ok(LiveScore.LiveNow(2, 1, Some "34'")))
          liveAsym
          liveSwapped

      Verify.check "a live game whose score is null on one side is unavailable, never a zero"
          (fun body -> isUnavailable (readThrough body))
          liveHomeNull
          liveAsym

      Verify.check "a live game with no score key at all is unavailable, never 0-0"
          (fun body -> isUnavailable (readThrough body))
          liveNoScoreKey
          liveAsym

      Verify.check "a final game with no score is unavailable, never a fabricated 0-0 full time"
          (fun body -> isUnavailable (readThrough body))
          finalNoScore
          finalBoth

      Verify.check "a final game with a score on one side only is unavailable, never half a score"
          (fun body -> isUnavailable (readThrough body))
          finalOneSide
          finalBoth

      Verify.check "a final body with both scores is full time, home first"
          (fun body -> readThrough body = Ok(LiveScore.FullTime(2, 1)))
          finalBoth
          finalNoScore

      Verify.check "a null clock is no clock, not an error"
          (fun body -> readThrough body = Ok(LiveScore.LiveNow(1, 0, None)))
          liveNullClock
          liveClock

      Verify.check "an absent clock is no clock, not an error"
          (fun body -> readThrough body = Ok(LiveScore.LiveNow(1, 0, None)))
          liveAbsentClock
          liveClock

      Verify.check "a pre game that reports a nonzero score is still no reading"
          (fun body -> readThrough body = Ok LiveScore.NoReading)
          preScored
          liveAsym

      Verify.check "a game with no state is an error, never a read"
          (fun body -> LiveFeed.decodeFeed body |> Result.isError)
          stateMissing
          liveAsym

      Verify.check "a score that is not a whole number is an error naming the field"
          (fun body -> errorMentions "home.score" (LiveFeed.decodeFeed body))
          scoreFloat
          liveAsym

      Verify.check "a score served as a numeric string is an error naming the field, not a coerced number"
          (fun body -> errorMentions "home.score" (LiveFeed.decodeFeed body))
          scoreString
          liveAsym

      Verify.check "a score outside the int32 range is an error naming the field"
          (fun body -> errorMentions "home.score" (LiveFeed.decodeFeed body))
          scoreHuge
          liveAsym

      // Fix-review 2026-11-11, decoder F6 and defence F24: the lower bound was the int32 minimum, which no check pinned (it could be moved or removed with every check green) and which
      // has no meaning for a football score. A negative score is refused, the way a string or a fraction is.
      Verify.check "a negative score is an error naming the field, not a score drawn as -1"
          (fun body -> errorMentions "home.score" (LiveFeed.decodeFeed body))
          scoreNegative
          liveAsym

      Verify.check "a score of zero on each side decodes, so the lower bound is 0 and not 1"
          (fun body -> decodedCore body = Ok [ core (feedGame "7" "live" (Some 0) (Some 0) None) ])
          (one """{"espnEventId":"7","state":"live","home":{"score":0},"away":{"score":0}}""")
          liveAsym

      Verify.check "an away score that is not a whole number is an error naming the away field"
          (fun body -> errorMentions "away.score" (LiveFeed.decodeFeed body))
          awayFloat
          liveAsym

      Verify.check "an away score served as a numeric string is an error naming the away field, not a coerced number"
          (fun body -> errorMentions "away.score" (LiveFeed.decodeFeed body))
          awayString
          liveAsym

      Verify.check "an away score outside the int32 range is an error naming the away field"
          (fun body -> errorMentions "away.score" (LiveFeed.decodeFeed body))
          awayHuge
          liveAsym

      Verify.check "a negative away score is an error naming the away field"
          (fun body -> errorMentions "away.score" (LiveFeed.decodeFeed body))
          awayNegative
          liveAsym

      Verify.check "an away score that is a boolean is an error naming the away field"
          (fun body -> errorMentions "away.score" (LiveFeed.decodeFeed body))
          awayBool
          liveAsym

      Verify.check "a clock that is not text is an error naming the field"
          (fun body -> errorMentions "clock" (LiveFeed.decodeFeed body))
          clockNumber
          liveAsym

      // The two games in play captured on 2026-11-11 (the header above): the first real bodies of a match in play this page has read.
      Verify.check "a game in play, as captured at 19:18Z, decodes to its id, state, scores, clock and no half time"
          (fun body -> decodedCore body = Ok [ core (feedGame "401911177" "live" (Some 0) (Some 0) (Some "18'")) ])
          liveRealBody
          halftimeRealBody

      Verify.check "a game at half time, as captured at 19:54Z, decodes with its clock as served and the half-time flag set"
          (fun body -> decodedCore body = Ok [ core { feedGame "401911177" "live" (Some 3) (Some 0) (Some "45'+3'") with IsHalftime = true } ])
          halftimeRealBody
          liveRealBody

      Verify.check "a game in play, as captured, is read as live with its score and the feed's clock"
          (fun body -> readReal body = Ok(LiveScore.LiveNow(0, 0, Some "18'")))
          liveRealBody
          halftimeRealBody

      Verify.check "a game at half time, as captured, is read as half time with its score and not as its clock"
          (fun body -> readReal body = Ok(LiveScore.HalfTime(3, 0)))
          halftimeRealBody
          liveRealBody

      // The Full time ruling's case, on a real match (2026-11-11): the feed says `final` while the archive row has no score yet.
      Verify.check "a game that has finished, as captured at 20:59Z with the archive unscored, decodes to its score and its clock as served"
          (fun body -> decodedCore body = Ok [ core (feedGame "401911177" "final" (Some 5) (Some 2) (Some "90'+3'")) ])
          finalRealBody
          halftimeRealBody

      Verify.check "...and is read as full time with that score"
          (fun body -> readReal body = Ok(LiveScore.FullTime(5, 2)))
          finalRealBody
          halftimeRealBody

      Verify.check "...and a card the archive has not scored stays In progress with its score and a Full time note, while one the archive has finalised stays Final with none"
          (fun archive -> LiveScore.foldReading archive (LiveScore.FullTime(5, 2)) = InProgress(5, 2) && LiveScore.liveNoteFor archive (LiveScore.FullTime(5, 2)) = "Full time")
          (gameStateAt (at "2026-11-11T20:59:30Z") (card (Some "401911177")))
          (Final(5, 2, false))

      Verify.check "a live game that is not at half time carries the flag false whether `situation` is null, has no flag, or has a null or false one"
          (fun bodies -> bodies |> List.forall (fun body -> halftimeFlags body = Ok [ false ]))
          [ situationNull; situationNoFlag; situationFlagNull; situationFlagFalse; liveAsym ]
          [ situationNull; liveHalf ]

      Verify.check "a half-time flag that is not a boolean is an error naming the field, as a string score is"
          (fun bodies -> bodies |> List.forall (fun body -> errorMentions "isHalftime" (LiveFeed.decodeFeed body)))
          [ flagString; flagNumber ]
          [ flagString; liveHalf ]

      Verify.check "a `situation` that is not an object is an error naming it"
          (fun body -> errorMentions "situation" (LiveFeed.decodeFeed body))
          situationString
          liveHalf

      Verify.check "a live game in added time of a half, with the ball in play, is read as its clock and never as half time: only `situation.isHalftime` says half time"
          (fun bodies ->
              bodies
              |> List.forall (fun body ->
                  match readThrough body with
                  | Ok(LiveScore.LiveNow(1, 0, Some clock)) -> clock.Contains "+"
                  | _ -> false))
          [ liveStoppage; liveStoppageLate ]
          [ liveStoppage; liveHalf ]

      Verify.check "the half-time flag belongs to its own game: of two live games in one feed the one at the break reads half time and the other its own clock"
          (fun (atTheBreak, inPlay) ->
              match LiveFeed.decodeFeed twoGamesOneAtTheBreak with
              | Ok parsed ->
                  let read id = LiveFeed.readingFor parsed (card (Some id))
                  read atTheBreak = LiveScore.HalfTime(1, 0) && read inPlay = LiveScore.LiveNow(2, 2, Some "34'")
              | Error _ -> false)
          ("1", "2")
          ("2", "1")

      Verify.check "the half-time flag is read from a live game only: a finished game that carries it is still full time"
          (fun body -> readThrough body = Ok(LiveScore.FullTime(2, 1)))
          finalHalf
          liveHalf

      Verify.check "the half-time flag is read from a live game only: a game not started that carries it is still no reading"
          (fun body -> readThrough body = Ok LiveScore.NoReading)
          preHalf
          liveHalf

      Verify.check "a live game at half time that carries no score is unavailable, never half time at 0-0"
          (fun body -> isUnavailable (readThrough body))
          liveHalfNoScore
          liveHalf

      // PINNED as the current contract, not argued for: the relay owns the shape (CONTRACTS.md), so one malformed game fails the whole feed and every card of
      // that sport key that is inside its window and not finalised in the archive says "live score unavailable" with the decoder's message (`answersTo` and `liveNoteFor`
      // choose which; a card not yet started, past its window or finalised is not told), rather than the bad game being skipped and ITS card saying "the feed has no game".
      Verify.check "one malformed game fails the whole feed rather than being skipped"
          (fun body -> LiveFeed.decodeFeed body |> Result.isError)
          oneBadOfTwo
          twoGood ]

// ---------------------------------------------------------------------------
// One match under two ids. docs/CC-CMD-2026-11-11-soccer-live-scores.md, Open question 3 (owner ruling 2026-11-22).
//
// The six rows of the first check are the MLS rows of data/context-2026-11-21.json, VERBATIM (captured by the capture-render-fixture workflow, run
// 44968295236): three matches, each as a row with an ESPN event id and as a stub in the provider's own id scheme. Every other row is decoded through the
// same `gameDecoder` from a minimal body, the way the lineup cards do, and every MustFail is the neighbouring case that breaks exactly one condition of the
// rule, so a condition that stopped being read fails here instead of passing.
// ---------------------------------------------------------------------------

let private twinRows () =
    let decode (json: string) =
        match Thoth.Json.Decode.fromString gameDecoder json with
        | Ok g -> g
        | Error why -> failwithf "a test row did not decode: %s" why
    let real =
        [
        """{"id":"MLS_2026-11-21_e401933733","sport":"MLS","league":"MLS","date":"2026-11-21","home":"New England","away":"Philadelphia","home_score":2,"away_score":0,"venue":"Gillette Stadium","streams":"Apple TV","note":null,"tags":null,"crew":null,"local_note":null,"created_at":"2026-11-21 10:00:51","opening_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T10:02:44.554Z\",\"_oddsProof\":{\"adapterId\":\"odds-api\",\"sourceId\":\"odds-api-the-odds-api\"},\"moneyline\":{\"home\":190,\"away\":120,\"draw\":255}}","closing_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T18:50:06.110Z\",\"moneyline\":{\"home\":200,\"away\":115,\"draw\":260},\"_kickoff\":{\"at\":\"2026-11-21T19:00Z\",\"verified\":true,\"late_minutes\":null}}","drama_peak":null,"drama_arc":null,"espn_event_id":"401933733","went_to_ot":0,"finalized_at":"2026-11-21 21:15:25","start_time":"2026-11-21T19:00Z","importance":null,"inplay_odds":null,"bsd_event_id":"654250"}"""
        """{"id":"MLS_MLS-COM-000002_R16-07_roundonebestof3series_2026-11-21","sport":"MLS","series_key":"MLS-COM-000002_R16-07","round":"Round One Best-of-3 Series","game_number":1,"date":"2026-11-21","home":"New England Revolution","away":"Philadelphia Union","home_score":null,"away_score":null,"venue":"Gillette Stadium","streams":null,"note":null,"series_record":null,"series_margins":null,"importance":null,"league":"Major League Soccer - Cup Playoffs","crew":null,"created_at":"2026-11-09 21:22:33","opening_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T10:02:45.083Z\",\"_oddsProof\":{\"adapterId\":\"odds-api\",\"sourceId\":\"odds-api-the-odds-api\"},\"moneyline\":{\"home\":190,\"away\":120,\"draw\":255}}","closing_odds":null,"drama_peak":null,"drama_arc":null,"espn_event_id":null,"went_to_ot":null,"finalized_at":null,"start_time":null,"inplay_odds":null,"bsd_event_id":"654250"}"""
        """{"id":"MLS_2026-11-21_e401933732","sport":"MLS","league":"MLS","date":"2026-11-21","home":"Dallas","away":"Portland","home_score":3,"away_score":0,"venue":"Toyota Stadium","streams":"Apple TV","note":null,"tags":null,"crew":null,"local_note":null,"created_at":"2026-11-21 10:00:52","opening_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T10:02:44.554Z\",\"_oddsProof\":{\"adapterId\":\"odds-api\",\"sourceId\":\"odds-api-the-odds-api\"},\"moneyline\":{\"home\":-115,\"away\":245,\"draw\":295}}","closing_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T20:50:07.201Z\",\"moneyline\":{\"home\":-120,\"away\":260,\"draw\":290},\"_kickoff\":{\"at\":\"2026-11-21T21:00Z\",\"verified\":true,\"late_minutes\":null}}","drama_peak":null,"drama_arc":null,"espn_event_id":"401933732","went_to_ot":0,"finalized_at":"2026-11-21 23:15:25","start_time":"2026-11-21T21:00Z","importance":null,"inplay_odds":null,"bsd_event_id":"654251"}"""
        """{"id":"MLS_MLS-COM-000002_R16-04_roundonebestof3series_2026-11-21","sport":"MLS","series_key":"MLS-COM-000002_R16-04","round":"Round One Best-of-3 Series","game_number":1,"date":"2026-11-21","home":"FC Dallas","away":"Portland Timbers","home_score":null,"away_score":null,"venue":"Toyota Stadium","streams":null,"note":null,"series_record":null,"series_margins":null,"importance":null,"league":"Major League Soccer - Cup Playoffs","crew":null,"created_at":"2026-11-09 21:22:34","opening_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T10:02:45.083Z\",\"_oddsProof\":{\"adapterId\":\"odds-api\",\"sourceId\":\"odds-api-the-odds-api\"},\"moneyline\":{\"home\":-115,\"away\":245,\"draw\":295}}","closing_odds":null,"drama_peak":null,"drama_arc":null,"espn_event_id":null,"went_to_ot":null,"finalized_at":null,"start_time":null,"inplay_odds":null,"bsd_event_id":"654251"}"""
        """{"id":"MLS_2026-11-21_e401933739","sport":"MLS","league":"MLS","date":"2026-11-21","home":"Miami","away":"Columbus","home_score":null,"away_score":null,"venue":"Nu Stadium","streams":"Apple TV","note":null,"tags":null,"crew":null,"local_note":null,"created_at":"2026-11-21 10:00:53","opening_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T10:02:44.554Z\",\"_oddsProof\":{\"adapterId\":\"odds-api\",\"sourceId\":\"odds-api-the-odds-api\"},\"moneyline\":{\"home\":-170,\"away\":340,\"draw\":350}}","closing_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T22:50:10.206Z\",\"moneyline\":{\"home\":-170,\"away\":350,\"draw\":340},\"_kickoff\":{\"at\":\"2026-11-21T23:00Z\",\"verified\":true,\"late_minutes\":null}}","drama_peak":null,"drama_arc":null,"espn_event_id":"401933739","went_to_ot":null,"finalized_at":null,"start_time":"2026-11-21T23:00Z","importance":null,"inplay_odds":null,"bsd_event_id":"654252"}"""
        """{"id":"MLS_MLS-COM-000002_R16-08_roundonebestof3series_2026-11-21","sport":"MLS","series_key":"MLS-COM-000002_R16-08","round":"Round One Best-of-3 Series","game_number":1,"date":"2026-11-21","home":"Inter Miami CF","away":"Columbus Crew","home_score":null,"away_score":null,"venue":"Nu Stadium","streams":null,"note":null,"series_record":null,"series_margins":null,"importance":null,"league":"Major League Soccer - Cup Playoffs","crew":null,"created_at":"2026-11-09 21:22:34","opening_odds":null,"closing_odds":null,"drama_peak":null,"drama_arc":null,"espn_event_id":null,"went_to_ot":null,"finalized_at":null,"start_time":null,"inplay_odds":null,"bsd_event_id":"654252"}"""
        ]
        |> List.map decode
    // The four NHL rows of the same capture, verbatim: two matches, each as a row with an ESPN id and a start time and as a lowercase row that carries an NHL API id in
    // `espn_event_id`, has the same score and no start time (CC-CMD Open question 4).
    let realNhl =
        [
        """{"id":"NHL_2026-11-21_e401892754","sport":"NHL","league":"NHL","date":"2026-11-21","home":"Hurricanes","away":"Oilers","home_score":7,"away_score":4,"venue":"Lenovo Center","streams":"NHL Net, CARNHL","note":null,"tags":null,"crew":null,"local_note":null,"created_at":"2026-11-21 10:00:31","opening_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T10:02:41.328Z\",\"_oddsProof\":{\"adapterId\":\"odds-api\",\"sourceId\":\"odds-api-the-odds-api\"},\"moneyline\":{\"home\":-180,\"away\":150},\"spread\":{\"home\":-1.5,\"away\":1.5,\"homePrice\":136,\"awayPrice\":-162},\"total\":{\"over\":6.5,\"under\":6.5}}","closing_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T17:50:16.705Z\",\"moneyline\":{\"home\":-238,\"away\":195},\"spread\":{\"home\":-1.5,\"away\":1.5,\"homePrice\":110,\"awayPrice\":-130},\"total\":{\"over\":6.5,\"under\":6.5},\"_kickoff\":{\"at\":\"2026-11-21T18:00Z\",\"verified\":true,\"late_minutes\":null}}","drama_peak":null,"drama_arc":null,"espn_event_id":"401892754","went_to_ot":0,"finalized_at":"2026-11-21 21:00:25","start_time":"2026-11-21T18:00Z","importance":null,"inplay_odds":null,"bsd_event_id":null}"""
        """{"id":"nhl_2026-11-21_e2026020359","sport":"NHL","league":"NHL","date":"2026-11-21","home":"Carolina Hurricanes","away":"Edmonton Oilers","home_score":7,"away_score":4,"venue":"Lenovo Center","streams":null,"note":null,"tags":null,"crew":null,"local_note":null,"created_at":"2026-11-21 20:55:18","opening_odds":null,"closing_odds":null,"drama_peak":null,"drama_arc":null,"espn_event_id":"2026020359","went_to_ot":0,"finalized_at":"2026-11-21 20:55:18","start_time":null,"importance":null,"inplay_odds":null,"bsd_event_id":null}"""
        """{"id":"NHL_2026-11-21_e401892755","sport":"NHL","league":"NHL","date":"2026-11-21","home":"Flames","away":"Blackhawks","home_score":3,"away_score":4,"venue":"Scotiabank Saddledome","streams":"ESPN+, CHSN","note":null,"tags":null,"crew":null,"local_note":null,"created_at":"2026-11-21 10:00:32","opening_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T10:02:41.328Z\",\"_oddsProof\":{\"adapterId\":\"odds-api\",\"sourceId\":\"odds-api-the-odds-api\"},\"moneyline\":{\"home\":-162,\"away\":136},\"spread\":{\"home\":-1.5,\"away\":1.5,\"homePrice\":160,\"awayPrice\":-192},\"total\":{\"over\":5.5,\"under\":5.5}}","closing_odds":"{\"source\":\"draftkings\",\"captured_at\":\"2026-11-21T20:20:02.873Z\",\"moneyline\":{\"home\":-162,\"away\":136},\"spread\":{\"home\":-1.5,\"away\":1.5,\"homePrice\":160,\"awayPrice\":-192},\"total\":{\"over\":5.5,\"under\":5.5},\"_kickoff\":{\"at\":\"2026-11-21T20:30Z\",\"verified\":true,\"late_minutes\":null}}","drama_peak":null,"drama_arc":null,"espn_event_id":"401892755","went_to_ot":1,"finalized_at":"2026-11-21 23:30:24","start_time":"2026-11-21T20:30Z","importance":null,"inplay_odds":null,"bsd_event_id":null}"""
        """{"id":"nhl_2026-11-21_e2026020360","sport":"NHL","league":"NHL","date":"2026-11-21","home":"Calgary Flames","away":"Chicago Blackhawks","home_score":3,"away_score":4,"venue":"Scotiabank Saddledome","streams":null,"note":null,"tags":null,"crew":null,"local_note":null,"created_at":"2026-11-21 23:26:43","opening_odds":null,"closing_odds":null,"drama_peak":null,"drama_arc":null,"espn_event_id":"2026020360","went_to_ot":1,"finalized_at":"2026-11-21 23:26:43","start_time":null,"importance":null,"inplay_odds":null,"bsd_event_id":null}"""
        ]
        |> List.map decode
    let eid (id: string) = sprintf ",\"espn_event_id\":\"%s\"" id
    let row (id: string) (sport: string) (home: string) (away: string) (extra: string) =
        decode (sprintf """{"id":"%s","sport":"%s","date":"2026-11-21","home":"%s","away":"%s"%s}""" id sport home away extra)
    let ids (rows: Game list) = rows |> List.map (fun g -> g.Id)
    let drawn (briefs: Brief list) (rows: Game list) = withoutShadowedRows briefs rows |> fst |> ids
    let notDrawn (briefs: Brief list) (rows: Game list) = withoutShadowedRows briefs rows |> snd |> ids
    let brief (gameId: string) (text: string) =
        match Thoth.Json.Decode.fromString briefDecoder (sprintf """{"game_id":"%s","brief_text":"%s"}""" gameId text) with
        | Ok b -> b
        | Error why -> failwithf "a test brief did not decode: %s" why
    // The stub as the provider writes it, and its twin as ESPN writes it: one match, two spellings of each club.
    let stub = row "s1" "MLS" "FC Dallas" "Portland Timbers" ""
    let twin = row "t1" "MLS" "Dallas" "Portland" (eid "7001")
    let pair = [ stub; twin ]
    let scoredBody = ",\"home_score\":1,\"away_score\":0"
    // An opening line as the archive stores it: a JSON string inside the row's JSON, the way `opening_odds` arrives. The trailing space is part of the row's JSON, not of the odds.
    let oddsBody = ""","opening_odds":"{\"source\":\"draftkings\",\"moneyline\":{\"home\":150,\"away\":140,\"draw\":275}}" """
    let otherDay = Some(fieldDayAt (at "2026-11-22T12:00:00Z"))

    [ Verify.check "the three real pairs of 2026-11-21: each stub is not drawn and each row with an ESPN id is, in the order they came"
          (fun (rows: Game list) ->
              drawn [] rows = [ "MLS_2026-11-21_e401933733"; "MLS_2026-11-21_e401933732"; "MLS_2026-11-21_e401933739" ]
              && notDrawn [] rows = [ "MLS_MLS-COM-000002_R16-07_roundonebestof3series_2026-11-21"
                                      "MLS_MLS-COM-000002_R16-04_roundonebestof3series_2026-11-21"
                                      "MLS_MLS-COM-000002_R16-08_roundonebestof3series_2026-11-21" ])
          real
          (real |> List.map (fun g -> { g with Day = None }))

      Verify.check "a stub is matched to a row of its own sport"
          (fun (rows: Game list) -> drawn [] rows = [ "t1" ])
          pair
          [ row "s1" "NBA" "FC Dallas" "Portland Timbers" ""; twin ]

      Verify.check "a stub is matched to a row of its own day"
          (fun (rows: Game list) -> drawn [] rows = [ "t1" ])
          pair
          [ { stub with Day = otherDay }; twin ]

      Verify.check "a stub is matched on both clubs, not on one"
          (fun (rows: Game list) -> drawn [] rows = [ "t1" ])
          pair
          [ row "s1" "MLS" "FC Dallas" "Seattle Sounders FC" ""; twin ]

      Verify.check "the clubs match in either orientation, because writers disagree about which side is home"
          (fun (rows: Game list) -> drawn [] rows = [ "t1" ])
          [ { stub with Home = stub.Away; Away = stub.Home }; twin ]
          [ row "s1" "MLS" "Portland Timbers" "Seattle Sounders FC" ""; twin ]

      Verify.check "one twin takes one stub: a second stub for the same match stays"
          (fun (rows: Game list) -> drawn [] rows = [ "s2"; "t1" ])
          [ stub; { stub with Id = "s2" }; twin ]
          [ stub; { stub with Id = "s2" }; twin; { twin with Id = "t2" } ]

      // Four AFL / AFLW double-headers in 2026 put the same two clubs on one day (St Kilda v Carlton on 2026-08-09 is one). The twin rule keys on the sport, so a men's stub is not
      // hidden by a women's row of the same two clubs, and the women's competition cannot swallow the men's match. The counterexample is the same pair as one sport, where the stub IS hidden.
      Verify.check "an AFL stub is not hidden by an AFLW row of the same two clubs on the same day: both are drawn (the twin rule is per sport)"
          (fun (rows: Game list) -> drawn [] rows = [ "m1"; "w1" ])
          [ row "m1" "AFL" "St Kilda" "Carlton" ""; row "w1" "AFLW" "St Kilda" "Carlton" (eid "aflapi:8988" + ",\"start_time\":\"2026-11-21T06:35Z\"") ]
          [ row "m1" "AFL" "St Kilda" "Carlton" ""; row "w1" "AFL" "St Kilda" "Carlton" (eid "401900001" + ",\"start_time\":\"2026-11-21T06:35Z\"") ]

      // The capture holds a recap for each of these four rows, keyed by the row's `espn_event_id` (the lowercase rows by their NHL API id). The text is not the point, the keys are.
      Verify.check "the two real NHL matches of 2026-11-21: the lowercase row with no start time is not drawn, though a recap joins it, because its twin has a recap too"
          (fun (rows: Game list) ->
              let recaps = [ "2026020359"; "401892754"; "2026020360"; "401892755" ] |> List.map (fun id -> brief id "A recap.")
              drawn recaps rows = [ "NHL_2026-11-21_e401892754"; "NHL_2026-11-21_e401892755" ]
              && notDrawn recaps rows = [ "nhl_2026-11-21_e2026020359"; "nhl_2026-11-21_e2026020360" ])
          realNhl
          (realNhl |> List.map (fun g -> { g with Day = None }))

      Verify.check "a stub with a brief whose twin has a brief too is not drawn: no brief is lost"
          (fun (briefs: Brief list, rows: Game list) -> drawn briefs rows = [ "t1" ])
          ([ brief "s1" "A report."; brief "7001" "A report." ], pair)
          ([ brief "s1" "A report." ], pair)

      Verify.check "a row with an ESPN id and a start time is never dropped, whatever its twin"
          (fun (rows: Game list) -> List.length (drawn [] rows) = 2)
          [ { twin with RawStartTime = Some "2026-11-21T18:00Z" }; { stub with EspnEventId = Some "7000"; RawStartTime = Some "2026-11-21T18:00Z" } ]
          [ { twin with RawStartTime = Some "2026-11-21T18:00Z" }; { stub with EspnEventId = Some "7000" } ]

      Verify.check "two rows that both carry an id are one match only when one of them has no start time"
          (fun (rows: Game list) -> drawn [] rows = [ "t1" ])
          [ { stub with EspnEventId = Some "7000" }; { twin with RawStartTime = Some "2026-11-21T18:00Z" } ]
          [ { stub with EspnEventId = Some "7000" }; twin ]

      Verify.check "a stub that has an id needs a twin that has a start time"
          (fun (rows: Game list) -> List.length (drawn [] rows) = 2)
          [ { stub with EspnEventId = Some "7000" }; twin ]
          [ { stub with EspnEventId = Some "7000" }; { twin with RawStartTime = Some "2026-11-21T18:00Z" } ]

      Verify.check "a stub that has a score its twin lacks stays"
          (fun (rows: Game list) -> drawn [] rows = [ "s1"; "t1" ])
          [ row "s1" "MLS" "FC Dallas" "Portland Timbers" scoredBody; twin ]
          pair

      Verify.check "a scored stub whose twin is also scored is not drawn"
          (fun (rows: Game list) -> drawn [] rows = [ "t1" ])
          [ row "s1" "MLS" "FC Dallas" "Portland Timbers" scoredBody; row "t1" "MLS" "Dallas" "Portland" (eid "7001" + scoredBody) ]
          [ row "s1" "MLS" "FC Dallas" "Portland Timbers" scoredBody; twin ]

      Verify.check "a stub that a brief joins to stays, because the brief would go with the card"
          (fun (briefs: Brief list, rows: Game list) -> drawn briefs rows = [ "s1"; "t1" ])
          ([ brief "s1" "A report." ], pair)
          ([ brief "elsewhere" "A report." ], pair)

      Verify.check "a brief with no text does not keep a stub"
          (fun (briefs: Brief list, rows: Game list) -> drawn briefs rows = [ "t1" ])
          ([ brief "s1" "   " ], pair)
          ([ brief "s1" "A report." ], pair)

      Verify.check "an event with no two clubs is never matched: two golf rows with the same names are both drawn"
          (fun (rows: Game list) -> List.length (drawn [] rows) = 2)
          [ row "s1" "golf" "FC Dallas" "Portland Timbers" ""; row "t1" "golf" "Dallas" "Portland" (eid "7001") ]
          pair

      Verify.check "a row whose day could not be read matches nothing, not even another row whose day could not be read"
          (fun (rows: Game list) -> List.length (drawn [] rows) = 2)
          [ { stub with Day = None }; { twin with Day = None } ]
          pair

      Verify.check "the rows that are drawn keep the order they came in"
          (fun (rows: Game list) -> drawn [] rows = [ "a"; "t1"; "b" ])
          [ row "a" "NBA" "Knicks" "Bucks" ""; stub; twin; row "b" "NHL" "Bruins" "Flames" "" ]
          [ row "b" "NHL" "Bruins" "Flames" ""; row "a" "NBA" "Knicks" "Bucks" ""; stub; twin ]

      Verify.check "a stub that has odds its twin lacks stays, so the card that is left does not read \"no odds\""
          (fun (rows: Game list) -> drawn [] rows = [ "s1"; "t1" ])
          [ row "s1" "MLS" "FC Dallas" "Portland Timbers" oddsBody; twin ]
          pair

      Verify.check "a stub whose twin has odds too is not drawn"
          (fun (rows: Game list) -> drawn [] rows = [ "t1" ])
          [ row "s1" "MLS" "FC Dallas" "Portland Timbers" oddsBody; row "t1" "MLS" "Dallas" "Portland" (eid "7001" + oddsBody) ]
          [ row "s1" "MLS" "FC Dallas" "Portland Timbers" oddsBody; twin ]

      Verify.check "a brief that joins the twin does not keep the stub: the brief is on the card that is drawn"
          (fun (briefs: Brief list, rows: Game list) -> drawn briefs rows = [ "t1" ])
          ([ brief "t1" "A report." ], pair)
          ([ brief "s1" "A report." ], pair)

      Verify.check "a brief keyed by the twin's ESPN id joins the twin, which is the key briefs really use"
          (fun (briefs: Brief list, rows: Game list) -> drawn briefs rows = [ "t1" ])
          ([ brief "7001" "A report." ], pair)
          ([ brief "s1" "A report." ], pair)

      Verify.check "an abbreviation is the same club, from either side: LAFC is Los Angeles Football Club"
          (fun (a: string, b: string) -> sameTeam a b && sameTeam b a)
          ("LAFC", "Los Angeles Football Club")
          ("LAFC", "Los Angeles Galaxy")

      Verify.check "initials must be those of every word of the long name"
          (fun (a: string, b: string) -> not (sameTeam a b))
          ("LAF", "Los Angeles Football Club")
          ("LAFC", "Los Angeles Football Club")

      Verify.check "initials of two letters are too few to identify a club"
          (fun (a: string, b: string) -> not (sameTeam a b))
          ("LA", "Los Angeles")
          ("NYCFC", "New York City Football Club")

      Verify.check "an accent does not separate a club from itself"
          (fun (a: string, b: string) -> sameTeam a b)
          ("Alavés", "Alaves")
          ("Alavés", "Almería")

      Verify.check "a short name is the same club as its long name, from either side"
          (fun (a: string, b: string) -> sameTeam a b && sameTeam b a)
          ("Miami", "Inter Miami CF")
          ("Miami", "Inter Milan")

      Verify.check "a name made only of short words matches nothing, even beside a name that contains it"
          (fun (a: string, b: string) -> not (sameTeam a b))
          ("FC", "FC Dallas")
          ("Dallas", "FC Dallas") ]

// ---------------------------------------------------------------------------
// Live scores, the other sports. docs/CC-CMD-2026-11-11-live-scores-other-sports.md (owner, 2026-11-22: "NBA and NHL are needed ... other sports are needed as well").
//
// The first three bodies are REAL games of the live captures of 2026-11-11 (`outbox/live-capture-nba-2026-11-11-0200Z.json`, `outbox/live-capture-nhl-2026-11-11-0201Z.json`), one game of each
// as served; the CFB final is a game of 2026-12-12 as served by the relay on 2026-12-14, after it said `final` for every finished game (`outbox/live-capture-cfb-2026-12-12-1820Z.json`, run 49358975415; the body it replaces, a game of 2026-11-21 read on 2026-11-22, said `post`, `outbox/relay-cfb-post-body-2026-11-22.md`, a word the relay no longer serves). Neither NBA nor NHL has a final in a committed capture. An NFL game in play and an NHL game in play are real bodies of 2026-11-22 18:34Z
// (`outbox/live-capture-nfl-2026-11-22-1834Z.json`, `outbox/live-capture-nhl-2026-11-22-1834Z.json`). MLB, WNBA and AFL have no live body at all
// yet: those cases are built from the relay's adapters (`adaptESPNMLB`, `adaptESPNBasketball`) and are marked where they are.
// ---------------------------------------------------------------------------

let private otherSports () =
    let nbaLive =
        """{"games":[{"id":"espn:401909966","espnEventId":"401909966","sport":"nba","league":"NBA","state":"live","start":"2026-11-12T00:00Z","home":{"name":"Indiana Pacers","abbr":"IND","score":91},"away":{"name":"Washington Wizards","abbr":"WSH","score":77},"periodNum":4,"periodLabel":"Q4","clock":"8:57","venue":"Gainbridge Fieldhouse","situation":{"quarter":4,"clock":"8:57","possession":null},"linescores":{"home":[26,29,22,14],"away":[25,25,27,0]},"round":null,"streams":[{"label":"MNMT","market":"Away","type":"TV"},{"label":"DAZN IND","market":"Home","type":"Streaming"}]}]}"""
    let nhlLive =
        """{"games":[{"id":"nhl:2026020293","nhleGameId":2026020293,"sport":"nhl","league":"NHL","state":"live","start":"2026-11-12T00:00:00Z","home":{"name":"Buffalo Sabres","abbr":"BUF","score":2},"away":{"name":"Tampa Bay Lightning","abbr":"TBL","score":4},"periodNum":2,"periodLabel":"P2","clock":"02:42","venue":"KeyBank Center","winProbState":"modelled","winProbLabel":"FIELD model probability","winProb":{"homeWin":0.117,"draw":0,"awayWin":0.883,"source":"field-hockey-wp","label":"FIELD model probability","state":"modelled"},"openingWP":{"homeWin":0.5371,"draw":0,"awayWin":0.463,"source":"field-hockey-wp","label":"FIELD pre-game prior","state":"prior","elapsed":0,"storedAt":1794441944625},"wpDelta":{"homeWin":0,"awayWin":0,"draw":0},"recentWPHistory":[{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0}]}]}"""
    let nhlTwo =
        """{"games":[{"id":"nhl:2026020293","nhleGameId":2026020293,"sport":"nhl","league":"NHL","state":"live","start":"2026-11-12T00:00:00Z","home":{"name":"Buffalo Sabres","abbr":"BUF","score":2},"away":{"name":"Tampa Bay Lightning","abbr":"TBL","score":4},"periodNum":2,"periodLabel":"P2","clock":"02:42","venue":"KeyBank Center","winProbState":"modelled","winProbLabel":"FIELD model probability","winProb":{"homeWin":0.117,"draw":0,"awayWin":0.883,"source":"field-hockey-wp","label":"FIELD model probability","state":"modelled"},"openingWP":{"homeWin":0.5371,"draw":0,"awayWin":0.463,"source":"field-hockey-wp","label":"FIELD pre-game prior","state":"prior","elapsed":0,"storedAt":1794441944625},"wpDelta":{"homeWin":0,"awayWin":0,"draw":0},"recentWPHistory":[{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0},{"elapsed":0,"homeWin":0.117,"draw":0}]},{"id":"nhl:2026020294","nhleGameId":2026020294,"sport":"nhl","league":"NHL","state":"live","start":"2026-11-12T00:30:00Z","home":{"name":"Calgary Flames","abbr":"CGY","score":0},"away":{"name":"New York Rangers","abbr":"NYR","score":1},"periodNum":2,"periodLabel":"P2","clock":"10:11","venue":"Scotiabank Saddledome","winProbState":"modelled","winProbLabel":"FIELD model probability","winProbCaveats":["goalieInNetId absent; goalie quality is not a model input, so nothing was substituted for it"],"winProb":{"homeWin":0.288,"draw":0,"awayWin":0.712,"source":"field-hockey-wp","label":"FIELD model probability","state":"modelled"},"openingWP":{"homeWin":0.5371,"draw":0,"awayWin":0.463,"source":"field-hockey-wp","label":"FIELD pre-game prior","state":"prior","elapsed":0,"storedAt":1794444542483},"wpDelta":{"homeWin":0,"awayWin":0,"draw":0},"recentWPHistory":[{"elapsed":0,"homeWin":0.292,"draw":0},{"elapsed":0,"homeWin":0.292,"draw":0},{"elapsed":0,"homeWin":0.288,"draw":0},{"elapsed":0,"homeWin":0.288,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.287,"draw":0},{"elapsed":0,"homeWin":0.289,"draw":0},{"elapsed":0,"homeWin":0.289,"draw":0},{"elapsed":0,"homeWin":0.289,"draw":0},{"elapsed":0,"homeWin":0.289,"draw":0},{"elapsed":0,"homeWin":0.288,"draw":0},{"elapsed":0,"homeWin":0.288,"draw":0}]}]}"""
    let cfbFinal =
        """{"games":[{"id":"espn:401874421","espnEventId":"401874421","sport":"cfb","league":"NCAAF","state":"final","start":"2026-12-12T17:00Z","home":{"name":"South Carolina State Bulldogs","abbr":"SCST","score":34,"curatedRank":99,"teamId":"2569","cfbd":null},"away":{"name":"Prairie View A&M Panthers","abbr":"PV","score":51,"curatedRank":99,"teamId":"2504","cfbd":null},"periodNum":4,"periodLabel":"F","clock":"0:00","venue":"Mercedes-Benz Stadium","round":1,"broadcasts":["ABC"],"streams":[{"label":"ABC","market":"National","type":"TV"},{"label":"ERADM","market":"National","type":"Radio"}],"situation":null}]}"""
    // Real bodies of games in play on 2026-11-22 18:34Z, one game of each as served (`outbox/live-capture-nfl-2026-11-22-1834Z.json`, `outbox/live-capture-nhl-2026-11-22-1834Z.json`): NFL Bills 6, Dolphins 0, Q1 3:45; NHL Rangers 1, Hurricanes 1, P1 02:57, no espnEventId.
    let nflLive =
        """{"games":[{"id":"espn:401873070","espnEventId":"401873070","sport":"nfl","league":"NFL","state":"live","start":"2026-11-22T18:00Z","home":{"name":"Buffalo Bills","abbr":"BUF","score":6,"curatedRank":99},"away":{"name":"Miami Dolphins","abbr":"MIA","score":0,"curatedRank":99},"periodNum":1,"periodLabel":"Q1","clock":"3:45","venue":"Highmark Stadium","round":11,"broadcasts":["CBS"],"streams":[{"label":"CBS","market":"National","type":"TV"}],"situation":{"down":3,"distance":1,"yardLine":30,"possession":"2","isRedZone":false}}]}"""
    let nhlRangers =
        """{"games":[{"id":"nhl:2026020373","nhleGameId":2026020373,"sport":"nhl","league":"NHL","state":"live","start":"2026-11-22T17:30:00Z","home":{"name":"New York Rangers","abbr":"NYR","score":1},"away":{"name":"Carolina Hurricanes","abbr":"CAR","score":1},"periodNum":1,"periodLabel":"P1","clock":"02:57","venue":"Madison Square Garden","winProbState":"modelled","winProbLabel":"FIELD model probability","winProb":{"homeWin":0.515,"draw":0,"awayWin":0.485,"source":"field-hockey-wp","label":"FIELD model probability","state":"modelled"},"openingWP":{"homeWin":0.5371,"draw":0,"awayWin":0.463,"source":"field-hockey-wp","label":"FIELD pre-game prior","state":"prior","elapsed":0,"storedAt":1795369001281},"wpDelta":{"homeWin":0,"awayWin":0,"draw":0},"recentWPHistory":[{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0},{"elapsed":0,"homeWin":0.515,"draw":0}]}]}"""
    // A real NFL game at halftime, served after the relay fix (field-relay-nba 8bdac8e), 2026-11-22 22:30:39Z, `outbox/live-capture-nfl-2026-11-22-2230Z.json`: Jets 17 at Chargers 10, `state` live, Q2, clock 0:00, `situation.isHalftime` true.
    let nflHalftime =
        """{"games":[{"id":"espn:401873074","espnEventId":"401873074","sport":"nfl","league":"NFL","state":"live","start":"2026-11-22T21:05Z","home":{"name":"Los Angeles Chargers","abbr":"LAC","score":10,"curatedRank":99},"away":{"name":"New York Jets","abbr":"NYJ","score":17,"curatedRank":99},"periodNum":2,"periodLabel":"Q2","clock":"0:00","venue":"SoFi Stadium","round":11,"broadcasts":["Fox"],"streams":[{"label":"Fox","market":"National","type":"TV"}],"situation":{"down":1,"distance":10,"yardLine":35,"possession":null,"isRedZone":false,"isHalftime":true}}]}"""
    // A real NBA game at halftime, served after the relay flag (field-relay-nba 72faa99), 2026-11-23 01:07:38Z, `outbox/live-capture-nba-2026-11-22-0107Z.json`: Nuggets 72 at Bulls 70, `state` live, Q2, clock 0.0, `situation.isHalftime` true. The capture of 01:02:14Z has the same game at Q2 56.1 with the flag false.
    let nbaHalftime =
        """{"games":[{"id":"espn:401910032","espnEventId":"401910032","sport":"nba","league":"NBA","state":"live","start":"2026-11-23T00:00Z","home":{"name":"Chicago Bulls","abbr":"CHI","score":70},"away":{"name":"Denver Nuggets","abbr":"DEN","score":72},"periodNum":2,"periodLabel":"Q2","clock":"0.0","venue":"United Center","situation":{"quarter":2,"clock":"0.0","possession":null,"isHalftime":true},"linescores":{"home":[31,39],"away":[33,39]},"round":null,"streams":[]}]}"""
    // AFLW, as the relay serves it from aflapi.afl.com.au (field-relay-nba `/v2/games?sport=aflw`, deployed 2026-11-23, read through `probe_relay_route` the same day). No `espnEventId`: the game is not on ESPN, so the feed game is joined to a card by the two club names.
    // The Grand Final of 2026-11-27, before kickoff (`pre`, scores null), and the 2026-11-21 preliminary final (`final`, Melbourne 75, Carlton 45).
    let aflwGrandFinal =
        """{"sport":"aflw","date":"2026-11-27","games":[{"id":"aflw:9081","aflapiMatchId":9081,"sport":"aflw","league":"AFLW","state":"pre","start":"2026-11-27T08:45:00.000Z","home":{"name":"North Melbourne","abbr":"NMFC","score":null},"away":{"name":"Melbourne","abbr":"MELB","score":null},"periodNum":0,"periodLabel":"NS","clock":"","venue":"IKON Park"}],"count":1,"source":"aflapi","ts":1795403170667}"""
    let aflwPreliminaryFinal =
        """{"sport":"aflw","date":"2026-11-21","games":[{"id":"aflw:9079","aflapiMatchId":9079,"sport":"aflw","league":"AFLW","state":"final","start":"2026-11-21T05:05:00.000Z","home":{"name":"Melbourne","abbr":"MELB","score":75},"away":{"name":"Carlton","abbr":"CARL","score":45},"periodNum":0,"periodLabel":"F","clock":"","venue":"IKON Park"}],"count":1,"source":"aflapi","ts":1795403171238}"""
    let card (sport: string) (home: string) (away: string) (espn: string option) : Game =
        let json =
            sprintf """{"id":"c1","sport":"%s","date":"2026-11-11","home":"%s","away":"%s"%s}"""
                sport home away (match espn with Some id -> sprintf ",\"espn_event_id\":\"%s\"" id | None -> "")
        match Thoth.Json.Decode.fromString gameDecoder json with
        | Ok g -> g
        | Error why -> failwithf "a test card did not decode: %s" why
    let readFeed (body: string) (g: Game) =
        match LiveFeed.decodeFeed body with
        | Ok feed -> LiveFeed.readingFor feed g
        | Error why -> LiveScore.LiveUnavailable("decode: " + why)
    // A game as the relay's NFL, MLB and AFL adapters serve it, for the cases no live body exists for yet: the sport key, the state word, the period label and the clock.
    let built (state: string) (periodLabel: string) (clock: string) (home: int) (away: int) =
        sprintf """{"games":[{"id":"espn:900","espnEventId":"900","state":"%s","periodLabel":"%s","clock":"%s","home":{"name":"H","score":%d},"away":{"name":"A","score":%d}}]}""" state periodLabel clock home away

    [ Verify.check "every sport the relay serves a contest feed for has its key, and the relay's: NBA nba, WNBA wnba, NHL nhl, MLB mlb, NFL nfl, CFB cfb, AFL afl"
          (fun pairs -> pairs |> List.forall (fun (sport, key) -> LiveScore.liveSportKey sport = Some key))
          [ (Sport.NBA, "nba"); (Sport.WNBA, "wnba"); (Sport.NHL, "nhl"); (Sport.MLB, "mlb"); (Sport.NFL, "nfl"); (Sport.CFB, "cfb"); (Sport.AFL, "afl") ]
          [ (Sport.NBA, "nba"); (Sport.NHL, "nba") ]

      Verify.check "a sport with no relay feed (CFL, IPL, UFL, golf) has no key"
          (fun sports -> sports |> List.forall (fun s -> (LiveScore.liveSportKey s).IsNone))
          [ Sport.CFL; Sport.IPL; Sport.UFL; Sport.Golf ]
          [ Sport.CFL; Sport.NBA ]

      Verify.check "the windows: soccer 3 h, NBA, WNBA, NHL and AFL 3.5 h, NFL 4 h, MLB and CFB 4.5 h"
          (fun (pairs: (Sport * float) list) -> pairs |> List.forall (fun (sport, hours) -> LiveScore.liveWindowFor sport = TimeSpan.FromHours(hours: float)))
          [ (Sport.EPL, 3.0); (Sport.NBA, 3.5); (Sport.WNBA, 3.5); (Sport.NHL, 3.5); (Sport.AFL, 3.5); (Sport.NFL, 4.0); (Sport.MLB, 4.5); (Sport.CFB, 4.5) ]
          [ (Sport.EPL, 3.5); (Sport.NFL, 4.0) ]

      Verify.check "an NBA card is in its window until 3.5 h after the start, not 3 h"
          (fun now -> LiveScore.inLiveWindowAt (at now) (card "NBA" "Pacers" "Wizards" (Some "401909966") |> fun g -> { g with StartTime = Some(at "2026-11-12T00:00:00Z") }))
          "2026-11-12T03:30:00Z"
          "2026-11-12T03:30:01Z"

      // The window is read at three sites (`inLiveWindowAt`, `liveWorkAheadAt`, `windowEndedAt`); each is pinned on its own (review 2026-11-22: put back on the soccer constant, the other two stayed green).
      Verify.check "an NBA card has work ahead until 3.5 h after the start (the timer is kept alive for it), not 3 h"
          (fun now -> LiveScore.liveWorkAheadAt (at now) [ (card "NBA" "Pacers" "Wizards" (Some "401909966") |> fun g -> { g with StartTime = Some(at "2026-11-12T00:00:00Z") }) ])
          "2026-11-12T03:30:00Z"
          "2026-11-12T03:30:01Z"

      Verify.check "an NBA card's window has not ended at 3.5 h after the start and has ended a second later (it is then told its window ended), not at 3 h"
          (fun now -> not (LiveScore.windowEndedAt (at now) (card "NBA" "Pacers" "Wizards" (Some "401909966") |> fun g -> { g with StartTime = Some(at "2026-11-12T00:00:00Z") })))
          "2026-11-12T03:30:00Z"
          "2026-11-12T03:30:01Z"

      Verify.check "a real NBA game in play reads its score with the quarter and the clock: Q4 8:57, 91 to 77"
          (fun g -> readFeed nbaLive g = LiveScore.LiveNow(91, 77, Some "Q4 8:57"))
          (card "NBA" "Pacers" "Wizards" (Some "401909966"))
          (card "NBA" "Pacers" "Wizards" (Some "401909999"))

      Verify.check "a real NHL game in play is joined by its two club names, the feed having no ESPN id, and reads P2 02:42, 2 to 4"
          (fun g -> readFeed nhlLive g = LiveScore.LiveNow(2, 4, Some "P2 02:42"))
          (card "NHL" "Sabres" "Lightning" (Some "401892690"))
          (card "NHL" "Lightning" "Sabres" (Some "401892690"))

      Verify.check "the NHL join is home to home and away to away: the same two clubs the other way round are no game"
          (fun g -> match readFeed nhlLive g with LiveScore.LiveUnavailable _ -> true | _ -> false)
          (card "NHL" "Lightning" "Sabres" (Some "401892690"))
          (card "NHL" "Sabres" "Lightning" (Some "401892690"))

      Verify.check "an NHL card whose clubs are not in the feed reads that the feed has no game for it"
          (fun g -> readFeed nhlLive g = LiveScore.LiveUnavailable "the feed has no game for this card")
          (card "NHL" "Bruins" "Capitals" (Some "401892758"))
          (card "NHL" "Sabres" "Lightning" (Some "401892690"))

      Verify.check "the two live NHL games of the capture are each joined to their own card, not to one another's"
          (fun (g, expected) -> readFeed nhlTwo g = expected)
          (card "NHL" "Flames" "Rangers" (Some "1"), LiveScore.LiveNow(0, 1, Some "P2 10:11"))
          (card "NHL" "Flames" "Rangers" (Some "1"), LiveScore.LiveNow(2, 4, Some "P2 02:42"))

      Verify.check "two feed games with no id that both match one card are an error that says so, not a guess"
          (fun g ->
              let both = """{"games":[{"state":"live","home":{"name":"Buffalo Sabres","score":1},"away":{"name":"Tampa Bay Lightning","score":0}},{"state":"live","home":{"name":"Buffalo Sabres","score":2},"away":{"name":"Tampa Bay Lightning","score":2}}]}"""
              readFeed both g = LiveScore.LiveUnavailable "the feed has more than one game for these two clubs")
          (card "NHL" "Sabres" "Lightning" (Some "1"))
          (card "NHL" "Sabres" "Bruins" (Some "1"))

      Verify.check "a feed game with neither an ESPN id nor both club names is refused when the body is read"
          (fun body -> (LiveFeed.decodeFeed body |> Result.isError))
          """{"games":[{"state":"live","home":{"score":1},"away":{"score":0}}]}"""
          """{"games":[{"state":"live","home":{"name":"A","score":1},"away":{"name":"B","score":0}}]}"""

      Verify.check "the NHL join needs BOTH clubs: the home club alone matching is no game"
          (fun g -> readFeed nhlLive g = LiveScore.LiveUnavailable "the feed has no game for this card")
          (card "NHL" "Sabres" "Bruins" (Some "401892690"))
          (card "NHL" "Sabres" "Lightning" (Some "401892690"))

      Verify.check "...and the away club alone matching is no game either"
          (fun g -> readFeed nhlLive g = LiveScore.LiveUnavailable "the feed has no game for this card")
          (card "NHL" "Bruins" "Lightning" (Some "401892690"))
          (card "NHL" "Sabres" "Lightning" (Some "401892690"))

      Verify.check "an NHL card with no ESPN id at all is still joined by its two club names; with names that match nothing it says it has no id to join on"
          (fun (g, expected) -> readFeed nhlLive g = expected)
          (card "NHL" "Sabres" "Lightning" None, LiveScore.LiveNow(2, 4, Some "P2 02:42"))
          (card "NHL" "Bruins" "Capitals" None, LiveScore.LiveNow(2, 4, Some "P2 02:42"))

      Verify.check "a period with no clock is the period alone: Q3 (the feed between periods)"
          (fun body -> readFeed body (card "NBA" "H" "A" (Some "900")) = LiveScore.LiveNow(1, 0, Some "Q3"))
          (built "live" "Q3" "" 1 0)
          (built "live" "Q3" "6:17" 1 0)

      Verify.check "a clock with no period label is the clock alone: 6:17"
          (fun body -> readFeed body (card "NBA" "H" "A" (Some "900")) = LiveScore.LiveNow(1, 0, Some "6:17"))
          (built "live" "" "6:17" 1 0)
          (built "live" "Q3" "6:17" 1 0)

      Verify.check "a game with an ESPN id is joined by it even when a club name differs (the name is for games with no id only)"
          (fun g -> readFeed nbaLive g = LiveScore.LiveNow(91, 77, Some "Q4 8:57"))
          (card "NBA" "Indiana" "Washington" (Some "401909966"))
          (card "NBA" "Pacers" "Wizards" (Some "1"))

      Verify.check "a real CFB game that is over says `final`, the relay's one word for a finished game since 2026-12-14, which is read as the end of the game, with its score: South Carolina State 34, Prairie View A&M 51, Game over"
          (fun g -> readFeed cfbFinal g = LiveScore.GameOver(34, 51))
          (card "CFB" "SC State" "Prairie View" (Some "401874421"))
          (card "CFB" "SC State" "Prairie View" (Some "1"))

      Verify.check "`final` ends a game, and soccer keeps its own words: Full time for a soccer card, Game over for any other"
          (fun (body, g, expected) -> readFeed body g = expected)
          (built "final" "F" "0:00" 3 1, card "NBA" "H" "A" (Some "900"), LiveScore.GameOver(3, 1))
          (built "final" "F" "0:00" 3 1, card "EPL" "H" "A" (Some "900"), LiveScore.GameOver(3, 1))

      Verify.check "`post`, the word the relay said for a finished game until 2026-12-14, is a state the page does not read: a relay that says it again is named, not guessed as a finished game"
          (fun body ->
              match readFeed body (card "CFB" "H" "A" (Some "900")) with
              | LiveScore.LiveUnavailable why -> why = "the feed says post, a state this page does not read"
              | _ -> false)
          (built "post" "F" "0:00" 34 6)
          (built "final" "F" "0:00" 34 6)

      Verify.check "a soccer card keeps Full time"
          (fun (body, g, expected) -> readFeed body g = expected)
          (built "final" "" "90'" 3 1, card "EPL" "H" "A" (Some "900"), LiveScore.FullTime(3, 1))
          (built "final" "" "90'" 3 1, card "NFL" "H" "A" (Some "900"), LiveScore.FullTime(3, 1))

      Verify.check "a real NFL game in play (2026-11-22) reads its quarter and clock: Q1 3:45, Bills 6 to Dolphins 0, joined by its ESPN id"
          (fun g -> readFeed nflLive g = LiveScore.LiveNow(6, 0, Some "Q1 3:45"))
          (card "NFL" "Bills" "Dolphins" (Some "401873070"))
          (card "NFL" "Bills" "Dolphins" (Some "1"))

      Verify.check "a real NHL game in play (2026-11-22), no espnEventId in its body, is joined by its two club names: Rangers 1, Hurricanes 1, P1 02:57"
          (fun g -> readFeed nhlRangers g = LiveScore.LiveNow(1, 1, Some "P1 02:57"))
          (card "NHL" "Rangers" "Hurricanes" None)
          (card "NHL" "Hurricanes" "Rangers" None)

      Verify.check "a real NFL game at halftime (2026-11-22, after the relay fix) is a break, not a clock: HalfTime, Jets 17 at Chargers 10, joined by its ESPN id"
          (fun g -> readFeed nflHalftime g = LiveScore.HalfTime(10, 17))
          (card "NFL" "Chargers" "Jets" (Some "401873074"))
          (card "NFL" "Chargers" "Jets" (Some "1"))

      Verify.check "a real NBA game at halftime (2026-11-23, after the relay flag) is a break, not a clock: HalfTime, Nuggets 72 at Bulls 70, joined by its ESPN id"
          (fun g -> readFeed nbaHalftime g = LiveScore.HalfTime(70, 72))
          (card "NBA" "Bulls" "Nuggets" (Some "401910032"))
          (card "NBA" "Bulls" "Nuggets" (Some "1"))

      Verify.check "AFLW has its own live key and its own window, apart from AFL's: aflw and 3 hours, afl and 3.5 hours"
          (fun (triples: (Sport * string * float) list) -> triples |> List.forall (fun (sport, key, hours) -> LiveScore.liveSportKey sport = Some key && LiveScore.liveWindowFor sport = TimeSpan.FromHours(hours: float)))
          [ (Sport.AFLW, "aflw", 3.0); (Sport.AFL, "afl", 3.5) ]
          [ (Sport.AFLW, "afl", 3.5) ]

      Verify.check "AFLW is a modelled sport that names the home side first, as the AFL does: label AFLW, HomeVersusAway, not soccer"
          (fun sport -> (sportMeta sport).Label = "AFLW" && (sportMeta sport).Matchup = HomeVersusAway && not (sportMeta sport).IsSoccer && (sportMeta sport).Modelled)
          Sport.AFLW
          Sport.MLB

      // The attribution line (relay docs/CC-CMD-2026-11-22-aflw-live-source.md Task 6c, owner-approved 2026-11-27). The wording is the owner's to change: it is pinned here byte for byte so a change is deliberate.
      Verify.check "an AFLW card's source line names the source: `Data: AFL`"
          (fun sport -> sourceLineFor sport = Some "Data: AFL")
          Sport.AFLW
          Sport.AFL

      Verify.check "no sport but AFLW has a source line, the unrecognised ones included, so every other card keeps its structure"
          (fun (sports: Sport list) -> sports |> List.forall (fun sport -> sourceLineFor sport = None))
          (Sport.Unrecognised "x" :: (allSports |> List.filter (fun sport -> sport <> Sport.AFLW)))
          allSports

      Verify.check "the source line names a source and claims nothing more: no licence, endorsement, partnership or official standing (Rule 45.1)"
          (fun (line: string) ->
              [ "licen"; "official"; "partner"; "endorse"; "approved"; "authori"; "sponsor"; "association"; "courtesy"; "powered by"; "permission" ]
              |> List.forall (fun word -> not (line.ToLowerInvariant().Contains word)))
          aflwSourceLine
          "Official data of the AFL, used with permission"

      Verify.check "a real AFLW game before kickoff (the 2026-11-27 Grand Final, `pre`, no espnEventId) is no reading, joined by its two club names"
          (fun g -> readFeed aflwGrandFinal g = LiveScore.NoReading)
          (card "AFLW" "North Melbourne" "Melbourne" (Some "aflapi:9081"))
          (card "AFLW" "Carlton" "Melbourne" (Some "aflapi:9081"))

      Verify.check "a real finished AFLW game (the 2026-11-21 preliminary final: Melbourne 75, Carlton 45) is game over, joined by its two club names with no ESPN id on either side"
          (fun g -> readFeed aflwPreliminaryFinal g = LiveScore.GameOver(75, 45))
          (card "AFLW" "Melbourne" "Carlton" (Some "aflapi:9079"))
          (card "AFLW" "Melbourne" "Sydney" (Some "aflapi:9079"))

      // Built from the relay's adapter, no live body yet (2026-11-22): `adaptESPNFootball` gives `periodLabel` `Q<n>` and `clock` the displayClock.
      Verify.check "an NFL game in play reads its quarter and clock: Q3 4:12 (built from the adapter; the real NFL body is the row above)"
          (fun g -> readFeed (built "live" "Q3" "4:12" 14 10) g = LiveScore.LiveNow(14, 10, Some "Q3 4:12"))
          (card "NFL" "H" "A" (Some "900"))
          (card "NFL" "H" "A" (Some "1"))

      // Built from `adaptESPNMLB`: `periodLabel` is `T<inning>` or `B<inning>` (top or bottom), and baseball has no clock.
      Verify.check "an MLB game in play reads its inning alone: Top 5 and Bot 7, never a clock (built from the adapter, no live MLB body captured yet)"
          (fun g -> readFeed (built "live" "T5" "0:00" 2 1) g = LiveScore.LiveNow(2, 1, Some "Top 5") && readFeed (built "live" "B7" "0:00" 2 1) g = LiveScore.LiveNow(2, 1, Some "Bot 7"))
          (card "MLB" "H" "A" (Some "900"))
          (card "NFL" "H" "A" (Some "900"))

      Verify.check "a game in play with no period label and no clock has no note rather than an invented one"
          (fun g -> readFeed (built "live" "" "" 1 0) g = LiveScore.LiveNow(1, 0, None))
          (card "NBA" "H" "A" (Some "900"))
          (card "NBA" "H" "A" (Some "1"))

      Verify.check "a game that is over reads Game over beside its score, and the archive's Final still shows no note"
          (fun archive -> LiveScore.liveNoteFor archive (LiveScore.GameOver(3, 1)) = "Game over")
          Scheduled
          (Final(3, 1, false))

      Verify.check "a game the feed says is over is settled and is not asked about again; a game in play is not"
          (fun reading -> LiveScore.isSettled reading)
          (LiveScore.GameOver(3, 1))
          (LiveScore.LiveNow(3, 1, None))

      Verify.check "Full time is settled too, and an unavailable feed is not (it is retried)"
          (fun reading -> LiveScore.isSettled reading)
          (LiveScore.FullTime(2, 1))
          (LiveScore.LiveUnavailable "the feed did not answer: HTTP 503") ]

// ---------------------------------------------------------------------------
// Live sources: the two BSD live feeds, read for "is it live" (docs/CC-CMD-2026-11-26-single-page-composition.md, Task 6b)
// ---------------------------------------------------------------------------
//
// The bodies are the fields the decoder reads, taken from the real captures of 2026-11-26 23:38Z (outbox/live-capture-bsd-tennis-live-20261126-2338Z.json,
// matches 61272 and 61315; outbox/live-capture-bsd-events-live-20261126-2338Z.json, event 7362, whole). The tennis route's odds and ~40 statistics
// fields are left out of the inline copy because the decoder does not read them. Every check below holds on the good input and FAILS on its counter.

let private liveSources () =
    let tennisTwo =
        """[{"id":61272,"tournament":{"id":904,"name":"San Salvador, El Salvador"},"player1":{"name":"Lucas Andrade Da Silva"},"player2":{"name":"Diego Duran"},"is_doubles":false,"match_date":"2026-11-26T20:30:00+00:00","status":"live","round_name":"Round of 16","player1_sets":1,"player2_sets":1,"current_set":3,"winner_id":null},{"id":61315,"tournament":{"id":215,"name":"Buenos Aires, Argentina"},"player1":{"name":"Maria Carle"},"player2":{"name":"Nadia Podoroska"},"is_doubles":false,"match_date":"2026-11-26T21:50:00+00:00","status":"live","round_name":"Round of 16","player1_sets":1,"player2_sets":0,"current_set":2,"winner_id":null}]"""
    let tennisThird =
        """{"id":61316,"tournament":{"id":904,"name":"San Salvador, El Salvador"},"player1":{"name":"Timo Legout"},"player2":{"name":"Karl Poling"},"is_doubles":false,"match_date":"2026-11-26T23:00:00+00:00","status":"live","round_name":"Round of 16","player1_sets":0,"player2_sets":0,"current_set":1,"winner_id":null}"""
    let tennisThree = tennisTwo.TrimEnd(']') + "," + tennisThird + "]"
    let tennisOnly215 =
        """[{"id":61315,"tournament":{"id":215,"name":"Buenos Aires, Argentina"},"player1":{"name":"Maria Carle"},"player2":{"name":"Nadia Podoroska"},"is_doubles":false,"match_date":"2026-11-26T21:50:00+00:00","status":"live","round_name":"Round of 16","player1_sets":1,"player2_sets":0,"current_set":2,"winner_id":null}]"""
    let tennisSuspended = tennisTwo.Replace("\"status\":\"live\",\"round_name\":\"Round of 16\",\"player1_sets\":1,\"player2_sets\":1", "\"status\":\"suspended\",\"round_name\":\"Round of 16\",\"player1_sets\":1,\"player2_sets\":1")
    let soccerBody =
        """{"count":1,"events":[{"id":7362,"league_id":9,"league_name":"Brasileirão Serie A","home_team_id":158,"home_team":"São Paulo","away_team_id":372,"away_team":"Remo","event_date":"2026-11-26T23:00:00Z","status":"inprogress","period":"1st_half","current_minute":37,"home_score":0,"away_score":0,"penalty_shootout":null,"extra_time_score":null,"home_score_ht":0,"away_score_ht":0,"live_websocket":true,"websocket_plus":true,"last_updated":"2026-11-26T23:38:12Z"}]}"""
    let soccerFinished = soccerBody.Replace("\"status\":\"inprogress\"", "\"status\":\"finished\"")
    let core (i: LiveSources.LiveItem) = (i.Id, i.Label, i.TournamentId, i.Liveness)

    [ Verify.check "captured live tennis matches decode as Live, each with its tournament id (904, 215) and both names"
          (fun body ->
              let got = LiveSources.decodeTennis body |> Result.map (List.map core)
              let expected =
                  Ok [ (61272, "Lucas Andrade Da Silva v Diego Duran", Some 904, LiveSources.Live)
                       (61315, "Maria Carle v Nadia Podoroska", Some 215, LiveSources.Live) ]
              got = expected)
          tennisTwo
          tennisSuspended

      Verify.check "a tennis status word not seen before is a named unknown, never Live"
          (fun body ->
              let got = LiveSources.decodeTennis body |> Result.map (List.map (fun i -> i.Liveness))
              let expected = Ok [ LiveSources.UnknownWord "suspended"; LiveSources.Live ]
              got = expected)
          tennisSuspended
          tennisTwo

      Verify.check "a tennis body that is not an array is an error, never an empty answer"
          (fun body -> LiveSources.decodeTennis body |> Result.isError)
          """{"error":"tournament must be a numeric BSD tournament id"}"""
          tennisTwo

      Verify.check "the captured soccer event decodes Live with its label, its detail and the feed's own last_updated"
          (fun body ->
              let got =
                  LiveSources.decodeSoccer body
                  |> Result.map (List.map (fun i -> (i.Label, i.Detail, i.Liveness, i.LastUpdated)))
              let expected =
                  Ok [ ("São Paulo v Remo", "Brasileirão Serie A · 1st_half · 37'", LiveSources.Live, Some "2026-11-26T23:38:12Z") ]
              got = expected)
          soccerBody
          soccerFinished

      Verify.check "a soccer body with no events list is an error, never an empty answer"
          (fun body -> LiveSources.decodeSoccer body |> Result.isError)
          """{"count":0}"""
          soccerBody

      Verify.check "an answered empty feed is Answered [], and an unreadable one is Unavailable: never the same state"
          (fun body -> LiveSources.stateOf (LiveSources.decodeSoccer body) = LiveSources.Answered [])
          """{"count":0,"events":[]}"""
          "<html>502</html>"

      Verify.check "a draw is live when a live match carries ITS tournament id (joined by id, not by name)"
          (fun body -> LiveSources.drawLiveness 904 (LiveSources.stateOf (LiveSources.decodeTennis body)) = LiveSources.DrawLive 1)
          tennisTwo
          tennisOnly215

      Verify.check "an unreadable tennis feed makes the draw UNKNOWN, never not-live"
          (fun body ->
              match LiveSources.drawLiveness 904 (LiveSources.stateOf (LiveSources.decodeTennis body)) with
              | LiveSources.DrawUnknown _ -> true
              | _ -> false)
          "<html>502</html>"
          "[]"

      Verify.check "a match of the draw's own tournament with an unseen status word makes the draw UNKNOWN, not not-live"
          (fun body ->
              match LiveSources.drawLiveness 904 (LiveSources.stateOf (LiveSources.decodeTennis body)) with
              | LiveSources.DrawUnknown _ -> true
              | _ -> false)
          tennisSuspended
          tennisOnly215

      Verify.check "the Live now text names an unreadable feed as unknown with its reason, never as zero live"
          (fun body ->
              (LiveSources.feedText LiveSources.BsdTennis (LiveSources.stateOf (LiveSources.decodeTennis body))).StartsWith "BSD tennis: unknown (")
          "<html>502</html>"
          tennisTwo

      Verify.check "a live tennis match carries its tournament's name beside its id (for the page to say which draw, never to join by)"
          (fun body ->
              let got = LiveSources.decodeTennis body |> Result.map (List.map (fun i -> (i.TournamentId, i.TournamentName)))
              got = Ok [ (Some 904, Some "San Salvador, El Salvador"); (Some 215, Some "Buenos Aires, Argentina") ])
          tennisTwo
          (tennisTwo.Replace(""","name":"San Salvador, El Salvador"}""", "}"))

      Verify.check "the live tournaments are grouped by id with their live match count: 904 has two matches in play, 215 one"
          (fun body ->
              let got = LiveSources.liveTournaments (LiveSources.stateOf (LiveSources.decodeTennis body))
              got = [ (904, "San Salvador, El Salvador", 2); (215, "Buenos Aires, Argentina", 1) ])
          tennisThree
          tennisTwo

      Verify.check "a match with an unseen status word is not a live tournament"
          (fun body ->
              let got = LiveSources.liveTournaments (LiveSources.stateOf (LiveSources.decodeTennis body))
              got = [ (215, "Buenos Aires, Argentina", 1) ])
          tennisSuspended
          tennisTwo

      Verify.check "an unreadable tennis feed names no live tournament (and the Live now text says the feed is unknown)"
          (fun body -> LiveSources.liveTournaments (LiveSources.stateOf (LiveSources.decodeTennis body)) = [])
          "<html>502</html>"
          tennisTwo

      Verify.check "the draw panel's state word is live when a match of its tournament is in play"
          (fun body -> fst (LiveSources.drawLivenessLine (LiveSources.drawLiveness 904 (LiveSources.stateOf (LiveSources.decodeTennis body)))) = "live")
          tennisTwo
          tennisOnly215

      Verify.check "the draw panel's state word is not-live when none is, and its sentence says so"
          (fun body ->
              let word, text = LiveSources.drawLivenessLine (LiveSources.drawLiveness 904 (LiveSources.stateOf (LiveSources.decodeTennis body)))
              word = "not-live" && text.StartsWith "Not live now")
          tennisOnly215
          tennisTwo

      Verify.check "the draw panel's state word is unknown, with the feed's reason, when the feed could not be read"
          (fun body ->
              let word, text = LiveSources.drawLivenessLine (LiveSources.drawLiveness 904 (LiveSources.stateOf (LiveSources.decodeTennis body)))
              word = "unknown" && text.StartsWith "Live status unknown: ")
          "<html>502</html>"
          tennisTwo

      Verify.check "the Live now text counts live items per source"
          (fun body -> LiveSources.feedText LiveSources.BsdTennis (LiveSources.stateOf (LiveSources.decodeTennis body)) = "BSD tennis: 2 live")
          tennisTwo
          tennisOnly215 ]

let private colourOrder () =
    // ADDED 2026-11-28 from field-tonight: swapping the two colours in `tryColours` passed every row. The table is documented "PRIMARY FIRST" and
    // `Palette.choosePair` reads the list in order, so the order decides which colour a card leads with.
    [ Verify.check "a club's colours come PRIMARY FIRST, then the alternate"
          (fun (league: string, team: string, expected: string list) -> TeamColours.tryColours league team = expected)
          ("AFL", "Adelaide Crows", [ "#002a6f"; "#ffaf25" ])
          ("AFL", "Adelaide Crows", [ "#ffaf25"; "#002a6f" ])

      Verify.check "a club with no alternate has exactly one colour"
          (fun (league: string, team: string, expected: string list) -> TeamColours.tryColours league team = expected)
          ("AFL", "Carlton", [ "#0d0e5f" ])
          ("AFL", "Carlton", [ "#0d0e5f"; "" ])

      Verify.check "an unknown club has no colours, not a default"
          (fun (league: string, team: string) -> List.isEmpty (TeamColours.tryColours league team))
          ("AFL", "Not A Club")
          ("AFL", "Adelaide Crows") ]

let private seasonForecast () : Verify.Sealed list =
    let club name played pts gf ga = Forecast.makeRow name name played pts gf ga 0
    let sampleRows =
        [ club "Arsenal" 20 46 42 16
          club "Man City" 20 44 45 20
          club "Liverpool" 20 43 40 19
          club "Chelsea" 20 35 34 28
          club "Villa" 20 33 30 29
          club "Spurs" 20 30 32 30
          club "Palace" 20 14 16 38
          club "Saints" 20 10 12 42 ]
    let berths = { SeasonForecast.Ucl = 4; SeasonForecast.Uel = 1; SeasonForecast.Uecl = 1; SeasonForecast.Relegation = 3; SeasonForecast.Source = "test-spec" }
    let cfg = { SeasonForecast.TotalMatches = 38; SeasonForecast.Berths = berths; SeasonForecast.Simulations = 200; SeasonForecast.Seed = 42u }
    let rem =
        [ { SeasonForecast.Home = "Arsenal"; SeasonForecast.Away = "Man City" }
          { SeasonForecast.Home = "Liverpool"; SeasonForecast.Away = "Chelsea" }
          { SeasonForecast.Home = "Villa"; SeasonForecast.Away = "Spurs" }
          { SeasonForecast.Home = "Palace"; SeasonForecast.Away = "Saints" } ]

    [ Verify.check "SeasonForecast: deterministic seededRng produces identical projections on identical seed"
          (fun (seed: uint32) ->
              let c1 = { cfg with Seed = seed }
              SeasonForecast.simulate c1 sampleRows rem = SeasonForecast.simulate cfg sampleRows rem)
          42u
          43u

      Verify.check "SeasonForecast: every club's PositionProbs sums to 1.0 and every rank column sums to 1.0"
          (fun (sims: int) ->
              match SeasonForecast.simulate { cfg with Simulations = sims } sampleRows rem with
              | SeasonForecast.Projected(_, clubs) ->
                  let n = List.length clubs
                  let rowsOk = clubs |> List.forall (fun c -> abs (Array.sum c.PositionProbs - 1.0) < 1e-9)
                  let colsOk = [ 0 .. n - 1 ] |> List.forall (fun k -> abs ((clubs |> List.sumBy (fun c -> c.PositionProbs.[k])) - 1.0) < 1e-9)
                  rowsOk && colsOk
              | SeasonForecast.Refused _ -> false)
          200
          0

      Verify.check "SeasonForecast.allocate: an outside FA Cup winner displaces the league UEL spot while a top-4 winner lets it flow down"
          (fun (faWinner: string option) ->
              let ordered = sampleRows |> List.map (fun r -> r.Team)
              let alloc = SeasonForecast.allocate ordered berths faWinner None
              Map.tryFind "Villa" alloc = Some "UEL")
          None
          (Some "Saints")

      Verify.check "SeasonForecast: refuses unsettled points deductions and unknown fixture clubs"
          (fun (deduct: int) ->
              let rows = (Forecast.makeRow "Everton" "EVE" 20 20 20 25 deduct) :: (List.tail sampleRows)
              match SeasonForecast.simulate cfg rows [] with
              | SeasonForecast.Refused(SeasonForecast.PointsDeducted [ "Everton" ]) -> true
              | _ -> false)
          4
          0

      Verify.check "SeasonForecast: exact clinching distinguishes guaranteed title from open race"
          (fun (leaderPts: int) ->
              let rows = [ club "Leader" 37 leaderPts 70 20; club "Runner" 37 70 60 30 ]
              let fx = [ { SeasonForecast.Home = "Leader"; SeasonForecast.Away = "Runner" } ]
              match SeasonForecast.simulate { cfg with Berths = { berths with Ucl = 1; Uel = 0; Uecl = 0; Relegation = 1 } } rows fx with
              | SeasonForecast.Projected(_, clubs) ->
                  let l = clubs |> List.find (fun c -> c.Team = "Leader")
                  l.TitleClinch = SeasonForecast.Clinched
              | _ -> false)
          74
          71

      Verify.check "SeasonForecast: simulateUefaKnockouts determinism, seed 1-8 byes, and round sums"
          (fun (sims: int) ->
              let rows = [ for i in 1 .. 36 -> club (sprintf "U%02d" i) 8 (24 - i / 2) (20 - i / 3) (6 + i / 3) ]
              match SeasonForecast.simulateUefaKnockouts sims 42u rows, SeasonForecast.simulateUefaKnockouts sims 42u rows with
              | SeasonForecast.KnockoutProjected(_, a), SeasonForecast.KnockoutProjected(_, b) ->
                  let same = a = b
                  let byesOk = a |> List.take 8 |> List.forall (fun k -> k.R16Prob = 1.0)
                  let sumR16 = a |> List.sumBy (fun k -> k.R16Prob)
                  let sumQf = a |> List.sumBy (fun k -> k.QfProb)
                  let sumSf = a |> List.sumBy (fun k -> k.SfProb)
                  let sumFinal = a |> List.sumBy (fun k -> k.FinalProb)
                  let sumChamp = a |> List.sumBy (fun k -> k.ChampProb)
                  let near x y = abs (x - y) < 1e-9
                  same && byesOk && near sumR16 16.0 && near sumQf 8.0 && near sumSf 4.0 && near sumFinal 2.0 && near sumChamp 1.0
              | _ -> false)
          400
          0

      Verify.check "SeasonForecast: simulateUefaKnockouts refuses fewer than 24 clubs"
          (fun (n: int) ->
              let rows = [ for i in 1 .. n -> club (sprintf "U%02d" i) 8 15 12 8 ]
              match SeasonForecast.simulateUefaKnockouts 200 42u rows with
              | SeasonForecast.KnockoutRefused _ -> true
              | SeasonForecast.KnockoutProjected _ -> false)
          23
          24 ]

// ---------------------------------------------------------------------------
// Brief age (A5 of the finality CC-CMD). A live brief is labelled "as of" only when
// it is older than the next cron tick: the quarter-hour mark that opens its
// `updated_at`, plus 15 minutes, plus 4 minutes of slack (measured: the 32 live rows
// last written since 2026-12-17 21:17Z all landed 1 to 3 minutes after a mark).
// Every instant below is a literal; the rule takes `now` as an argument.
// ---------------------------------------------------------------------------

let private briefAge () : Verify.Sealed list =
    // Written 00:17:00 UTC, so its mark is 00:15 and the label opens after 00:34:00.
    let written = Some "2026-12-18 00:17:00"
    let labelled (now: string) (kind: string option) (stamp: string option) =
        (BriefAge.asOfText (at now) kind stamp).IsSome
    let afterwards = "2027-01-01T00:00:00Z"
    [ Verify.check "a live brief is labelled once now is later than the next tick plus its slack"
          (fun now -> labelled now (Some "game_live") written)
          "2026-12-18T00:34:01Z"
          "2026-12-18T00:33:59Z"

      // Strictly later: at the threshold itself the next tick's write may still be coming.
      Verify.check "at the threshold itself the brief is not yet late"
          (fun now -> not (labelled now (Some "game_live") written))
          "2026-12-18T00:34:00Z"
          "2026-12-18T00:34:01Z"

      // The window opens from the tick MARK, not from the write time. An age rule
      // (older than 19 minutes) would put this write's threshold at 00:33:59 and
      // pass the first of these two; a write 3:59 after a mark shares its mark's window.
      Verify.check "a write 3 minutes 59 seconds after a tick mark shares that mark's window"
          (fun stamp -> not (labelled "2026-12-18T00:33:59Z" (Some "game_live") (Some stamp)))
          "2026-12-18 00:18:59"
          "2026-12-18 00:14:59"

      Verify.check "a write exactly on a tick mark opens its own window, not the previous one"
          (fun stamp -> not (labelled "2026-12-18T00:33:59Z" (Some "game_live") (Some stamp)))
          "2026-12-18 00:15:00"
          "2026-12-18 00:14:59"

      Verify.check "the window crosses midnight and the new year"
          (fun now -> labelled now (Some "game_live") (Some "2026-12-31 23:50:00"))
          "2027-01-01T00:04:01Z"
          "2027-01-01T00:03:59Z"

      Verify.check "only a game_live brief is ever labelled"
          (fun kind -> not (labelled afterwards kind written))
          (Some "game_recap")
          (Some "game_live")

      Verify.check "a brief with no type is never labelled"
          (fun kind -> not (labelled afterwards kind written))
          None
          (Some "game_live")

      Verify.check "a live brief with no updated_at gets no label, because there is no time to say"
          (fun stamp -> not (labelled afterwards (Some "game_live") stamp))
          None
          written

      Verify.check "an impossible date is no time at all"
          (fun stamp -> not (labelled afterwards (Some "game_live") (Some stamp)))
          "2026-02-30 00:17:00"
          "2026-12-18 00:17:00"

      Verify.check "an ISO string is not the relay's shape and is refused"
          (fun stamp -> not (labelled afterwards (Some "game_live") (Some stamp)))
          "2026-12-18T00:17:00Z"
          "2026-12-18 00:17:00"

      Verify.check "the relay's stamp is read as UTC"
          (fun stamp ->
              BriefAge.parseStamp stamp
              |> Option.map (fun d -> d.ToUnixTimeMilliseconds()) = Some 1797553020000L)
          "2026-12-18 00:17:00"
          "2026-12-18 05:17:00"

      // 01:17 UTC in December is 20:17 ET. A fixed UTC-4 reads it as 9:17 PM.
      Verify.check "the label reads in ET: winter is UTC-5"
          (fun stamp -> BriefAge.asOfText (at afterwards) (Some "game_live") (Some stamp) = Some "as of 8:17 PM ET")
          "2026-12-18 01:17:00"
          "2026-12-18 00:17:00"

      // 00:17 UTC in July is 20:17 ET. A fixed UTC-5 reads it as 7:17 PM.
      Verify.check "the label reads in ET: summer is UTC-4"
          (fun stamp -> BriefAge.asOfText (at afterwards) (Some "game_live") (Some stamp) = Some "as of 8:17 PM ET")
          "2026-07-18 00:17:00"
          "2026-12-18 00:17:00" ]

// --- the intelligence record (src/Intelligence.fs) ---------------------------

let private intelligence () : Verify.Sealed list =
    let at (hour: string) : Intelligence.SourceRef =
        { Provider = "bsd"
          From = "/bsd/events/1"
          Field = "shots"
          FetchedAt = "2026-12-26T" + hour + ":00:00Z" }

    let shots (hour: string) = Intelligence.Reported("shots", 7.0, at hour)
    let method: Intelligence.Method = { Name = "change"; Version = 1; Needs = 5 }

    let team (id: string) =
        Intelligence.subject Intelligence.Team "Ayr United" Intelligence.ByProviderId { Provider = "espn"; Id = id } []

    let evidence (claim: Intelligence.Claim) (first: string) (second: string) : Intelligence.Evidence =
        { Subjects = (Option.get (team "1"), [])
          Claim = claim
          Facts = (shots first, [ shots second ])
          Window = Intelligence.Named Journalism.Tonight
          Limits = [] }

    let inferred (a: Intelligence.Test) (b: Intelligence.Test) =
        Intelligence.Inferred(
            "they sat deeper after the red card",
            "fewer shots after minute 60",
            { Explanation = "protecting a lead"; Test = a },
            [ { Explanation = "tired legs"; Test = b } ]
        )

    let found (claim: Intelligence.Claim) =
        match Intelligence.conclude method 5 (evidence claim "12" "11") with
        | Intelligence.Found f -> f
        | _ -> failwith "five observations are enough for this method"

    let ruled = Intelligence.RuledOut(shots "12")
    let possible = Intelligence.StillPossible(shots "12")

    [ Verify.check "a subject with a blank provider id is refused"
          (fun id -> (team id).IsNone)
          ""
          "359"

      Verify.check "a method that has not seen enough concludes nothing"
          (fun sample ->
              Intelligence.conclude method sample (evidence (Intelligence.Measured "7 shots") "12" "11") =
                  Intelligence.Insufficient(sample, 5))
          4
          5

      Verify.check "enough observations make a finding, and it keeps the count"
          (fun sample ->
              match Intelligence.conclude method sample (evidence (Intelligence.Measured "7 shots") "12" "11") with
              | Intelligence.Found f -> Intelligence.sampleOf f = sample
              | _ -> false)
          5
          4

      Verify.check "an untested alternative keeps an inferred claim open"
          (fun test -> Intelligence.standingOf (found (inferred ruled test)) = Intelligence.Open 1)
          Intelligence.Untested
          ruled

      Verify.check "an alternative still possible keeps it open too"
          (fun test -> Intelligence.standingOf (found (inferred ruled test)) = Intelligence.Open 1)
          possible
          ruled

      Verify.check "testing an alternative changes that one and no other"
          (fun explanation ->
              let before = found (inferred Intelligence.Untested Intelligence.Untested)
              let after = Intelligence.testAlternative explanation ruled before
              Intelligence.standingOf after = Intelligence.Open 1)
          "tired legs"
          "no such explanation"

      Verify.check "a finding is as fresh as its oldest input"
          (fun second ->
              match Intelligence.conclude method 5 (evidence (Intelligence.Measured "7 shots") "12" second) with
              | Intelligence.Found f -> Intelligence.asOf f = "2026-12-26T10:00:00Z"
              | _ -> false)
          "10"
          "11"

      Verify.check "the facts that tested an alternative count toward that age"
          (fun hour ->
              let claim = inferred (Intelligence.RuledOut(shots hour)) Intelligence.Untested
              Intelligence.asOf (found claim) = "2026-12-26T09:00:00Z")
          "09"
          "12"

      Verify.check "a subject keeps every id it was given, and how it was joined"
          (fun linked ->
              let second: Intelligence.ProviderId = { Provider = "bsd"; Id = "3" }

              match
                  Intelligence.subject Intelligence.Team "Ayr United" linked { Provider = "espn"; Id = "1" } [ second ]
              with
              | Some s ->
                  List.length (Intelligence.idsOf s) = 2
                  && Intelligence.linkedBy s = Intelligence.ByRule "name and date"
              | None -> false)
          (Intelligence.ByRule "name and date")
          Intelligence.ByProviderId

      Verify.check "a finding keeps the method that concluded it"
          (fun version -> (Intelligence.methodOf (found (Intelligence.Measured "7 shots"))).Version = version)
          1
          2

      Verify.check "a computed fact carries every source under it"
          (fun fact -> List.length (Intelligence.sourcesOf fact) = 2)
          (Intelligence.Computed("shots in all", 14.0, "sum", shots "12", [ shots "11" ]))
          (shots "12") ]

// --- the dismissal swing (src/DismissalSwing.fs) ------------------------------

// Chelsea 0-2 Aston Villa, 2026-12-21, BSD event 209689. The minutes and sides below were generated from
// /bsd/events/209689/shotmap and /incidents as the relay served them on 2026-12-26T05:40Z.
let private dismissalSwing () : Verify.Sealed list =
    let seen: Intelligence.SourceRef =
        { Provider = "bsd"
          From = "/bsd/events/209689"
          Field = "shotmap, incidents"
          FetchedAt = "2026-12-26T05:40:35Z" }

    let side (name: string) (id: string) =
        Option.get (
            Intelligence.subject Intelligence.Team name Intelligence.ByProviderId { Provider = "espn"; Id = id } []
        )

    let chelsea = side "Chelsea" "363"
    let villa = side "Aston Villa" "362"
    let other = side "Arsenal" "359"

    let game =
        Option.get (
            Intelligence.subject
                Intelligence.Match
                "Chelsea v Aston Villa"
                (Intelligence.ByRule "the relay's archive row holds both ids")
                { Provider = "espn"; Id = "401879202" }
                [ { Provider = "bsd"; Id = "209689" } ]
        )

    let happened (what: DismissalSwing.Happening) (minute: float) (by: Intelligence.Subject) =
        ({ Minute = minute
           What = what
           By = Some by
           Told = seen }
        : Intelligence.Occurrence<DismissalSwing.Happening>)

    let shot (minute: float, home: bool) =
        happened DismissalSwing.Shot minute (if home then chelsea else villa)

    let shots =
        [
          4.0, false; 5.0, false; 9.0, false; 9.0, true; 30.0, true; 31.0, true; 31.0, true
          36.0, true; 37.0, false; 41.0, true; 42.0, false; 44.0, true; 45.02, true; 45.03, false
          50.0, false; 63.0, false; 69.0, true; 74.0, true; 80.0, true; 81.0, false; 88.0, true
          90.02, true; 90.02, true; 90.02, true; 90.02, true; 90.04, true; 90.09, true; 90.09, true ]
        |> List.map shot

    let goals = [ 9.0; 37.0 ] |> List.map (fun m -> happened DismissalSwing.Goal m villa)

    let changes =
        [ 62.0, chelsea; 62.0, chelsea; 73.0, villa; 78.0, villa; 80.0, chelsea; 88.0, villa ]
        |> List.map (fun (m, by) -> happened DismissalSwing.Substitution m by)

    let card = happened DismissalSwing.Dismissal 55.0 villa
    let fullTime = { card with What = DismissalSwing.FullTime; Minute = 90.0; By = None }
    let asPlayed = shots @ goals @ changes @ [ card; fullTime ]

    let input (around: Intelligence.Occurrence<DismissalSwing.Happening>) events : Intelligence.EventInput<DismissalSwing.Happening> =
        { Scope =
            { About = (game, [ chelsea; villa ])
              Measure = "share of the shots"
              Window = Intelligence.WithinMatch "2026-12-21" }
          Events = events
          Around = around
          Span = 200.0 }

    let run events = DismissalSwing.analyse (input card events)

    let said events =
        match run events with
        | Intelligence.Found f -> Intelligence.paragraph f
        | other -> sprintf "%A" other

    let says (piece: string) events = (said events).Contains piece

    // `n` shots a side, at minutes `from`, `from` + 0.01, and so on.
    let some (n: int) (home: bool) (from: float) =
        [ for k in 0 .. n - 1 -> shot (from + 0.01 * float k, home) ]

    // Added time is written in the minute (90+2 is 90.02), so these rows step in whole minutes.
    let spread (n: int) (home: bool) (from: float) =
        [ for k in 0 .. n - 1 -> shot (from + float k, home) ]

    let addedShots = [ for k in 2 .. 7 -> shot (90.0 + 0.01 * float k, true) ]

    // `n` shots by one side, all in one whole minute.
    let many (n: int) (home: bool) (at: float) = List.replicate n (shot (at, home))

    // Chelsea's `own` of the `total` shots before the card, then `ownAfter` of `totalAfter`.
    let split (own: int) (total: int) (ownAfter: int) (totalAfter: int) =
        many own true 10.0 @ many (total - own) false 20.0 @ many ownAfter true 60.0
        @ many (totalAfter - ownAfter) false 70.0 @ [ card; fullTime ]

    // 4 of 16 shots before the card; after it, `outsideHome` of 12 to Chelsea outside added time and 6 of 6 inside it.
    let late (outsideHome: int) =
        spread 4 true 10.0 @ many 12 false 20.0 @ many outsideHome true 60.0
        @ many (12 - outsideHome) false 70.0 @ addedShots @ [ card; fullTime ]

    let shortOfShots (n: int) =
        spread 2 true 10.0 @ many 10 false 20.0 @ spread n true 60.0 @ addedShots @ [ card; fullTime ]

    // The match as played is within chance. With three of Chelsea's shots before the card given to Villa it is not.
    let passing =
        asPlayed
        |> List.map (fun e ->
            if e.What = DismissalSwing.Shot && e.By = Some chelsea && e.Minute >= 30.0 && e.Minute < 36.0 then
                { e with By = Some villa }
            else
                e)

    let withinChance events =
        match run events with
        | Intelligence.NothingNotable why -> why.EndsWith "which chance can do on counts like these"
        | _ -> false

    let found events =
        match run events with
        | Intelligence.Found _ -> true
        | _ -> false

    let namesChance = "Still possible: chance. By chance alone, counts this uneven come up less than 1 time in 20."

    let noAddedTime = passing |> List.map (fun e -> { e with Minute = floor e.Minute })

    // The counts beside the card, in words and in order.
    let toldOf (around: Intelligence.Occurrence<DismissalSwing.Happening>) events =
        match DismissalSwing.account (input around events) with
        | Some a -> [ a.Card; a.Before; a.After ] @ a.Also |> List.map Intelligence.statementOf
        | None -> []

    let told events = toldOf card events
    let tells (piece: string) events = told events |> List.exists (fun line -> line.Contains piece)

    [ Verify.check "a swing past the test reads as one paragraph, from the record"
          (fun events ->
              let expected =
                  "The shooting swung to Chelsea once Aston Villa were a player down. Aston Villa had a player sent off in the 55th minute. Before it Chelsea took 5 of the 15 shots. After it Chelsea took 11 of the 13 shots. Still possible: Chelsea were two goals behind and chasing the game. Between the last goal and the card Chelsea took 3 of the 6 shots. Still possible: the changes Chelsea made in the 62nd minute. Between the card and those changes no shot was taken. Still possible: the run of play in added time. In added time after the card Chelsea took all 7 shots, and outside it 4 of the 6. Still possible: chance. By chance alone, counts this uneven come up less than 1 time in 20."

              said events = expected)
          passing
          (passing |> List.filter (fun e -> e.What <> DismissalSwing.Substitution))

      Verify.check "the match as played is within chance, and says so"
          (fun events ->
              let expected =
                  "Chelsea's share of the shots moved by 32 points, which chance can do on counts like these"

              run events = Intelligence.NothingNotable expected)
          asPlayed
          passing

      Verify.check "a split chance makes one time in 20 or more is not reported"
          withinChance
          (split 4 16 8 12)
          (split 4 16 9 12)

      Verify.check "a rise that is rare in one direction only is not enough"
          withinChance
          (split 4 14 10 14)
          (split 4 12 10 13)

      Verify.check "a swing to the ten men is tested like any other"
          (fun events -> says "The shooting swung to Aston Villa although they were a player down." events)
          (split 9 12 4 16)
          (split 8 12 4 16)

      Verify.check "a record that stops before full time concludes nothing"
          (fun events -> run events = Intelligence.Unavailable "the record of this match does not reach full time")
          (shots @ goals @ changes @ [ card ])
          asPlayed

      Verify.check "a record with no shot in it is missing them, which is not the same as too few"
          (fun events -> run events = Intelligence.Unavailable "the record of this match holds no shot-by-shot data")
          (goals @ changes @ [ card; fullTime ])
          (shot (10.0, true) :: goals @ changes @ [ card; fullTime ])

      Verify.check "a record with no shot that stops before full time says it stops short"
          (fun events -> run events = Intelligence.Unavailable "the record of this match does not reach full time")
          (goals @ [ card ])
          (goals @ [ card; fullTime ])

      Verify.check "four shots on one side of the card are not enough"
          (fun events -> run events = Intelligence.Insufficient(4, 5))
          (some 2 true 10.0 @ some 2 false 20.0 @ some 6 true 60.0 @ [ card; fullTime ])
          (some 3 true 10.0 @ some 2 false 20.0 @ some 6 true 60.0 @ [ card; fullTime ])

      Verify.check "a share that moved by less than twenty points is not reported, however unlikely"
          (fun after ->
              let expected = sprintf "Chelsea's share of the shots moved by %d points" (after - 40)
              run (split 40 100 after 100) = Intelligence.NothingNotable expected)
          59
          60

      Verify.check "a spell that already showed the swing rules out the later changes, from five shots up"
          (fun n ->
              says
                  "Ruled out: the changes Chelsea made in the 62nd minute."
                  (spread 2 true 10.0 @ many 10 false 20.0 @ spread n true 56.0 @ spread 3 true 70.0
                   @ changes @ [ card; fullTime ]))
          5
          4

      Verify.check "a spell within chance rules nothing out"
          (fun own ->
              says
                  "Still possible: the changes Chelsea made in the 62nd minute."
                  (spread 4 true 10.0 @ many 12 false 20.0 @ many own true 56.0 @ many (12 - own) false 57.0
                   @ spread 10 true 70.0 @ changes @ [ card; fullTime ]))
          7
          9

      Verify.check "chasing is raised only for a side that was behind"
          (fun events -> says "chasing the game" events)
          passing
          (passing |> List.filter (fun e -> e.What <> DismissalSwing.Goal))

      Verify.check "a shot in the card's own minute is counted on neither side of it"
          (fun minute -> says "Before it Chelsea took 5 of the 15 shots." (shot (minute, false) :: passing))
          55.0
          54.0

      Verify.check "with nothing else in the record, chance is still named"
          (fun events -> says namesChance events)
          (passing |> List.filter (fun e -> e.What = DismissalSwing.Shot) |> fun xs -> xs @ [ card; fullTime ])
          (shots @ [ card; fullTime ])

      Verify.check "chance is named beside the other explanations too"
          (fun events -> says namesChance events && says "Still possible: the changes" events)
          passing
          asPlayed

      Verify.check "a minute in stoppage time is written 45+2, and others as 1st, 2nd, 3rd, 11th and 55th"
          (fun (words: string list) ->
              let written =
                  [ 45.02; 1.0; 2.0; 3.0; 11.0; 55.0 ]
                  |> List.map (fun m ->
                      let around = { card with Minute = m }
                      let spread = some 3 true 0.0 @ some 9 false 0.0 @ some 10 true 80.0 @ [ around; fullTime ]

                      match DismissalSwing.analyse (input around spread) with
                      | Intelligence.Found f -> Intelligence.paragraph f
                      | other -> sprintf "%A" other)

              List.forall2
                  (fun (text: string) (word: string) -> text.Contains(sprintf "sent off in the %s minute" word))
                  written
                  words)
          [ "45+2"; "1st"; "2nd"; "3rd"; "11th"; "55th" ]
          [ "45th"; "1st"; "2nd"; "3rd"; "11th"; "55th" ]

      Verify.check "an event that is not a dismissal is not this analysis"
          (fun what ->
              match DismissalSwing.analyse (input { card with What = what } asPlayed) with
              | Intelligence.NotApplicable _ -> true
              | _ -> false)
          DismissalSwing.Goal
          DismissalSwing.Dismissal

      Verify.check "a card shown to neither side of the match concludes nothing"
          (fun by ->
              match DismissalSwing.analyse (input { card with By = Some by } asPlayed) with
              | Intelligence.Unavailable _ -> true
              | _ -> false)
          other
          villa

      Verify.check "a shot by a side that is not playing concludes nothing"
          (fun by -> run (happened DismissalSwing.Shot 20.0 by :: asPlayed) = Intelligence.Unavailable "a shot with no side")
          other
          villa

      Verify.check "shots in added time are a further explanation, with both counts"
          (fun events ->
              says
                  "Still possible: the run of play in added time. In added time after the card Chelsea took all 7 shots, and outside it 4 of the 6."
                  events)
          passing
          noAddedTime

      Verify.check "a swing that already showed outside added time rules added time out, past the same test"
          (fun outside -> says "Ruled out: the run of play in added time." (late outside))
          9
          7

      Verify.check "four shots outside added time rule nothing out"
          (fun n -> says "Still possible: the run of play in added time." (shortOfShots n))
          4
          5

      Verify.check "with no shot in added time the explanation is not raised"
          (fun events -> says "The shooting swung to Chelsea" events && not (says "added time" events))
          noAddedTime
          passing

      Verify.check "ruling added time out does not rule chance out"
          (fun outside ->
              let events = late outside
              says "Ruled out: the run of play in added time." events && says namesChance events)
          9
          7

      Verify.check "the counts beside a card are there when nothing is read from them"
          (fun events ->
              told events =
                  [ "Aston Villa had a player sent off in the 55th minute"
                    "Before it Chelsea took 8 of the 15 shots"
                    "After it Chelsea took 11 of the 13 shots"
                    "The score before the minute of the card was Chelsea 0, Aston Villa 2"
                    "Chelsea made the first changes after the card, in the 62nd minute"
                    "Between the card and those changes no shot was taken"
                    "In added time after the card Chelsea took all 7 shots, and outside it 4 of the 6"
                    "By chance alone, counts at least this uneven come up about 11% of the time" ])
          asPlayed
          passing

      Verify.check "a split chance seldom makes is said to be under one per cent"
          (fun events -> tells "counts at least this uneven come up less than 1% of the time" events)
          (split 0 20 20 20)
          asPlayed

      Verify.check "no odds are given under five shots on one side of the card"
          (fun events -> not (told events).IsEmpty && not (tells "By chance alone" events))
          (some 2 true 10.0 @ some 2 false 20.0 @ some 6 true 60.0 @ [ card; fullTime ])
          (some 3 true 10.0 @ some 2 false 20.0 @ some 6 true 60.0 @ [ card; fullTime ])

      Verify.check "the counts' sample is the fewer of the shots before the card and after it"
          (fun events ->
              match DismissalSwing.account (input card events) with
              | Some counts -> counts.Sample = 9
              | None -> false)
          (split 4 16 3 9)
          (split 4 16 3 10)

      Verify.check "a reading carries the analysis's limits, the bar it had to pass among them"
          (fun events ->
              match run events with
              | Intelligence.Found f ->
                  (Intelligence.evidenceOf f).Limits = DismissalSwing.limits
                  && List.contains "A move of fewer than 20 points is not reported" DismissalSwing.limits
              | _ -> false)
          passing
          asPlayed

      Verify.check "a record that stops short counts what it holds, and says as far as it goes"
          (fun events -> tells "After it, as far as the record goes, Chelsea took 11 of the 13 shots" events)
          (shots @ goals @ changes @ [ card ])
          asPlayed

      Verify.check "the counts are for the side with the extra player, whichever side was carded"
          (fun by -> toldOf { card with By = Some by } asPlayed |> List.contains "Before it Aston Villa took 7 of the 15 shots")
          chelsea
          villa

      Verify.check "a goal in the card's own minute is not in the score before it"
          (fun minute ->
              tells "was Chelsea 0, Aston Villa 2" (happened DismissalSwing.Goal minute chelsea :: asPlayed))
          55.0
          54.0

      Verify.check "a match with no change after the card says nothing about changes"
          (fun events -> not (told events).IsEmpty && not (tells "changes" events))
          (asPlayed |> List.filter (fun e -> e.What <> DismissalSwing.Substitution))
          asPlayed

      Verify.check "a record with no shot in it gives no counts, rather than saying nobody shot"
          (fun events -> (told events).IsEmpty)
          (goals @ changes @ [ card; fullTime ])
          asPlayed

      // Each sentence that counts shots, in the cases where "k of the n" reads wrongly.
      Verify.check "a spell's only shot is said as the only shot, by the side that took it"
          (fun own -> told (split own 1 6 8) |> List.contains "Before it Chelsea took the only shot")
          1
          0

      Verify.check "the only shot of a spell is the other side's when it was not theirs"
          (fun own -> told (split own 1 6 8) |> List.contains "Before it Aston Villa took the only shot")
          0
          1

      Verify.check "both of two shots are both shots"
          (fun own -> told (split own 2 6 8) |> List.contains "Before it Chelsea took both shots")
          2
          1

      Verify.check "a side that took none of a spell is told from the side that took them all"
          (fun own -> told (split own 5 6 8) |> List.contains "Before it Aston Villa took all 5 shots")
          0
          1

      Verify.check "added time and the rest are two sentences when different sides took them all"
          (fun chelseaOutside ->
              let events =
                  many 3 false 10.0 @ [ shot (90.02, true); shot (90.03, true) ]
                  @ many chelseaOutside true 60.0 @ many (4 - chelseaOutside) false 70.0 @ [ card; fullTime ]

              tells "In added time after the card Chelsea took both shots. Outside it Aston Villa took all 4 shots" events)
          0
          1

      Verify.check "one shot in added time is the only shot"
          (fun inside ->
              let events =
                  many 3 false 10.0 @ List.take inside [ shot (90.02, true); shot (90.03, true) ]
                  @ many 2 true 60.0 @ many 4 false 70.0 @ [ card; fullTime ]

              tells "In added time after the card Chelsea took the only shot, and outside it 2 of the 6" events)
          1
          2

      Verify.check "a side that took every shot outside added time took all of them"
          (fun villaOutside ->
              let events =
                  many 3 false 10.0 @ [ shot (90.02, true); shot (90.03, false) ]
                  @ many 4 true 60.0 @ many villaOutside false 70.0 @ [ card; fullTime ]

              tells "Chelsea took 1 of the 2 shots, and outside it all 4 shots" events)
          0
          1

      Verify.check "one player swapped is a change, and two are changes"
          (fun events ->
              tells "Chelsea made the first change after the card, in the 62nd minute" events
              && tells "Between the card and that change no shot was taken" events)
          (happened DismissalSwing.Substitution 62.0 chelsea
           :: (asPlayed |> List.filter (fun e -> e.What <> DismissalSwing.Substitution)))
          asPlayed

      Verify.check "the paragraph calls one player swapped a change"
          (fun swapped ->
              let events =
                  (passing |> List.filter (fun e -> e.What <> DismissalSwing.Substitution))
                  @ List.replicate swapped (happened DismissalSwing.Substitution 62.0 chelsea)

              says "Still possible: the change Chelsea made in the 62nd minute. Between the card and that change" events)
          1
          2

      Verify.check "a move of one point is one point"
          (fun after -> run (split 40 100 after 100) = Intelligence.NothingNotable "Chelsea's share of the shots moved by 1 point")
          41
          42

      Verify.check "a share that did not move is said as less than a point, not as nought points"
          (fun after -> run (split 40 100 after 100) = Intelligence.NothingNotable "Chelsea's share of the shots moved by less than 1 point")
          40
          41

      Verify.check "no counts for a shot with no side, a card with none, or an event that is not a card"
          (fun (around, events) -> (toldOf around events).IsEmpty)
          (card, happened DismissalSwing.Shot 20.0 other :: asPlayed)
          (card, asPlayed)

      Verify.check "a card shown to neither side has no counts"
          (fun by -> (toldOf { card with By = Some by } asPlayed).IsEmpty)
          other
          villa

      Verify.check "an event that is not a dismissal has no counts"
          (fun what -> (toldOf { card with What = what } asPlayed).IsEmpty)
          DismissalSwing.Goal
          DismissalSwing.Dismissal ]


// --- one player's run of matches (src/PlayerRun.fs, src/Change.fs) ------------

let private playerRun () : Verify.Sealed list =
    let matches =
        let one: Thoth.Json.Decoder<string * int * string * string * string> =
            Thoth.Json.Decode.object (fun get ->
                get.Required.Field "day" Thoth.Json.Decode.string,
                get.Required.Field "event" Thoth.Json.Decode.int,
                get.Required.Field "readAt" Thoth.Json.Decode.string,
                get.Required.Field "lineups" Thoth.Json.Decode.string,
                get.Required.Field "incidents" Thoth.Json.Decode.string)

        match
            Thoth.Json.Decode.fromString
                (Thoth.Json.Decode.field "matches" (Thoth.Json.Decode.list one))
                (Fixtures.playerSeason ())
        with
        | Ok ms -> ms
        | Error e -> failwith e

    let gomes =
        Option.get (
            Intelligence.subject Intelligence.Player "J. Gomes" Intelligence.ByProviderId { Provider = "bsd"; Id = "528" } []
        )

    let villa =
        Option.get (
            Intelligence.subject Intelligence.Team "Aston Villa" Intelligence.ByProviderId { Provider = "espn"; Id = "362" } []
        )

    /// Read every match, after `alter` has had its say about one day's two bodies.
    let readWith (alter: string -> string * string -> string * string) =
        matches
        |> List.map (fun (day, event, readAt, lineups, incidents) ->
            let lineups, incidents = alter day (lineups, incidents)

            let told: Intelligence.SourceRef =
                { Provider = "bsd"
                  From = sprintf "/bsd/events/%d" event
                  Field = "lineups, incidents"
                  FetchedAt = readAt }

            PlayerRun.lineOf day 528 lineups incidents told)

    let asRead = readWith (fun _ b -> b)

    let inputOf (lines: Result<PlayerRun.MatchLine, string> list) : PlayerRun.RunInput =
        { Player = gomes; Team = villa; Lines = lines }

    /// One day's line for any player, on the side asked, after `change` has had its say about that day's two bodies.
    let lineFor (side: PlayerRun.ClubSide option) (day: string) (who: int) (change: string * string -> string * string) =
        let _, event, readAt, lineups, incidents = matches |> List.find (fun (d, _, _, _, _) -> d = day)
        let lineups, incidents = change (lineups, incidents)

        let told: Intelligence.SourceRef =
            { Provider = "bsd"
              From = sprintf "/bsd/events/%d" event
              Field = "lineups, incidents"
              FetchedAt = readAt }

        PlayerRun.lineOfSide side day who lineups incidents told

    let asItIs (bodies: string * string) = bodies

    /// A row that alters a capture is about nothing unless the text it alters is there exactly once, so this throws when it is not.
    let swapOnce (body: string) (find: string) (put: string) =
        if (body.Length - body.Replace(find, "").Length) <> find.Length then
            failwithf "the text a player-run row alters is not in the capture exactly once: %s" find

        body.Replace(find, put)

    let onSheet (find: string) (put: string) (lineups: string, incidents: string) = swapOnce lineups find put, incidents
    let inEvents (find: string) (put: string) (lineups: string, incidents: string) = lineups, swapOnce incidents find put
    let offTheSheet = onSheet "{\"id\":528,\"name\"" "{\"id\":null,\"name\""

    /// The going-off id taken out of the substitution that brought `on` for `off`.
    let noGoingOff (inId: int) (outId: int) =
        inEvents (sprintf "\"player_in_id\":%d,\"player_out_id\":%d}" inId outId) (sprintf "\"player_in_id\":%d,\"player_out_id\":null}" inId)

    let partOf (line: Result<PlayerRun.MatchLine, string>) = line |> Result.map (fun l -> l.Part)

    let lines = asRead |> List.choose (function Ok l -> Some l | Error _ -> None)

    let on (day: string) (ls: PlayerRun.MatchLine list) = ls |> List.find (fun l -> l.Day = day)

    let claimAndLimits (o: Intelligence.Outcome) =
        match o with
        | Intelligence.Found f ->
            let e = Intelligence.evidenceOf f

            (match e.Claim with
             | Intelligence.Measured s -> s
             | _ -> "not measured"),
            e.Limits
        | other -> sprintf "%A" other, []

    let paragraph =
        "J. Gomes has been booked in 8 of their 19 appearances for Aston Villa since 23 August. They started 14 of them and came on in 5. They were sent off in 2 of them. They scored 2 goals. They did not play in 5 of the 24 matches, 3 of those suspended after a red card. Over their last 5 appearances neither the minutes nor the bookings moved enough to report."

    let noFullTime =
        readWith (fun day (l, i) -> (l, (if day = "2026-12-21" then i.Replace("\"FT\"", "\"2H\"") else i)))

    let unconfirmed =
        readWith (fun day (l, i) -> ((if day = "2026-12-21" then l.Replace("\"confirmed\"", "\"predicted\"") else l), i))

    let ownGoals =
        readWith (fun day (l, i) -> (l, i.Replace("\"regular\"", "\"ownGoal\"")))

    /// Ten observations, the first five at `was` and the last five at `now`.
    let moved (count: int) (was: float) (now: float) =
        let seen: Intelligence.SourceRef =
            { Provider = "bsd"; From = "/bsd/events/1"; Field = "incidents"; FetchedAt = "2026-12-26T00:00:00Z" }

        Change.shift
            PlayerRun.minutesRule
            { Scope =
                { About = gomes, [ villa ]
                  Measure = "minutes per appearance"
                  Window = Intelligence.Named(Journalism.LastNGames 5) }
              Series =
                [ for i in 0 .. count - 1 ->
                    ({ At = float i
                       Value = (if i < count - 5 then was else now)
                       Seen = seen }
                    : Intelligence.Observation) ]
              Pivot = float (count - 5) }

    [ Verify.check "the relay's bytes for a player's 24 matches become the paragraph about their season"
          (fun (l: Result<PlayerRun.MatchLine, string> list) -> PlayerRun.story (inputOf l) = Some paragraph)
          asRead
          (List.truncate 23 asRead)

      Verify.check "a match is counted as a start, a substitute's appearance, unused or missed"
          (fun (ls: PlayerRun.MatchLine list) ->
              (on "2026-12-21" ls).Part = PlayerRun.Started
              && (on "2026-12-13" ls).Part = PlayerRun.CameOn 7
              && (on "2026-11-21" ls).Part = PlayerRun.Unused
              && (on "2026-08-31" ls).Part = PlayerRun.Absent(Some "red_card_suspension")
              && (on "2026-09-16" ls).Part = PlayerRun.Absent None)
          lines
          (lines |> List.map (fun l -> { l with Part = PlayerRun.Started }))

      Verify.check "minutes run to the substitution or the dismissal, from the start or from coming on"
          (fun (ls: PlayerRun.MatchLine list) ->
              PlayerRun.minutes (on "2026-12-21" ls) = 55
              && PlayerRun.minutes (on "2026-12-13" ls) = 83
              && PlayerRun.minutes (on "2026-12-05" ls) = 60
              && PlayerRun.minutes (on "2026-08-23" ls) = 40
              && PlayerRun.minutes (on "2026-11-21" ls) = 0)
          lines
          (lines |> List.map (fun l -> { l with Left = None }))

      Verify.check "a record without the full-time whistle is left out and said to be left out, not counted as missed"
          (fun (l: Result<PlayerRun.MatchLine, string> list) ->
              let claim, limits = claimAndLimits (PlayerRun.run (inputOf l))

              claim = "J. Gomes has been booked in 7 of their 18 appearances for Aston Villa since 23 August"
              && limits |> List.contains "1 more could not be read and are left out.")
          noFullTime
          asRead

      Verify.check "a sheet that is not confirmed is not counted"
          (fun (l: Result<PlayerRun.MatchLine, string> list) -> (List.last l) = Error "its lineups are not confirmed")
          unconfirmed
          asRead

      Verify.check "an own goal is not a goal the player scored"
          (fun (l: Result<PlayerRun.MatchLine, string> list) ->
              l |> List.sumBy (function Ok m -> m.Goals | Error _ -> 0) = 0)
          ownGoals
          asRead

      Verify.check "fewer than five appearances conclude nothing"
          (fun (l: Result<PlayerRun.MatchLine, string> list) -> PlayerRun.run (inputOf l) = Intelligence.Insufficient(2, 5))
          (List.truncate 6 asRead)
          asRead

      Verify.check "matches that cannot be read at all are unavailable, not a season of none"
          (fun (l: Result<PlayerRun.MatchLine, string> list) ->
              PlayerRun.run (inputOf l) = Intelligence.Unavailable "none of these matches could be read")
          [ Error "its match events did not decode" ]
          asRead

      Verify.check "a fall in minutes larger than the rule's move is reported, as a measurement"
          (fun (o: Intelligence.Outcome) ->
              fst (claimAndLimits o) = "J. Gomes's minutes per appearance went from 90 minutes to 60 minutes over the last 5")
          (moved 10 90.0 60.0)
          (moved 10 90.0 75.0)

      Verify.check "a smaller difference is not reported"
          (fun (o: Intelligence.Outcome) ->
              o = Intelligence.NothingNotable "minutes per appearance: 90 minutes before, 71 minutes since")
          (moved 10 90.0 71.0)
          (moved 10 90.0 60.0)

      Verify.check "three either side cannot say that nothing moved"
          (fun (o: Intelligence.Outcome) -> o = Intelligence.Insufficient(3, 5))
          (moved 8 90.0 88.0)
          (moved 10 90.0 88.0)

      // The relay reader's four refusals about a player the provider does not identify, and the side a caller may give (player plan step 2, 2026-12-31). Every
      // capture is real. Where a row says "altered", one id or one side was taken out of a real capture, because this club's season has no such match; the text
      // altered must be there exactly once or the row throws. scripts/check-player-run-parity.mjs puts the same altered captures through the relay's reader.
      Verify.check "a player the match events name, on a sheet that does not carry their id, is refused and not called absent (altered: their id taken off the sheet)"
          (fun (came: Result<PlayerRun.MatchLine, string>, carded: Result<PlayerRun.MatchLine, string>) ->
              came = Error "the match events name them but the team sheet does not"
              && carded = Error "the match events name them but the team sheet does not")
          (lineFor None "2026-12-13" 528 offTheSheet, lineFor None "2026-09-08" 528 offTheSheet)
          (lineFor None "2026-12-13" 528 asItIs, lineFor None "2026-09-08" 528 asItIs)

      Verify.check "a player a goal alone names is refused too (altered: the scorer's id taken off the sheet)"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> l = Error "the match events name them but the team sheet does not")
          (lineFor None "2026-09-08" 3545 (onSheet "{\"id\":3545,\"name\"" "{\"id\":null,\"name\""))
          (lineFor None "2026-09-08" 3545 asItIs)

      Verify.check "a sheet with a player it does not identify cannot confirm that someone was absent (altered: an unused substitute's id taken off the sheet)"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> l = Error "the team sheet has an unnamed player, so their absence cannot be confirmed")
          (lineFor None "2026-11-21" 528 offTheSheet)
          (lineFor None "2026-11-21" 528 asItIs)

      Verify.check "a player is not counted for the club they played against"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> l = Error "the match events name them but the team sheet does not")
          (lineFor (Some PlayerRun.ClubSide.Home) "2026-12-13" 528 asItIs)
          (lineFor (Some PlayerRun.ClubSide.Away) "2026-12-13" 528 asItIs)

      Verify.check "an unidentified player on the other club's sheet does not stop the reading when the side is known (altered: the same id taken off the home sheet)"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> partOf l = Ok(PlayerRun.Absent None))
          (lineFor (Some PlayerRun.ClubSide.Away) "2026-11-21" 528 offTheSheet)
          (lineFor None "2026-11-21" 528 offTheSheet)

      Verify.check "the reason for an absence is read from the list of the side asked"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> partOf l = Ok(PlayerRun.Absent None))
          (lineFor (Some PlayerRun.ClubSide.Away) "2026-08-31" 528 asItIs)
          (lineFor (Some PlayerRun.ClubSide.Home) "2026-08-31" 528 asItIs)

      Verify.check "a substitute is not called unused when a substitution on their side does not say who came on, and the other side's substitutes still are"
          (fun (theirs: Result<PlayerRun.MatchLine, string>, others: Result<PlayerRun.MatchLine, string>) ->
              theirs = Error "a substitution on their side does not say who came on" && partOf others = Ok PlayerRun.Unused)
          (lineFor None "2026-09-12" 396 asItIs, lineFor None "2026-09-12" 553 asItIs)
          (lineFor None "2026-09-12" 553 asItIs, lineFor None "2026-09-12" 553 asItIs)

      Verify.check "a substitution that does not say whose it is counts for both sides, and its match still reads (altered: the side made a word)"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> l = Error "a substitution on their side does not say who came on")
          (lineFor
              None
              "2026-09-12"
              553
              (inEvents "\"minute\":83,\"is_home\":true,\"player_in\":\"\"" "\"minute\":83,\"is_home\":\"home\",\"player_in\":\"\""))
          (lineFor None "2026-09-12" 553 asItIs)

      Verify.check "a starter is not given ninety minutes when a substitution on their side does not say who went off (altered: one going-off id removed)"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> l = Error "a substitution on their side does not say who went off")
          (lineFor None "2026-09-08" 528 (noGoingOff 1630 507))
          (lineFor None "2026-09-08" 528 asItIs)

      Verify.check "a going-off the other side does not name changes nothing (altered: the home side's, on a day they started away)"
          (fun (l: Result<PlayerRun.MatchLine, string>) -> partOf l = Ok PlayerRun.Started)
          (lineFor None "2026-09-08" 528 (noGoingOff 3547 2646))
          (lineFor None "2026-09-08" 528 (noGoingOff 1630 507))

      Verify.check "a player whose own substitution or dismissal is recorded is still read (altered: another going-off on their side removed)"
          (fun (subbed: Result<PlayerRun.MatchLine, string>, dismissed: Result<PlayerRun.MatchLine, string>) ->
              (subbed |> Result.map (fun l -> l.Left)) = Ok(Some 60)
              && (dismissed |> Result.map (fun l -> l.Left, l.SentOff)) = Ok(Some 55, true))
          (lineFor None "2026-12-05" 528 (noGoingOff 1630 510), lineFor None "2026-12-21" 528 (noGoingOff 1635 2471))
          (lineFor None "2026-09-08" 528 (noGoingOff 1630 507), lineFor None "2026-12-21" 528 asItIs)

      Verify.check "who went off is asked for a substitute who came on, and not for one who stayed on the bench (altered: another going-off on their side removed)"
          (fun (cameOn: Result<PlayerRun.MatchLine, string>, stayed: Result<PlayerRun.MatchLine, string>) ->
              cameOn = Error "a substitution on their side does not say who went off" && partOf stayed = Ok PlayerRun.Unused)
          (lineFor None "2026-12-13" 528 (noGoingOff 505 4289), lineFor None "2026-11-21" 528 (noGoingOff 4539 2471))
          (lineFor None "2026-12-13" 528 asItIs, lineFor None "2026-11-21" 528 asItIs) ]

// --- the direction across a team's matches (src/Trend.fs) ---------------------

let private trend () : Verify.Sealed list =
    let readAt, teams =
        let game: Thoth.Json.Decoder<string * string * string * int * int * string * string> =
            Thoth.Json.Decode.object (fun get ->
                get.Required.Field "id" Thoth.Json.Decode.string,
                get.Required.Field "home" Thoth.Json.Decode.string,
                get.Required.Field "espn_event_id" Thoth.Json.Decode.string,
                get.Required.Field "home_score" Thoth.Json.Decode.int,
                get.Required.Field "away_score" Thoth.Json.Decode.int,
                get.Required.At [ "espn"; "season" ] Thoth.Json.Decode.string,
                get.Required.Field "start_time" Thoth.Json.Decode.string)

        let team =
            Thoth.Json.Decode.object (fun get ->
                get.Required.Field "name" Thoth.Json.Decode.string,
                get.Required.Field "espnTeamId" Thoth.Json.Decode.string,
                get.Required.Field "games" (Thoth.Json.Decode.list game))

        let file =
            Thoth.Json.Decode.object (fun get ->
                get.Required.At [ "archive"; "readAt" ] Thoth.Json.Decode.string,
                get.Required.Field "teams" (Thoth.Json.Decode.list team))

        match Thoth.Json.Decode.fromString file (Fixtures.teamRuns ()) with
        | Ok f -> f
        | Error e -> failwith e

    let seen: Intelligence.SourceRef =
        { Provider = "field_archive"
          From = "/archive/sport/NBA"
          Field = "home_score, away_score"
          FetchedAt = readAt }

    /// A team and one figure from every regular-season game the archive holds, oldest first. `figure` is handed the
    /// team's own score and the opponent's.
    let figuresOf (said: string) (figure: int -> int -> int) (name: string) : Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list =
        let _, teamId, games = teams |> List.find (fun (n, _, _) -> n = name)

        let subject =
            Option.get (Intelligence.subject Intelligence.Team name Intelligence.ByProviderId { Provider = "espn"; Id = teamId } [])

        subject,
        games
        |> List.filter (fun (_, _, _, _, _, season, _) -> season = "regular-season")
        |> List.sortBy (fun (_, _, _, _, _, _, start) -> start)
        |> List.map (fun (id, home, event, hs, aws, _, _) ->
            let value = if home = name then figure hs aws else figure aws hs

            Option.get (Intelligence.subject Intelligence.Match id Intelligence.ByProviderId { Provider = "espn"; Id = event } []),
            Intelligence.Reported(sprintf "%s %s %d" name said value, float value, seen))

    let runOf = figuresOf "finished" (fun own other -> own - other)
    let scoredBy = figuresOf "scored" (fun own _ -> own)
    let allowedBy = figuresOf "allowed" (fun _ other -> other)

    /// The margin rule at a cutoff of 1 shuffled order in `oneIn`.
    let ruleAt (oneIn: int) : Trend.Rule =
        { Method = { Name = "direction across all matches"; Version = 1; Needs = 10 }
          Move = 10.0
          OneIn = oneIn
          Say = fun v -> sprintf "%+.1f" v
          Size = fun v -> sprintf "%.1f points" v }

    let marginRule = ruleAt 20

    /// The same rule for a short run: five matches are the fewest whose orders (120) can clear 1 in 60, and no size floor.
    let shortRule (oneIn: int) : Trend.Rule =
        { ruleAt oneIn with
            Method = { Name = "direction across all matches"; Version = 1; Needs = 5 }
            Move = 0.0 }

    let measured (measure: string) (team: Intelligence.Subject, perMatch: (Intelligence.Subject * Intelligence.Datum) list) : Intelligence.TrendInput =
        { Scope =
            { About = team, []
              Measure = measure
              Window = Intelligence.Named Journalism.ThisSeason }
          PerMatch = perMatch }

    let inputOf = measured "scoring margin"

    let read (team: Intelligence.Subject, perMatch: (Intelligence.Subject * Intelligence.Datum) list) =
        Trend.direction marginRule (inputOf (team, perMatch))

    /// Several measures of one team's matches, checked together at 1 in 60 (the player plan's cutoff).
    let together (inputs: Intelligence.TrendInput list) = Trend.directions (inputs |> List.map (fun i -> ruleAt 60, i))

    let said (o: Intelligence.Outcome) =
        match o with
        | Intelligence.Found f -> Intelligence.paragraph f
        | Intelligence.NothingNotable why -> "nothing: " + why
        | Intelligence.Unavailable what -> "unavailable: " + what
        | other -> sprintf "%A" other

    let hornets = runOf "Hornets"
    let blazers = runOf "Trail Blazers"
    let kings = runOf "Kings"

    let claimOf (o: Intelligence.Outcome) =
        match o with
        | Intelligence.Found f ->
            (match (Intelligence.evidenceOf f).Claim with
             | Intelligence.Measured s -> s
             | _ -> "not measured")
        | other -> sprintf "%A" other

    let paragraphOf (o: Intelligence.Outcome) =
        match o with
        | Intelligence.Found f -> Intelligence.paragraph f
        | other -> sprintf "%A" other

    /// The same matches with the values dealt out in another order.
    let reordered (order: (Intelligence.Subject * Intelligence.Datum) list -> Intelligence.Datum list) (team: Intelligence.Subject, perMatch: (Intelligence.Subject * Intelligence.Datum) list) =
        team, List.zip (List.map fst perMatch) (order perMatch)

    let backwards = reordered (List.map snd >> List.rev)

    /// Alternate the lowest and highest values left, so the same results hold no direction.
    let interleaved =
        reordered (fun perMatch ->
            let sorted = perMatch |> List.map snd |> List.sortBy Intelligence.valueOf |> List.toArray
            let n = sorted.Length
            [ for i in 0 .. n - 1 -> if i % 2 = 0 then sorted.[i / 2] else sorted.[n - 1 - i / 2] ])

    /// A made-up run that climbs one point a match from `from`.
    let climbing (from: float) (count: int) =
        fst hornets,
        [ for i in 0 .. count - 1 ->
            Option.get (Intelligence.subject Intelligence.Match (sprintf "made up %d" i) Intelligence.ByProviderId { Provider = "espn"; Id = string i } []),
            Intelligence.Reported("made up", from + float i, seen) ]

    let withValue (at: int) (value: float) (team: Intelligence.Subject, perMatch: (Intelligence.Subject * Intelligence.Datum) list) =
        team, perMatch |> List.mapi (fun i (m, d) -> if i = at then m, Intelligence.Reported("made up", value, seen) else m, d)

    let twice (team: Intelligence.Subject, perMatch: (Intelligence.Subject * Intelligence.Datum) list) =
        team, perMatch @ [ List.head perMatch ]

    [ Verify.check "a team's 32 regular-season margins from the archive become the paragraph about their direction"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              paragraphOf (read run) = "Scoring margin for Hornets rose over 32 matches, by about 0.9 points a match. A straight line through all 32 runs from -16.1 at the first to +11.2 at the last. Of 10,000 shuffled orders of the same 32 results, 21 were as steep.")
          hornets
          blazers

      Verify.check "the same results played in the opposite order fell"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              claimOf (read run) = "Scoring margin for Hornets fell over 32 matches, by about 0.9 points a match")
          (backwards hornets)
          hornets

      Verify.check "a line a shuffled order makes 1 time in 20 or more is not reported, however far it moves"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              read run = Intelligence.NothingNotable "scoring margin: the line moves 16.7 points over 33 matches, and 621 of 10,000 shuffled orders are as steep")
          blazers
          hornets

      Verify.check "a line that moves less than the rule's move is not reported"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              read run = Intelligence.NothingNotable "scoring margin: a straight line through 31 matches moves 0.3 points from first to last")
          kings
          hornets

      Verify.check "the direction is read from the order: the same results interleaved have none"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              match read run with
              | Intelligence.NothingNotable _ -> true
              | _ -> false)
          (interleaved hornets)
          hornets

      Verify.check "what is found is a measurement that carries its limits, its sample and the oldest read under it"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              match read run with
              | Intelligence.Found f ->
                  Intelligence.standingOf f = Intelligence.Counted
                  && Intelligence.sampleOf f = 32
                  && (Intelligence.evidenceOf f).Limits = Trend.limits 20 1
                  && Intelligence.asOf f = readAt
                  && (Intelligence.sourcesOf (fst (Intelligence.evidenceOf f).Facts)).Length = 32
              | _ -> false)
          hornets
          (backwards (climbing 0.0 9))

      Verify.check "fewer matches than the method needs conclude nothing, even on a perfect climb"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              read run = Intelligence.Insufficient(9, 10))
          (climbing 0.0 9)
          (climbing 0.0 12)

      Verify.check "a perfect climb that no shuffled order matches says none was as steep"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              paragraphOf (read run) = "Scoring margin for Hornets rose over 12 matches, by about 1.0 points a match. A straight line through all 12 runs from +0.0 at the first to +11.0 at the last. Of 10,000 shuffled orders of the same 12 results, none was as steep.")
          (climbing 0.0 12)
          (backwards (climbing 0.0 12))

      Verify.check "a match that is in the run twice makes it unavailable, not one match longer"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              read run = Intelligence.Unavailable "the same match is in the run twice")
          (twice hornets)
          hornets

      Verify.check "a value that is not a number makes the run unavailable"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              read run = Intelligence.Unavailable "a match's value is not a number")
          (withValue 3 nan hornets)
          hornets

      Verify.check "the cutoff is the rule's: the same fall is reported at 1 shuffled order in 10 and not at 1 in 20"
          (fun (oneIn: int) ->
              (claimOf (Trend.direction (ruleAt oneIn) (inputOf blazers)))
              |> (=) "Scoring margin for Trail Blazers fell over 33 matches, by about 0.5 points a match")
          10
          20

      Verify.check "three measures of the same 32 matches are checked together, each against the farthest any of them moves"
          (fun (inputs: Intelligence.TrendInput list) ->
              let expected =
                  [ "Scoring margin for Hornets rose over 32 matches, by about 0.9 points a match. A straight line through all 32 runs from -16.1 at the first to +11.2 at the last. Of 10,000 shuffled orders of the same 32 matches, 65 moved one of the 3 measures as far."
                    "nothing: points scored: the line moves 19.2 points over 32 matches, and 196 of 10,000 shuffled orders move one of the 3 measures as far"
                    "nothing: points allowed: a straight line through 32 matches moves 8.0 points from first to last" ]

              List.map said (together inputs) = expected)
          [ inputOf hornets; measured "points scored" (scoredBy "Hornets"); measured "points allowed" (allowedBy "Hornets") ]
          [ inputOf hornets; measured "points scored" (scoredBy "Hornets") ]

      Verify.check "a measure that clears 1 in 60 on its own does not clear it beside two others"
          (fun (inputs: Intelligence.TrendInput list) ->
              let scored = together inputs |> List.item (List.length inputs - 1)

              said scored = "Points scored for Hornets rose over 32 matches, by about 0.6 points a match. A straight line through all 32 runs from +96.1 at the first to +115.3 at the last. Of 10,000 shuffled orders of the same 32 results, 85 were as steep.")
          [ measured "points scored" (scoredBy "Hornets") ]
          [ inputOf hornets; measured "points allowed" (allowedBy "Hornets"); measured "points scored" (scoredBy "Hornets") ]

      Verify.check "a finding from several measures says how many were checked and at what cutoff"
          (fun (inputs: Intelligence.TrendInput list) ->
              match together inputs with
              | Intelligence.Found f :: _ -> (Intelligence.evidenceOf f).Limits = Trend.limits 60 3
              | _ -> false)
          [ inputOf hornets; measured "points scored" (scoredBy "Hornets"); measured "points allowed" (allowedBy "Hornets") ]
          [ inputOf hornets; measured "points scored" (scoredBy "Hornets") ]

      Verify.check "measures of different matches are not shuffled together"
          (fun (inputs: Intelligence.TrendInput list) ->
              let all = Intelligence.Unavailable "the measures are not of the same matches in the same order"
              together inputs = [ all; all ])
          [ inputOf hornets; inputOf blazers ]
          [ inputOf hornets; measured "points scored" (scoredBy "Hornets") ]

      Verify.check "a measure that cannot be read is answered on its own and is not one of those checked together"
          (fun (inputs: Intelligence.TrendInput list) ->
              let expected =
                  [ "Scoring margin for Hornets rose over 32 matches, by about 0.9 points a match. A straight line through all 32 runs from -16.1 at the first to +11.2 at the last. Of 10,000 shuffled orders of the same 32 results, 21 were as steep."
                    "unavailable: a match's value is not a number" ]

              List.map said (together inputs) = expected)
          [ inputOf hornets; measured "points scored" (withValue 3 nan (scoredBy "Hornets")) ]
          [ inputOf hornets; measured "points scored" (scoredBy "Hornets") ]

      Verify.check "a measure that never varies has no direction and moves no other measure's count"
          (fun (inputs: Intelligence.TrendInput list) ->
              let expected =
                  [ "Scoring margin for Hornets rose over 32 matches, by about 0.9 points a match. A straight line through all 32 runs from -16.1 at the first to +11.2 at the last. Of 10,000 shuffled orders of the same 32 matches, 21 moved one of the 2 measures as far."
                    "nothing: games played: a straight line through 32 matches moves 0.0 points from first to last" ]

              List.map said (together inputs) = expected)
          [ inputOf hornets; measured "games played" (figuresOf "played" (fun _ _ -> 1) "Hornets") ]
          [ inputOf hornets; measured "points scored" (scoredBy "Hornets") ]

      Verify.check "seven matches or fewer have every order tried: five that climb every match clear 1 in 60 with only the mirror order as steep"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              paragraphOf (Trend.direction (shortRule 60) (inputOf run)) = "Scoring margin for Hornets rose over 5 matches, by about 1.0 points a match. A straight line through all 5 runs from +0.0 at the first to +4.0 at the last. Of all 120 orders of the same 5 results, 2 were as steep, the order played among them.")
          (climbing 0.0 5)
          (withValue 4 0.5 (climbing 0.0 5))

      Verify.check "when every order is tried the order played is one of them, not added on top: 2 of 120"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              match Trend.direction (shortRule 60) (inputOf run) with
              | Intelligence.Found f -> Intelligence.valueOf (List.head (snd (Intelligence.evidenceOf f).Facts)) = 2.0 / 120.0
              | _ -> false)
          (climbing 0.0 5)
          (climbing 0.0 12)

      Verify.check "seven matches have all 5,040 orders tried and eight are a sample"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              (paragraphOf (Trend.direction (shortRule 60) (inputOf run))).Contains "Of all 5,040 orders of the same 7 results, 2 were as steep, the order played among them")
          (climbing 0.0 7)
          (climbing 0.0 8)

      Verify.check "eight matches are a sample of 10,000 shuffled orders, and the order played is not said to be among them"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              let text = paragraphOf (Trend.direction (shortRule 60) (inputOf run))

              text.Contains "Of 10,000 shuffled orders of the same 8 results, none was as steep"
              && not (text.Contains "the order played among them"))
          (climbing 0.0 8)
          (climbing 0.0 7)

      Verify.check "every order is tried once: one swapped pair in six matches leaves 12 of 720 as steep, which is exactly 1 in 60 and passes"
          (fun (run: Intelligence.Subject * (Intelligence.Subject * Intelligence.Datum) list) ->
              (paragraphOf (Trend.direction (shortRule 60) (inputOf run))).Contains "Of all 720 orders of the same 6 results, 12 were as steep, the order played among them")
          (withValue 4 5.0 (withValue 5 4.0 (climbing 0.0 6)))
          (withValue 2 3.0 (withValue 3 2.0 (withValue 4 5.0 (withValue 5 4.0 (climbing 0.0 6)))))

      Verify.check "over five matches a climb that clears 1 in 60 alone does not clear it beside a second measure that other orders line up as well"
          (fun (inputs: Intelligence.TrendInput list) ->
              let expected =
                  [ "nothing: scoring margin: the line moves 4.0 points over 5 matches, and 4 of all 120 orders move one of the 2 measures as far"
                    "nothing: points scored: the line moves 3.6 points over 5 matches, and 16 of all 120 orders move one of the 2 measures as far" ]

              (Trend.directions (inputs |> List.map (fun i -> shortRule 60, i)) |> List.map said) = expected)
          [ inputOf (climbing 0.0 5); measured "points scored" (withValue 0 1.0 (withValue 1 0.0 (climbing 0.0 5))) ]
          [ inputOf (climbing 0.0 5) ] ]

// Player analyses (the player plan's step 5). Every player and every match here is made up; no real player's numbers are in this file.
let private playerIntel () : Verify.Sealed list =
    let readAt = "2026-12-30T12:00:00Z"

    let who =
        Option.get (Intelligence.subject Intelligence.Player "Made Up" Intelligence.ByProviderId { Provider = "bsd"; Id = "9001" } [])

    /// A made-up league match: 90 minutes from the start in midfield, one shot, and the same of everything else.
    let made (i: int) : PlayerIntel.Row =
        { Event = 1000 + i
          Day = sprintf "2026-%02d-%02dT15:00:00Z" (8 + i / 28) (1 + i % 28)
          Competition = "epl"
          Kind = PlayerIntel.League
          ReadAt = readAt
          Minutes = Some 90.0
          Started = Some true
          Position = Some PlayerIntel.Midfielder
          Shots = Some 1.0
          OnTarget = Some 0.0
          Xg = Some 0.0
          Goals = Some 0.0
          Assists = Some 0.0
          Passes = Some 40.0
          Tackles = Some 2.0
          Interceptions = Some 1.0
          DuelsWon = Some 3.0
          DuelsLost = Some 3.0
          Yellow = Some 0.0
          Red = Some 0.0
          OpponentPoints = None
          SendingOff = None }

    /// The same match with every count in step with the minutes played, so only the minutes differ.
    let scaled (i: int) (minutes: float) : PlayerIntel.Row =
        { made i with
            Minutes = Some minutes
            Passes = Some(40.0 * minutes / 90.0)
            Tackles = Some(2.0 * minutes / 90.0)
            Interceptions = Some(minutes / 90.0)
            DuelsWon = Some(3.0 * minutes / 90.0)
            DuelsLost = Some(3.0 * minutes / 90.0) }

    let withShots (per: int -> float) (count: int) : PlayerIntel.Row list =
        [ for i in 0 .. count - 1 -> { made i with Shots = Some(per i) } ]

    /// One shot a match for 15 matches, then five a match for five.
    let jump = withShots (fun i -> if i >= 15 then 5.0 else 1.0) 20

    /// The same 20 matches with the five-shot matches dealt through the season.
    let spread = withShots (fun i -> if List.contains i [ 0; 4; 8; 12; 19 ] then 5.0 else 1.0) 20

    let climb (count: int) = withShots float count
    let climbFromOne = withShots (fun i -> float (i + 1)) 12

    /// The same twelve shot counts with no direction: lowest, highest, next lowest, next highest.
    let interleaved = withShots (fun i -> if i % 2 = 0 then float (i / 2) else float (11 - (i - 1) / 2)) 12

    /// A starter for 15 matches who is on the bench, unused, for the last five.
    let benched =
        [ for i in 0 .. 19 ->
              if i >= 15 then
                  { made i with
                      Minutes = Some 0.0
                      Started = Some false
                      Position = None
                      Shots = Some 0.0
                      Passes = Some 0.0
                      Tackles = Some 0.0
                      Interceptions = Some 0.0
                      DuelsWon = Some 0.0
                      DuelsLost = Some 0.0 }
              else
                  made i ]

    /// A modest rise in shots over the last five: 77 of the 15,504 arrangements go as far, so alone it clears 1 in 60.
    let crowdAlone =
        let shots = [| 1.0; 2.0; 1.0; 0.0; 2.0; 1.0; 1.0; 2.0; 0.0; 1.0; 2.0; 1.0; 1.0; 0.0; 2.0; 2.0; 3.0; 2.0; 2.0; 3.0 |]
        withShots (fun i -> shots.[i]) 20

    /// The same shots with four more figures that differ from match to match.
    let crowd =
        crowdAlone
        |> List.mapi (fun i r ->
            { r with
                Tackles = Some(float (i * 3 % 5))
                Interceptions = Some(float ((i * 5 + 2) % 4))
                Passes = Some(float (30 + i * 7 % 23))
                DuelsWon = Some(float (1 + i * 11 % 6)) })

    /// Passes that swing by tens from match to match, in no order.
    let swing (rows: PlayerIntel.Row list) = rows |> List.mapi (fun i r -> { r with Passes = Some(float (20 + i * 37 % 41)) })

    let alone (rows: PlayerIntel.Row list) : PlayerIntel.Input =
        { Player = who
          Rows = rows
          League = ""
          Others = []
          Shots = []
          Context = None }

    let archive: Intelligence.SourceRef =
        { Provider = "field_archive"
          From = "/archive/sport/soccer"
          Field = ""
          FetchedAt = readAt }

    /// The same rows with a named source for what the caller adds: opponents' points and sendings-off.
    let known (rows: PlayerIntel.Row list) : PlayerIntel.Input = { alone rows with Context = Some archive }

    /// `count` other players with `matches` matches each: `shots` a match, and one more every third.
    let pool (count: int) (shots: float) (position: PlayerIntel.Position) (matches: int) (firstId: int) : (string * PlayerIntel.Row list) list =
        [ for q in 0 .. count - 1 ->
              string (firstId + q),
              [ for i in 0 .. matches - 1 ->
                    { made i with
                        Shots = Some(shots + (if (q + i) % 3 = 0 then 1.0 else 0.0))
                        Position = Some position } ] ]

    let mids (count: int) (shots: float) = pool count shots PlayerIntel.Midfielder 10 100

    /// Ten league matches of five or six shots.
    let mine = withShots (fun i -> 5.0 + float (i % 2)) 10

    /// Ten league matches shooting as the pool does.
    let level = withShots (fun i -> 1.0 + (if i % 3 = 0 then 1.0 else 0.0)) 10

    let league (rows: PlayerIntel.Row list) (others: (string * PlayerIntel.Row list) list) : PlayerIntel.Input =
        { alone rows with
            League = "epl"
            Others = others }

    let said (e: PlayerIntel.Entry) =
        match e.Outcome with
        | Intelligence.Found f -> Intelligence.paragraph f
        | Intelligence.NothingNotable why -> "nothing: " + why
        | Intelligence.Insufficient(have, need) -> sprintf "insufficient: %d of %d %s" have need e.Lacking
        | Intelligence.Unavailable what -> "unavailable: " + what
        | Intelligence.NotApplicable why -> "not applicable: " + why

    let entryOf (analysis: PlayerIntel.Analysis) (figure: string) (input: PlayerIntel.Input) =
        (PlayerIntel.read input).Entries |> List.find (fun e -> e.Analysis = analysis && e.Figure = figure)

    let change (figure: string) (input: PlayerIntel.Input) = said (entryOf PlayerIntel.LastFive figure input)
    let trendOf (figure: string) (input: PlayerIntel.Input) = said (entryOf PlayerIntel.Direction figure input)
    let against (input: PlayerIntel.Input) = said (entryOf PlayerIntel.Against "shot" input)

    let limitsOf (e: PlayerIntel.Entry) =
        match e.Outcome with
        | Intelligence.Found f -> (Intelligence.evidenceOf f).Limits
        | _ -> []

    let rose = "Made Up's shots per 90 minutes rose over the last 5 matches. In the last 5 matches: 5.0 shots per 90 minutes (25 in 450 minutes). In the 15 matches before: 1.0 shots per 90 minutes (15 in 1,350 minutes). Of all 15,504 ways to choose 5 of the 20 matches, only the one that happened moves the figure as far. Not tested: the opponents in those matches were weaker or stronger. Ruled out: a different position on the pitch. Most minutes were played as a midfielder in the last 5 matches and in the 15 matches before. Not tested: a sending-off changed one of the matches. Ruled out: too few minutes to go on. 450 minutes were played in the last 5 matches and 1,350 in the 15 matches before."

    let mapShots (other: int) : PlayerIntel.Shot list =
        [ { OfEvent = 1019; Minute = 12; Added = 0; Worth = Some 0.31; Target = true; Scored = true }
          { OfEvent = 1019; Minute = 45; Added = 2; Worth = None; Target = false; Scored = false }
          { OfEvent = other; Minute = 80; Added = 0; Worth = Some 0.5; Target = true; Scored = false } ]

    let oneRow (shot: string) =
        sprintf """{"player":{"id":9001,"name":"Made Up"},"rows":[{"event_id":1,"event_date":"2026-08-01T15:00:00Z","competition":"epl","written_at":"2026-12-30T12:00:00Z","minutes":90,"start":1,"position":"M","shot":%s,"goal":0}]}""" shot

    [ Verify.check "shots that jump in the last five of 20 matches become the paragraph about the change, with what was and was not ruled out"
          (fun (rows: PlayerIntel.Row list) -> change "shot" (alone rows) = rose)
          jump
          spread

      Verify.check "a gap that every arrangement of the same matches reaches is not said, and the count is given"
          (fun (rows: PlayerIntel.Row list) ->
              change "shot" (alone rows) = "nothing: shots per 90 minutes: 1.8 shots per 90 minutes (9 in 450 minutes) in the last 5 matches and 2.1 shots per 90 minutes (31 in 1,350 minutes) in the 15 matches before. Of all 15,504 ways to choose 5 of the 20 matches, 15,504 move the figure as far, the one that happened among them")
          spread
          jump

      Verify.check "eight matches are too few for a change whatever the numbers, and the answer says so"
          (fun (rows: PlayerIntel.Row list) -> change "shot" (alone rows) = "insufficient: 8 of 9 matches")
          (List.skip 12 jump)
          (List.skip 11 jump)

      Verify.check "nine matches can pass: of the 126 ways to choose five, only the one that happened"
          (fun (rows: PlayerIntel.Row list) ->
              (change "shot" (alone rows)).Contains "Of all 126 ways to choose 5 of the 9 matches, only the one that happened moves the figure as far")
          (List.skip 11 jump)
          (List.skip 11 spread)

      Verify.check "a rise that clears 1 in 60 on its own does not clear it when four more figures of the same matches are checked with it"
          (fun (rows: PlayerIntel.Row list) ->
              change "shot" (alone rows) = "nothing: shots per 90 minutes: 2.4 shots per 90 minutes (12 in 450 minutes) in the last 5 matches and 1.1 shots per 90 minutes (17 in 1,350 minutes) in the 15 matches before. Of all 15,504 ways to choose 5 of the 20 matches, 269 move one of the 5 figures as far, the one that happened among them")
          crowd
          crowdAlone

      Verify.check "on its own the same rise is said, with 77 of the 15,504 arrangements going as far"
          (fun (rows: PlayerIntel.Row list) ->
              (change "shot" (alone rows)).Contains "Of all 15,504 ways to choose 5 of the 20 matches, 77 move the figure as far, the one that happened among them. Not tested")
          crowdAlone
          crowd

      Verify.check "each figure is weighed in units of its own spread: a jump in shots is still said while passes swing by more in raw count"
          (fun (rows: PlayerIntel.Row list) ->
              (change "shot" (alone rows)).Contains "only the one that happened moves one of the 2 figures as far")
          (swing jump)
          (swing spread)

      Verify.check "a finding carries its limits and says how many figures were checked together"
          (fun (rows: PlayerIntel.Row list) ->
              let expected =
                  [ "The last 5 matches against the ones before; it does not say when the change came or why"
                    "A change that more than 1 arrangement of the same matches in 60 would match is not reported"
                    "2 figures of the same matches were checked together, and the bar is for all of them at once"
                    "The arrangements treat matches as interchangeable, so a run of weak opponents is not chance; that is for the evidence test"
                    "A match the player was not in the squad for has no row, so it is not one of the matches counted" ]

              limitsOf (entryOf PlayerIntel.LastFive "shot" (alone rows)) = expected)
          (swing jump)
          jump

      Verify.check "a preseason match and a match with no competition marked change no claim, and both are listed as left out"
          (fun (extra: PlayerIntel.Row list) ->
              let plain = PlayerIntel.read (alone jump)
              let withExtra = PlayerIntel.read (alone (jump @ extra))

              let leftOut =
                  [ "1 preseason or friendly match left out: only league, cup and playoff matches count"
                    "1 match with no competition marked left out, not guessed: event 1021" ]

              List.map said withExtra.Entries = List.map said plain.Entries && withExtra.LeftOut = leftOut)
          [ { made 20 with Kind = PlayerIntel.Preseason; Competition = "friendly"; Shots = Some 9.0; Minutes = Some 10.0 }
            { made 21 with Kind = PlayerIntel.Unmarked; Competition = ""; Shots = Some 9.0 } ]
          [ { made 20 with Shots = Some 9.0; Minutes = Some 10.0 }; { made 21 with Shots = Some 9.0 } ]

      Verify.check "a value that was not recorded is left out of the figure, not counted as 0, and the limits say in how many matches"
          (fun (rows: PlayerIntel.Row list) ->
              let e = entryOf PlayerIntel.LastFive "shot" (alone rows)

              (said e).Contains "In the 15 matches before: 1.0 shots per 90 minutes (13 in 1,170 minutes)"
              && List.last (limitsOf e) = "Not recorded in 2 of the 20 matches; those are left out of this figure")
          (jump |> List.mapi (fun i r -> if i = 2 || i = 3 then { r with Shots = None } else r))
          (jump |> List.mapi (fun i r -> if i = 2 || i = 3 then { r with Shots = Some 0.0 } else r))

      Verify.check "a starter left on the bench: minutes and starts fell, and a figure per 90 minutes has nothing to count from"
          (fun (rows: PlayerIntel.Row list) ->
              let input = alone rows

              (change "minutes" input).StartsWith "Made Up's minutes a match fell over the last 5 matches. In the last 5 matches: 0 minutes a match (0 in 5 matches). In the 15 matches before: 90 minutes a match (1,350 in 15 matches). Of all 15,504 ways to choose 5 of the 20 matches, only the one that happened moves one of the 2 figures as far."
              && (change "start" input).StartsWith "Made Up's share of matches started fell over the last 5 matches. In the last 5 matches: 0 of 5 matches started. In the 15 matches before: 15 of 15 matches started."
              && change "shot" input = "not applicable: shots per 90 minutes: nothing to count it from in the last 5 matches")
          benched
          jump

      Verify.check "opponents who took fewer points in the last five leave that explanation standing, with both averages"
          (fun (recent: float, earlier: float) ->
              (change "shot" (known (jump |> List.mapi (fun i r -> { r with OpponentPoints = Some(if i >= 15 then recent else earlier) })))).Contains "Still possible: the opponents in those matches were weaker or stronger. The opponents took 0.80 points a match in the last 5 matches and 1.90 in the 15 matches before.")
          (0.8, 1.9)
          (1.4, 1.4)

      Verify.check "opponents about as strong on both sides rule that explanation out"
          (fun (recent: float, earlier: float) ->
              (change "shot" (known (jump |> List.mapi (fun i r -> { r with OpponentPoints = Some(if i >= 15 then recent else earlier) })))).Contains "Ruled out: the opponents in those matches were weaker or stronger. The opponents took 1.40 points a match in the last 5 matches and 1.40 in the 15 matches before.")
          (1.4, 1.4)
          (0.8, 1.9)

      Verify.check "a quarter of a point a match is where opponents stop counting as alike: 0.3 apart stays possible, 0.2 apart is ruled out"
          (fun (recent: float, earlier: float) ->
              (change "shot" (known (jump |> List.mapi (fun i r -> { r with OpponentPoints = Some(if i >= 15 then recent else earlier) })))).Contains "Still possible: the opponents in those matches were weaker or stronger. The opponents took 1.20 points a match in the last 5 matches and 1.50 in the 15 matches before.")
          (1.2, 1.5)
          (1.3, 1.5)

      Verify.check "one opponent's points missing leaves that explanation not tested, not ruled out on the rest"
          (fun (missing: int) ->
              (change "shot" (known (jump |> List.mapi (fun i r -> { r with OpponentPoints = (if i = missing then None else Some 1.4) })))).Contains "Not tested: the opponents in those matches were weaker or stronger.")
          3
          -1

      Verify.check "most minutes in another position over the last five leave a change of role standing, and the position figure says it moved"
          (fun (rows: PlayerIntel.Row list) ->
              let input = alone rows

              (change "shot" input).Contains "Still possible: a different position on the pitch. Most minutes were played as a forward in the last 5 matches and as a midfielder in the 15 matches before."
              && (change "position" input).StartsWith "Made Up's position moved forward over the last 5 matches. In the last 5 matches: an average place of 3.0 on a line where defence is 1, midfield 2 and attack 3 (5 matches).")
          (jump |> List.mapi (fun i r -> if i >= 15 then { r with Position = Some PlayerIntel.Forward } else r))
          jump

      Verify.check "the player's own red card leaves a sending-off standing and names the match"
          (fun (rows: PlayerIntel.Row list) ->
              (change "shot" (alone rows)).Contains "Still possible: a sending-off changed one of the matches. A player was sent off in 1 of the 20 matches: 2026-08-18.")
          (jump |> List.mapi (fun i r -> if i = 17 then { r with Red = Some 1.0 } else r))
          jump

      Verify.check "a sending-off is ruled out only when every match is known to have had none"
          (fun (unknownAt: int) ->
              (change "shot" (known (jump |> List.mapi (fun i r -> { r with SendingOff = (if i = unknownAt then None else Some false) })))).Contains "Ruled out: a sending-off changed one of the matches. No player was sent off in any of the 20 matches.")
          -1
          3

      Verify.check "a sending-off the caller knows of in any one match leaves it standing"
          (fun (at: int) ->
              (change "shot" (known (jump |> List.mapi (fun i r -> { r with SendingOff = Some(i = at) })))).Contains "Still possible: a sending-off changed one of the matches. A player was sent off in 1 of the 20 matches: 2026-08-04.")
          3
          -1

      Verify.check "under 90 minutes on one side leaves too few minutes standing beside the claim"
          (fun (rows: PlayerIntel.Row list) ->
              let told = change "shot" (alone rows)

              told.StartsWith "Made Up's shots per 90 minutes rose over the last 5 matches. In the last 5 matches: 6.0 shots per 90 minutes (5 in 75 minutes)."
              && told.Contains "Still possible: too few minutes to go on. 75 minutes were played in the last 5 matches and 1,350 in the 15 matches before.")
          [ for i in 0 .. 19 -> if i >= 15 then { scaled i 15.0 with Shots = Some 1.0; Started = Some false } else made i ]
          jump

      Verify.check "shots that climb across 12 matches become the paragraph about their direction"
          (fun (rows: PlayerIntel.Row list) ->
              trendOf "shot" (alone rows) = "Made Up's shots per 90 minutes rose across the 12 matches. In the first 6 matches: 3.5 shots per 90 minutes (21 in 540 minutes). In the last 6 matches: 9.5 shots per 90 minutes (57 in 540 minutes). Of 10,000 orders of the 12 matches, drawn from a fixed start, none moves the figure as far. Not tested: the opponents in those matches were weaker or stronger. Ruled out: a different position on the pitch. Most minutes were played as a midfielder in the last 6 matches and in the first 6 matches. Not tested: a sending-off changed one of the matches. Ruled out: too few minutes to go on. 540 minutes were played in the last 6 matches and 540 in the first 6 matches.")
          climbFromOne
          interleaved

      Verify.check "the same shot counts with no direction are left to chance, and the count is given"
          (fun (rows: PlayerIntel.Row list) ->
              trendOf "shot" (alone rows) = "nothing: shots per 90 minutes: 5.5 shots per 90 minutes (33 in 540 minutes) in the first 6 matches and 5.5 shots per 90 minutes (33 in 540 minutes) in the last 6 matches. Of 10,000 orders of the 12 matches, drawn from a fixed start, 7,079 move the figure as far")
          interleaved
          climbFromOne

      Verify.check "four matches are too few for a direction, and the answer says so"
          (fun (rows: PlayerIntel.Row list) -> trendOf "shot" (alone rows) = "insufficient: 4 of 5 matches")
          (climb 4)
          (climb 5)

      Verify.check "five matches that climb every match pass, with the order played and its mirror the only two of 120 as steep"
          (fun (rows: PlayerIntel.Row list) ->
              (trendOf "shot" (alone rows)).Contains "Of all 120 orders of the 5 matches, 2 move the figure as far, the one that happened among them")
          (climb 5)
          (climb 12)

      Verify.check "a figure per 90 minutes counts the minutes: shots that rise only as fast as the minutes have no direction"
          (fun (rows: PlayerIntel.Row list) -> trendOf "shot" (alone rows) = "nothing: shots per 90 minutes: no match differs from the others")
          [ for i in 0 .. 11 -> { scaled i (7.5 * float (i + 1)) with Shots = Some(float (i + 1)) } ]
          climbFromOne

      Verify.check "a midfielder who shoots far more than the league's other midfielders stands above them, and the paragraph says how many"
          (fun (rows: PlayerIntel.Row list) ->
              against (league rows (mids 12 1.0)) = "Made Up stands above the other midfielders in the league on shots per 90 minutes. Made Up: 5.5 shots per 90 minutes (55 in 900 minutes). The 12 other midfielders with 450 minutes or more: 1.3 shots per 90 minutes (160 in 10,800 minutes). Above 12 and below 0 of the 12 the figure can be counted for. Of 20,000 ways to deal 10 of the 130 player-matches to one player, drawn from a fixed start, none moves the figure as far. Not tested: the team's strength rather than the player's own play. Ruled out: too few minutes to go on. Made Up played 900 minutes in the league, and each of those compared played 450 or more.")
          mine
          level

      Verify.check "a gap that dealing the same matches out between players reaches is not said, and the count is given"
          (fun (rows: PlayerIntel.Row list) ->
              against (league rows (mids 12 1.0)) = "nothing: shots per 90 minutes: 1.4 shots per 90 minutes (14 in 900 minutes) against 1.3 shots per 90 minutes (160 in 10,800 minutes) for the 12 other midfielders. Of 20,000 ways to deal 10 of the 130 player-matches to one player, drawn from a fixed start, 14,592 move the figure as far")
          level
          mine

      Verify.check "a player far under the others stands below them"
          (fun (rows: PlayerIntel.Row list) ->
              (against (league rows (mids 12 5.0))).StartsWith "Made Up stands below the other midfielders in the league on shots per 90 minutes. Made Up: 0.0 shots per 90 minutes (0 in 900 minutes).")
          (withShots (fun _ -> 0.0) 10)
          mine

      Verify.check "only the same position is compared with: 30 defenders who never shoot do not lift a midfielder above the midfielders"
          (fun (position: PlayerIntel.Position) ->
              against (league mine (mids 12 5.0 @ pool 30 0.0 position 10 600)) = "nothing: shots per 90 minutes: 5.5 shots per 90 minutes (55 in 900 minutes) against 5.3 shots per 90 minutes (640 in 10,800 minutes) for the 12 other midfielders. Of 20,000 ways to deal 10 of the 130 player-matches to one player, drawn from a fixed start, 6,236 move the figure as far")
          PlayerIntel.Defender
          PlayerIntel.Midfielder

      Verify.check "under 450 league minutes there is no comparison, and the answer says it is minutes that are short"
          (fun (minutes: float) ->
              against (league (mine |> List.map (fun r -> { r with Minutes = Some minutes })) (mids 12 1.0)) = "insufficient: 400 of 450 minutes")
          40.0
          45.0

      Verify.check "fewer than ten others with the minutes are too few to compare with, and the answer says it is players that are short"
          (fun (count: int) -> against (league mine (mids count 1.0)) = "insufficient: 9 of 10 players")
          9
          10

      Verify.check "others under 450 minutes are not compared with"
          (fun (matches: int) ->
              List.head (limitsOf (entryOf PlayerIntel.Against "shot" (league mine (mids 10 1.0 @ pool 5 9.0 PlayerIntel.Midfielder matches 700)))) = "Compared with 10 other midfielders in the same league with 450 minutes or more")
          4
          5

      Verify.check "cup matches are no part of the league comparison, and its last match is the last league match"
          (fun (competition: string) ->
              let cups = [ for i in 10 .. 14 -> { made i with Competition = competition; Kind = PlayerIntel.kindOfCompetition competition; Shots = Some 9.0 } ]
              let e = entryOf PlayerIntel.Against "shot" (league (mine @ cups) (mids 12 1.0))
              e.Matches = 10 && e.LastMatch = Some "2026-08-10")
          "ucl"
          "epl"

      Verify.check "the player's own rows among the others are not compared with"
          (fun (id: string) ->
              List.head (limitsOf (entryOf PlayerIntel.Against "shot" (league mine (mids 12 1.0 @ [ id, mine ])))) = "Compared with 12 other midfielders in the same league with 450 minutes or more")
          "9001"
          "9002"

      Verify.check "the last match the player came on in is told from its row, with the shots of that match's shot map and no other's"
          (fun (other: int) ->
              let e = entryOf PlayerIntel.InOneMatch "" { alone jump with Shots = mapShots other }

              said e = "Made Up played 90 minutes on 2026-08-20. 90 minutes, from the start, as a midfielder. 5 shots, 0 on target. 0.00 expected goals. 0 goals. 0 assists. 40 passes. 2 tackles. 1 interception. 3 of 6 duels won. 0 yellow cards. A shot at 12', worth 0.31 expected goals: a goal. A shot at 45+2': not on target."
              && limitsOf e = [ "Read off one match's row; it says nothing about any other match"; "The shot map lists 2 and the row counts 5" ])
          1018
          1019

      Verify.check "a player who did not come on gets no account of the match"
          (fun (minutes: float) ->
              PlayerIntel.oneMatch who { made 0 with Minutes = Some minutes } [] = Intelligence.NotApplicable "the player did not come on in this match")
          0.0
          1.0

      Verify.check "a measure that was not recorded is not stated in the account, and never written as 0"
          (fun (row: PlayerIntel.Row) ->
              match PlayerIntel.oneMatch who row [] with
              | Intelligence.Found f ->
                  Intelligence.paragraph f = "Made Up played 90 minutes on 2026-08-20. 90 minutes, from the start, as a midfielder. 0.00 expected goals. 0 goals. 0 assists. 2 tackles. 1 interception. 3 of 6 duels won. 0 yellow cards."
                  && (Intelligence.evidenceOf f).Limits = [ "Read off one match's row; it says nothing about any other match"; "Not recorded for this match, so not stated: shots, shots on target, passes" ]
              | _ -> false)
          { made 19 with Shots = None; OnTarget = None; Passes = None }
          { made 19 with Shots = Some 0.0; OnTarget = Some 0.0; Passes = Some 0.0 }

      Verify.check "shots the row counts with none supplied from the match's shot map are said to be missing, and the account does not pass for the whole match"
          (fun (shots: float) ->
              match PlayerIntel.oneMatch who { made 19 with Shots = Some shots } [] with
              | Intelligence.Found f ->
                  (Intelligence.evidenceOf f).Limits = [ "Read off one match's row; it says nothing about any other match"; "The row counts 3 shots and none was supplied from this match's shot map" ]
              | _ -> false)
          3.0
          0.0

      Verify.check "minutes that were not recorded make the account unavailable"
          (fun (minutes: float option) ->
              PlayerIntel.oneMatch who { made 0 with Minutes = minutes } [] = Intelligence.Unavailable "the minutes are not recorded for this match")
          None
          (Some 90.0)

      Verify.check "the account is of the last match the player came on in, not a later one spent on the bench"
          (fun (rows: PlayerIntel.Row list) -> (entryOf PlayerIntel.InOneMatch "" (alone rows)).LastMatch = Some "2026-08-15")
          benched
          jump

      Verify.check "the same match twice makes every answer unavailable, not one match longer"
          (fun (rows: PlayerIntel.Row list) -> change "shot" (alone rows) = "unavailable: the same match is in the rows twice")
          (jump @ [ made 3 ])
          jump

      Verify.check "rows are read in the order the matches were played, whatever order they arrive in"
          (fun (rows: PlayerIntel.Row list) -> change "shot" (alone rows) = rose)
          (List.rev jump)
          (List.rev spread)

      Verify.check "every answer carries how many matches it rests on and the day of the last one"
          (fun (rows: PlayerIntel.Row list) ->
              let e = entryOf PlayerIntel.LastFive "shot" (alone rows)
              e.Matches = 20 && e.LastMatch = Some "2026-08-20")
          jump
          (List.take 12 jump)

      Verify.check "the figures are fixed: 13 for the change, and the ten counted per minute or per duel for the direction and the comparison"
          (fun (rows: PlayerIntel.Row list) ->
              PlayerIntel.figureKeys = [ "minutes"; "start"; "position"; "shot"; "on_target"; "xg"; "goal"; "assist"; "pass"; "tackle"; "interception"; "card"; "duel" ]
              && ((PlayerIntel.read (alone rows)).Entries |> List.countBy (fun e -> e.Analysis)) = [ PlayerIntel.LastFive, 13; PlayerIntel.Direction, 10; PlayerIntel.Against, 10; PlayerIntel.InOneMatch, 1 ])
          jump
          (jump @ [ made 3 ])

      Verify.check "a competition the relay stores no player rows for is unmarked, never guessed to be a league"
          (fun (key: string) -> PlayerIntel.kindOfCompetition key = PlayerIntel.Unmarked)
          "club-friendlies"
          "epl"

      Verify.check "the eleven stored competitions are seven leagues and four cups"
          (fun (keys: string list) ->
              List.map PlayerIntel.kindOfCompetition keys = (List.replicate 7 PlayerIntel.League @ List.replicate 4 PlayerIntel.Cup))
          [ "epl"; "mls"; "eflchamp"; "laliga"; "seriea"; "bundesliga"; "ligue1"; "eflcup"; "ucl"; "europa"; "conference" ]
          [ "epl"; "mls"; "eflchamp"; "laliga"; "seriea"; "bundesliga"; "ligue1"; "eflcup"; "ucl"; "europa"; "world-cup" ]

      Verify.check "the caller's word for a match decides its kind, and a word that is none of the five is unmarked, never guessed"
          (fun (words: string list) ->
              let kindOf (word: string) =
                  let json =
                      sprintf
                          """{"player":{"id":9001,"name":"Made Up"},"rows":[{"event_id":1,"event_date":"2026-08-01T15:00:00Z","competition":"epl","kind":"%s","written_at":"2026-12-30T12:00:00Z","minutes":90}]}"""
                          word

                  match PlayerIntel.inputOf json with
                  | Ok input -> input.Rows |> List.map (fun r -> r.Kind)
                  | Error _ -> []

              List.map kindOf words = [ [ PlayerIntel.League ]; [ PlayerIntel.Cup ]; [ PlayerIntel.Playoff ]; [ PlayerIntel.Preseason ]; [ PlayerIntel.Friendly ]; [ PlayerIntel.Unmarked ] ])
          [ "league"; "cup"; "playoff"; "preseason"; "friendly"; "testimonial" ]
          [ "league"; "cup"; "playoff"; "preseason"; "friendly"; "league" ]

      Verify.check "in the input a null is not recorded and a 0 is a count of none"
          (fun (shot: string) ->
              match PlayerIntel.inputOf (oneRow shot) with
              | Ok input ->
                  (match input.Rows with
                   | [ r ] ->
                       r.Shots = None
                       && r.Goals = Some 0.0
                       && r.Passes = None
                       && r.Started = Some true
                       && r.Kind = PlayerIntel.League
                       && r.Position = Some PlayerIntel.Midfielder
                   | _ -> false)
              | Error _ -> false)
          "null"
          "0"

      Verify.check "opponents' points with no source named for them are refused"
          (fun (json: string) ->
              PlayerIntel.inputOf json = Error "the rows carry opponents' points or sendings-off, and the input names no source for them")
          """{"player":{"id":9001,"name":"Made Up"},"rows":[{"event_id":1,"event_date":"2026-08-01T15:00:00Z","written_at":"2026-12-30T12:00:00Z","opponent_points":1.4}]}"""
          """{"player":{"id":9001,"name":"Made Up"},"context":{"provider":"field_archive","from":"/archive/sport/soccer","fetched_at":"2026-12-30T12:00:00Z"},"rows":[{"event_id":1,"event_date":"2026-08-01T15:00:00Z","written_at":"2026-12-30T12:00:00Z","opponent_points":1.4}]}"""

      Verify.check "the record is JSON that names the rules it was made under, and a refusal is an error, not an empty record"
          (fun (json: string) ->
              let text = PlayerIntel.recordJson json

              text.Contains "\"one_in\": 60"
              && text.Contains "\"latest\": 5"
              && text.Contains "\"outcome\": \"insufficient\""
              && not (text.Contains "\"error\""))
          (oneRow "1")
          """{"player":""" ]

// The beat notebook reads final margins only, so its two close-game notes say nothing about how a game finished (owner, 2026-12-30:
// "Late-game leaks" is "Close losses" and "Close-game nerve" is "Close wins").
let private closeNoteRows () : Verify.Sealed list =
    let seen: Intelligence.SourceRef =
        { Provider = "d1"; From = "/archive/games"; Field = "home_score"; FetchedAt = "2026-12-26T05:00:00Z" }

    let game (id: string) (day: string) (hs: int) (aws: int) : ArchiveBrief.ArchivedGame =
        { Id = id; Sport = "soccer"; League = "EPL"; Date = day; Home = "Arsenal"; Away = "Chelsea"
          HomeScore = hs; AwayScore = aws; DramaPeak = None; ImpliedHomeWinProb = None; ClosingSpread = None
          HomeLinescores = []; AwayLinescores = []; PriorBrief = None; Seen = seen }

    let record (hs: int) (aws: int) =
        [ for i in 1..5 -> game (sprintf "p%d" i) (sprintf "2026-12-0%d" i) hs aws ]

    // What is said after a close loss, a close win, a one-sided win and a draw.
    let notes (priors: ArchiveBrief.ArchivedGame list) =
        [ 0, 1; 1, 0; 4, 0; 1, 1 ]
        |> List.map (fun (hs, aws) ->
            ArchiveBrief.beatNotebook "Arsenal" (game "tonight" "2026-12-26" hs aws) priors
            |> List.map (fun t -> t.Topic, t.Summary))

    let broke = "Arsenal had been winning close games across the archive but did not win this one"
    let again = "Arsenal again failed to win a close game, extending an archived pattern"

    let winsSay =
        [ [ "Close wins", broke ]
          [ "Close wins", "Arsenal won another close game" ]
          [ "Close wins", "Arsenal has built a habit of winning close games across the archive" ]
          [ "Close wins", broke ] ]

    let lossesSay =
        [ [ "Close losses", again ]
          [ "Close losses", "Arsenal had been losing close games across the archive before winning this one" ]
          [ "Close losses", "Close games have repeatedly gone against Arsenal in the archive" ]
          [ "Close losses", again ] ]

    [ Verify.check "a record of close wins is written as close wins, never as how a game finished, and a draw is not called a loss"
          (fun (priors: ArchiveBrief.ArchivedGame list) -> notes priors = winsSay)
          (record 2 1)
          (record 1 2)
      Verify.check "a record of close losses is written as close losses, never as how a game finished, and a draw is not called a loss"
          (fun (priors: ArchiveBrief.ArchivedGame list) -> notes priors = lossesSay)
          (record 1 2)
          (record 2 1) ]

let archiveBrief () : Verify.Sealed list =
    let seen (at: string) : Intelligence.SourceRef =
        { Provider = "field_archive"
          From = "D1 regular_season_games"
          Field = "archive_row"
          FetchedAt = at }

    let mkGame (id: string) (date: string) (home: string) (away: string) (hs: int) (as_: int) (drama: float option) (prob: float option) (cb: ArchiveBrief.PriorCallback option) : ArchiveBrief.ArchivedGame =
        { Id = id
          Sport = "nba"
          League = "NBA"
          Date = date
          Home = home
          Away = away
          HomeScore = hs
          AwayScore = as_
          DramaPeak = drama
          ImpliedHomeWinProb = prob
          ClosingSpread = None
          HomeLinescores = [ 28; 26; 24; 27 ]
          AwayLinescores = [ 24; 25; 29; 24 ]
          PriorBrief = cb
          Seen = seen (date + "T05:00:00Z") }

    let peerPool =
        [ for i in 1 .. 12 do
            let day = sprintf "2026-11-%02d" i
            let hs = if i % 2 = 0 then 112 else 104
            let as_ = if i % 2 = 0 then 103 else 110
            mkGame (sprintf "nba_%d" i) day "Boston Celtics" "Miami Heat" hs as_ (Some(float (25 + i * 3))) (Some 0.60) None ]

    let highDramaGame =
        mkGame "nba_tonight" "2026-12-26" "Brooklyn Nets" "Boston Celtics" 109 107 (Some 88.0) (Some 0.30) None

    let quietGame =
        mkGame "nba_quiet" "2026-12-26" "Brooklyn Nets" "Boston Celtics" 102 108 (Some 22.0) (Some 0.52) None

    let levelGame: ArchiveBrief.ArchivedGame =
        { mkGame "EPL_2026-12-12_e401878742" "2026-12-12" "Man City" "Chelsea" 3 3 (Some 62.0) None None with
            Sport = "epl"
            League = "EPL"
            HomeLinescores = []
            AwayLinescores = []
            Seen = seen "2026-12-31T13:20:59Z" }

    let priorCb: ArchiveBrief.PriorCallback =
        { GameId = "nba_prev_meeting"
          Date = "2026-11-18"
          BriefType = "game_recap"
          Text = "Boston controlled the glass early and never let Brooklyn close within six. Tatum led with 31."
          Source = seen "2026-11-19T05:00:00Z" }

    let priorMeeting =
        mkGame "nba_prev_meeting" "2026-11-18" "Boston Celtics" "Brooklyn Nets" 115 103 (Some 34.0) (Some 0.72) (Some priorCb)

    // Home-strong, road-weak archive for Brooklyn so a road win breaks the thread.
    let homeRoadArchive =
        [ mkGame "b1" "2026-11-01" "Brooklyn Nets" "Orlando Magic" 114 102 (Some 30.0) None None
          mkGame "b2" "2026-11-05" "Brooklyn Nets" "Atlanta Hawks" 118 106 (Some 32.0) None None
          mkGame "b3" "2026-11-09" "Brooklyn Nets" "Chicago Bulls" 112 101 (Some 28.0) None None
          mkGame "b4" "2026-11-12" "Miami Heat" "Brooklyn Nets" 116 102 (Some 35.0) None None
          mkGame "b5" "2026-11-15" "New York Knicks" "Brooklyn Nets" 119 104 (Some 31.0) None None
          mkGame "b6" "2026-11-19" "Philadelphia 76ers" "Brooklyn Nets" 115 100 (Some 29.0) None None ]

    let roadBreakGame =
        mkGame "b_tonight" "2026-12-26" "Boston Celtics" "Brooklyn Nets" 105 111 (Some 78.0) (Some 0.71) None

    let fullBrief = ArchiveBrief.compose highDramaGame (priorMeeting :: peerPool) []

    let playerClauses =
        ArchiveBrief.nimblePlayerBrief "J. Gomes" "Aston Villa" 19 8 2 3 "23 August" false (seen "2026-12-26T06:00:00Z")

    [ Verify.check "archive outlier requires at least 10 archived peer games before concluding"
          (fun (pool: ArchiveBrief.ArchivedGame list) ->
              match ArchiveBrief.archiveOutlier highDramaGame pool with
              | Intelligence.Found f -> Intelligence.sampleOf f = 12 && Intelligence.standingOf f = Intelligence.Counted
              | _ -> false)
          peerPool
          (List.truncate 5 peerPool)

      Verify.check "rematch memory reverses home/away and attaches FIELD's stored prior brief callback"
          (fun (arch: ArchiveBrief.ArchivedGame list) ->
              let outcome, cb = ArchiveBrief.rematchMemory highDramaGame arch
              match outcome, cb with
              | Intelligence.Found _, Some prior -> prior.Date = "2026-11-18" && prior.Text.Contains "Boston controlled"
              | _ -> false)
          (priorMeeting :: peerPool)
          peerPool

      Verify.check "expectation delivery marks a market upset as Inferred with competing explanations"
          (fun (g: ArchiveBrief.ArchivedGame) ->
              match ArchiveBrief.expectationDelivery g peerPool with
              | Intelligence.Found f ->
                  match Intelligence.standingOf f with
                  | Intelligence.Open n -> n >= 1
                  | _ -> false
              | _ -> false)
          highDramaGame
          { highDramaGame with HomeScore = 95; AwayScore = 112 }

      Verify.check "expectation delivery spots a flat toss-up against the archived drama median"
          (fun (g: ArchiveBrief.ArchivedGame) ->
              match ArchiveBrief.expectationDelivery g peerPool with
              | Intelligence.Found f ->
                  match (Intelligence.evidenceOf f).Claim with
                  | Intelligence.Inferred(s, _, _, _) -> s.Contains "toss-up"
                  | _ -> false
              | _ -> false)
          quietGame
          { quietGame with DramaPeak = Some 60.0 }

      Verify.check "beat notebook flags a broken home/road pattern when a road-weak side wins away"
          (fun (g: ArchiveBrief.ArchivedGame) ->
              let threads = ArchiveBrief.beatNotebook "Brooklyn Nets" g homeRoadArchive
              threads
              |> List.exists (fun t ->
                  t.Topic = "Home and road split"
                  && t.Verdict = ArchiveBrief.Broken
                  && ArchiveBrief.verdictLabel t.Verdict = "Broken"))
          roadBreakGame
          { roadBreakGame with HomeScore = 115; AwayScore = 100 }

      yield! closeNoteRows ()

      Verify.check "story shape classifies a high-drama upset as LateHeist with a readable label"
          (fun (upset: bool) ->
              let s = ArchiveBrief.classifyShape highDramaGame false upset []
              s = ArchiveBrief.LateHeist && ArchiveBrief.shapeLabel s = "Late heist")
          true
          false

      // A level final score is nobody's hold (owner, 2026-12-31: a label for drawn matches). The match is real: Man City 3, Chelsea 3 on 2026-12-12 (archive row
      // EPL_2026-12-12_e401878742: id, day, sides, score and drama peak as GET /context/date/2026-12-12 served them on 2026-12-31; its price and period scores are left
      // out). The relay labelled it "Routine hold" that day, above its own lead "Man City and Chelsea finished level without an archived outlier to separate them."
      Verify.check "story shape calls a level final score a level finish, and the same game with a winner a routine hold"
          (fun (g: ArchiveBrief.ArchivedGame) ->
              let level = ArchiveBrief.classifyShape g false false []
              let decided = ArchiveBrief.classifyShape { g with HomeScore = g.HomeScore + 1 } false false []
              level = ArchiveBrief.LevelFinish
              && ArchiveBrief.shapeLabel level = "Level finish"
              && decided = ArchiveBrief.RoutineHold
              && ArchiveBrief.shapeLabel decided = "Routine hold")
          levelGame
          { levelGame with AwayScore = 2 }

      Verify.check "a level finish takes only the default's place: a draw that ends a habit of close wins is still a quiet crack"
          (fun (verdict: ArchiveBrief.ThreadVerdict) ->
              let thread: ArchiveBrief.BeatThread =
                  { Team = "Man City"
                    Topic = "Close wins"
                    Summary = "had been winning close games and did not win this one"
                    Verdict = verdict
                    Sample = 6
                    Window = "archive"
                    AsOf = "2026-12-12" }
              ArchiveBrief.classifyShape levelGame false false [ thread ] = ArchiveBrief.QuietCrack)
          ArchiveBrief.Broken
          ArchiveBrief.Confirmed

      Verify.check "composed traceable brief stays nimble under the numeral budget and attaches a click-for-claim receipt to every clause"
          (fun (b: ArchiveBrief.TraceableBrief) ->
              let totalNums = b.Clauses |> List.sumBy (fun c -> ArchiveBrief.countNumerals c.Text)
              let allHaveReceipts =
                  b.Clauses
                  |> List.forall (fun c ->
                      c.Id <> ""
                      && c.Receipt.MethodName <> ""
                      && c.Receipt.AsOf <> ""
                      && not (List.isEmpty c.Receipt.Facts)
                      && ArchiveBrief.roleLabel c.Role <> "")
              let hasCallback = b.Clauses |> List.exists (fun c -> c.Role = ArchiveBrief.Callback)
              let text = ArchiveBrief.paragraphText b
              b.Clauses.Length >= 2 && totalNums <= 3 && allHaveReceipts && hasCallback && text.Length > 20)
          fullBrief
          { fullBrief with Clauses = [] }

      Verify.check "traceableOfFinding turns an inferred finding into clickable clauses with its open caveat woven in"
          (fun (o: Intelligence.Outcome) ->
              match o with
              | Intelligence.Found f ->
                  let cs = ArchiveBrief.traceableOfFinding f
                  cs |> List.exists (fun c -> c.Role = ArchiveBrief.Lead)
                  && cs |> List.exists (fun c -> c.Role = ArchiveBrief.Caveat && c.Receipt.ClaimKind = ArchiveBrief.InferredClaim)
              | _ -> false)
          (ArchiveBrief.expectationDelivery highDramaGame peerPool)
          (Intelligence.NothingNotable "none")

      Verify.check "nimblePlayerBrief avoids ledger recitation while keeping full archive receipt facts"
          (fun (cs: ArchiveBrief.TraceableClause list) ->
              let totalNums = cs |> List.sumBy (fun c -> ArchiveBrief.countNumerals c.Text)
              cs.Length = 2
              && totalNums <= 2
              && cs.[0].Text.Contains "Discipline has been the recurring cost"
              && cs.[0].Receipt.Sample = 19)
          playerClauses
          (List.truncate 1 playerClauses)

      Verify.check "non-rematch team brief callback fills in when no head-to-head rematch exists"
          (fun (arch: ArchiveBrief.ArchivedGame list) ->
              let b = ArchiveBrief.compose highDramaGame arch []
              b.TeamCallbacks.Length = 1
              && b.TeamCallbacks.[0].Opponent = "Miami Heat"
              && b.Clauses |> List.exists (fun c -> c.Role = ArchiveBrief.Callback && c.Text.Contains "Miami Heat"))
          [ { peerPool.[0] with
                Date = "2026-12-22"
                PriorBrief =
                    Some
                        { GameId = "nba_1"
                          Date = "2026-12-22"
                          BriefType = "game_recap"
                          Text = "Boston wore Miami down after halftime. Tatum hit four threes."
                          Source = seen "2026-12-23T05:00:00Z" } } ]
          peerPool

      Verify.check "processVsScoreboard flags a win against the run of xG/shots as Inferred with open alternatives"
          (fun (snap: ArchiveBrief.ProcessSnapshot) ->
              let soccerGame =
                  { highDramaGame with
                      Sport = "epl"
                      League = "EPL"
                      Home = "Chelsea"
                      Away = "Aston Villa"
                      HomeScore = 0
                      AwayScore = 2 }
              match ArchiveBrief.processVsScoreboard soccerGame snap with
              | Intelligence.Found f ->
                  match Intelligence.standingOf f with
                  | Intelligence.Open n -> n = 2 && Intelligence.sampleOf f = 14
                  | _ -> false
              | _ -> false)
          { HomeShots = 10; AwayShots = 4; HomeXg = Some 2.2; AwayXg = Some 0.6; UnreliableXgShots = 0; Seen = seen "2026-12-26T17:00:00Z" }
          { HomeShots = 3; AwayShots = 2; HomeXg = Some 0.4; AwayXg = Some 0.3; UnreliableXgShots = 0; Seen = seen "2026-12-26T17:00:00Z" }

      // The figures below are summed from five real BSD stats.json captures held in field-relay-nba (outbox/fixture-bsd-process-cases-2026-12-27.json),
      // counted shots only (own goals and shootout kicks left out), full precision. The relay serves the same finding as analyses.process.
      let soccerOf (home: string) (away: string) (hs: int) (aws: int) : ArchiveBrief.ArchivedGame =
          { highDramaGame with Sport = "epl"; League = "EPL"; Home = home; Away = away; HomeScore = hs; AwayScore = aws }

      let snapOf (hShots: int) (aShots: int) (hXg: float) (aXg: float) (unreliable: int) : ArchiveBrief.ProcessSnapshot =
          { HomeShots = hShots; AwayShots = aShots; HomeXg = Some hXg; AwayXg = Some aXg; UnreliableXgShots = unreliable; Seen = seen "2026-12-27T20:00:00Z" }

      // The claim, the fact statements in order, and the limits of a found process finding.
      let processRead (o: Intelligence.Outcome) : (string * string list * string list) option =
          match o with
          | Intelligence.Found f ->
              let e = Intelligence.evidenceOf f
              let claim =
                  match e.Claim with
                  | Intelligence.Inferred(statement, _, _, _) -> statement
                  | Intelligence.Measured statement -> statement
              Some(claim, (fst e.Facts :: snd e.Facts) |> List.map Intelligence.statementOf, e.Limits)
          | _ -> None

      Verify.check "processVsScoreboard words no shot count when the side with more shots is under twice the other's (Schalke 2-1 Gladbach, 22 shots to 12)"
          (fun (g: ArchiveBrief.ArchivedGame, snap: ArchiveBrief.ProcessSnapshot) ->
              match processRead (ArchiveBrief.processVsScoreboard g snap) with
              | Some(claim, facts, _) ->
                  claim = "Schalke took the points even though Gladbach carried the better of the chances"
                  && facts.Head = "Gladbach out-created Schalke by 2.25 to 1.28 xG"
              | None -> false)
          (soccerOf "Schalke" "Gladbach" 2 1, snapOf 12 22 1.2827 2.2476000000000007 0)
          (soccerOf "Schalke" "Gladbach" 1 2, snapOf 12 22 1.2827 2.2476000000000007 0)

      Verify.check "processVsScoreboard words the count, and fires on shots alone, when the rule holds and the side with more shots also had more xG (Lyon 1-2 Marseille, 27 shots to 6)"
          (fun (g: ArchiveBrief.ArchivedGame, snap: ArchiveBrief.ProcessSnapshot) ->
              match processRead (ArchiveBrief.processVsScoreboard g snap) with
              | Some(claim, facts, _) ->
                  claim = "Marseille took the points on the smaller share of the shots"
                  && facts.[0] = "Lyon out-created Marseille by 1.39 to 0.96 xG (27 shots to 6)"
                  && facts.[1] = "Lyon took 27 of the match's 33 shots while Marseille took 6"
              | None -> false)
          (soccerOf "Lyon" "Marseille" 1 2, snapOf 27 6 1.3875 0.9636 0)
          (soccerOf "Lyon" "Marseille" 2 1, snapOf 27 6 1.3875 0.9636 0)

      Verify.check "processVsScoreboard finds nothing when the side with more shots had less xG (Stoke 1-2 Wrexham, 21 shots to 10, xG 2.14 to 3.06)"
          (fun (g: ArchiveBrief.ArchivedGame, snap: ArchiveBrief.ProcessSnapshot) ->
              match ArchiveBrief.processVsScoreboard g snap with
              | Intelligence.NothingNotable _ -> true
              | _ -> false)
          (soccerOf "Stoke" "Wrexham" 1 2, snapOf 21 10 2.1380999999999997 3.0629999999999997 0)
          (soccerOf "Stoke" "Wrexham" 1 2, snapOf 21 10 2.1380999999999997 1.0 0)

      Verify.check "processVsScoreboard does not use xG that BSD marks as estimated: shots alone fire, no fact quotes xG, and the limit says so"
          (fun (g: ArchiveBrief.ArchivedGame, snap: ArchiveBrief.ProcessSnapshot) ->
              match processRead (ArchiveBrief.processVsScoreboard g snap) with
              | Some(claim, facts, limits) ->
                  claim = "Marseille took the points on the smaller share of the shots"
                  && facts |> List.forall (fun f -> not (f.Contains "xG"))
                  && limits |> List.contains "xG is not used: 33 of those shots carry an xG that BSD marks as estimated or does not give."
              | None -> false)
          (soccerOf "Lyon" "Marseille" 1 2, snapOf 27 6 1.3875 0.9636 33)
          (soccerOf "Lyon" "Marseille" 1 2, snapOf 27 6 1.3875 0.9636 0)

      Verify.check "processVsScoreboard reads xG level to the cent as level, never as out-created"
          (fun (g: ArchiveBrief.ArchivedGame, snap: ArchiveBrief.ProcessSnapshot) ->
              match processRead (ArchiveBrief.processVsScoreboard g snap) with
              | Some(claim, facts, _) ->
                  facts.Head = "xG was level at 3.00 each (12 shots to 6)"
                  && claim = "B took the points on the smaller share of the shots"
              | None -> false)
          (soccerOf "A" "B" 0 1, snapOf 12 6 3.0 3.0 0)
          (soccerOf "A" "B" 0 1, snapOf 12 6 3.0 2.0 0)

      Verify.check "processVsScoreboard does not fire on shots for a side that out-shot the other twice over and won, even when xG cannot be used"
          (fun (g: ArchiveBrief.ArchivedGame, snap: ArchiveBrief.ProcessSnapshot) ->
              match ArchiveBrief.processVsScoreboard g snap with
              | Intelligence.NothingNotable _ -> true
              | _ -> false)
          (soccerOf "Lyon" "Marseille" 2 1, snapOf 27 6 1.3875 0.9636 33)
          (soccerOf "Lyon" "Marseille" 1 2, snapOf 27 6 1.3875 0.9636 33)

      Verify.check "processVsScoreboard words no count and fires nothing on shots under the floor of 10 (9 shots to 1)"
          (fun (g: ArchiveBrief.ArchivedGame, snap: ArchiveBrief.ProcessSnapshot) ->
              match ArchiveBrief.processVsScoreboard g snap with
              | Intelligence.NothingNotable _ -> true
              | _ -> false)
          (soccerOf "A" "B" 0 1, snapOf 9 1 0.9 0.4 0)
          (soccerOf "A" "B" 0 1, snapOf 12 1 0.9 0.4 0)

      Verify.check "perClauseNumeralOk enforces at most one numeral per clause"
          (fun (cs: ArchiveBrief.TraceableClause list) -> ArchiveBrief.perClauseNumeralOk cs)
          [ { fullBrief.Clauses.[0] with Text = "Boston pulled clear in Q3." } ]
          [ { fullBrief.Clauses.[0] with Text = "Boston scored 44 in 12 minutes across 3 runs." } ] ]

let groups () : (string * Verify.Sealed list) list =
    [ "Forecasts", forecast ()
      "Season forecasts", seasonForecast ()
      "Time zones", zone ()
      "Matchups", matchup ()
      "Grading", grading ()
      "Units", units ()
      "Game state", state ()
      "Weather", weather ()
      "Stats", stats ()
      "Routing", route ()
      "Team colours", teamTints ()
      "Team colour order", colourOrder ()
      "Tactical Lock", tacticalLock ()
      "Tennis scorelines", tennis ()
      "Tennis draws", draw ()
      "Lineups", lineups ()
      "Lineup cards", lineupCards ()
      "Card forecasts", cardForecast ()
      "Live scores", liveScore ()
      "Live feed", liveFeed ()
      "Live sources", liveSources ()
      "Twin rows", twinRows ()
      "Live scores, other sports", otherSports ()
      "Flow", flow ()
      "Gravity Well", gravityWell ()
      "Second Wind", secondWind ()
      "BDB scout", bdbScout ()
      "Dismissal swing", dismissalSwing ()
      "Player run", playerRun ()
      "Trend", trend ()
      "Player intel", playerIntel ()
      "Archive brief", archiveBrief ()
      "Brief age", briefAge ()
      "Intelligence", intelligence () ]

/// The flat suite, DERIVED from the groups rather than assembled a second time.
/// Two lists of the same eleven bindings would be two places to forget one, and
/// forgetting one is not a compile error — it is a suite that runs 137 rows and
/// reports 137/137, which is arithmetic this repo already has a scar from.
let all () : Verify.Sealed list = groups () |> List.collect snd
