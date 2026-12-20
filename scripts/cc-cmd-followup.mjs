// Did the CC-CMDs this repo filed actually land?
//
// WHY THIS EXISTS
//
// Five CC-CMDs have been filed into `field-relay-nba/docs/` from here. Two are
// open asks. Nothing checked whether any of them were acted on — the filing was
// the end of the process, which makes a CC-CMD a wish with a commit sha.
//
// This probes for the OBSERVABLE CONSEQUENCE of each ask, not for the document.
// A document can be read, agreed with, and never implemented; a route either
// projects a field or it does not.
//
// It is deliberately NON-FATAL. An ask that has not landed is not a defect in
// this repository, and turning someone else's backlog into a red build here
// would be the kind of pressure that gets a check deleted. It reports, and the
// reporting is the follow-up.
//
// Exit is non-zero only if the PROBE itself could not run — an unreachable relay
// means "not verified", and reporting that as "not landed" would be a claim from
// no data, which is the failure this repo keeps finding.

import { soccerBriefDefect } from './soccer-brief-defect.mjs'
import { sportMeta, sportOfString } from '../build/Desk.js'

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const TOLERATE = process.argv.includes('--tolerate-unreachable')
const SELF_TEST = process.argv.includes('--self-test')

/**
 * A landed ask's verdict, as one of THREE states.
 *
 * Extracted so it can be asserted. This logic used to be `if (!a.holds(j))
 * regressed.push(a)` inline in the loop, and `!null` is `true`, so every
 * documented not-observable answer was reported as a regression against a
 * landed fact — including the 2026-08-27 soccer verdict that cost two sessions.
 * The predicates all return three states on purpose; their caller collapsed two
 * of them and nothing could see it, because nothing tested the caller.
 */
// NOT exported: the self-test lives in this file, so nothing outside needs it,
// and adding `export` puts an 800-line script that runs at module scope into
// check:import-purity's scope. Guarding the whole executable half behind isMain
// to publish one helper would be a restructure in service of nothing.
const landedVerdict = v => (v == null ? 'no rows' : v ? 'holds' : 'REGRESSED')

// The soccer three-way ask (CC-CMD-2026-08-23) must look at CURRENT data, not a
// frozen date. The odds-api adapter change it asks for applies to newly captured
// odds going forward, so a historical date would never show it landing. Yesterday
// (UTC) is used because opening odds are captured ~10:01Z on the game date, so
// yesterday's slate is always fully populated whatever time the sentinel runs.
const yesterdayUTC = () => new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)

// The sports the laboratory marks `IsSoccer = true` in `src/Desk.fs` sportMeta,
// by the label /context/date serves. It bounds only the DENOMINATOR of the draw
// probe: a soccer league missing here makes that game "not observable", never a
// false "landed" — the safe direction. Keep in sync as new soccer leagues are
// modelled desk-side.
// SOCCER IS ASKED OF THE REGISTRY, NOT LISTED HERE.
//
// This was `new Set(['MLS', 'EPL', 'La Liga', 'EFL Cup'])` -- four competitions,
// transcribed once from a slate that happened to hold those four. The
// 2026-08-29 slate serves EIGHT: Serie A, Bundesliga and Ligue 1 were invisible
// to every predicate below, and so were both UEFA qualifying competitions.
//
// That is what produced the 2026-08-27 REGRESSED verdict on the soccer
// three-way ask. The sentinel's own line for that slate read "55 games — UEFA
// Europa Conference League Qualifying:23, UEFA Europa League Qualifying:12,
// MLB:7, NFL:4, MLS:3, EFL Cup:2, La Liga:2, WNBA:2" -- 42 soccer games, of
// which this set could see 7. The ask had not regressed. Measured on the
// 2026-08-29 fixture (data/context-2026-08-29.json, a real /context/date
// payload): 50 soccer games, 40 carry an opening moneyline, and 40 of 40 carry
// a draw. Zero two-way. The relay is doing exactly what the ask promised.
//
// `Desk.sportMeta` carries `IsSoccer` for every competition, and adding a Sport
// case without a registry entry does not COMPILE (check:proof asserts it). So
// asking the registry cannot drift the way a literal here silently did -- and
// an unrecognised competition answers `false`, which is the same conservative
// default this list gave, arrived at honestly.
const isSoccerSport = name => sportMeta(sportOfString(String(name ?? ''))).IsSoccer
const SOCCER_SPORTS = { has: isSoccerSport }

// The soccer moneylines on a /context/date payload, parsed from opening_odds.
// Shared by the live predicate and the self-test so both read the shape one way.
const soccerMoneylines = j => {
  const games = Array.isArray(j?.games?.regular) ? j.games.regular : []
  const lines = []
  for (const g of games) {
    if (!SOCCER_SPORTS.has(g?.sport) || !g?.opening_odds) continue
    let ml
    try { ml = JSON.parse(g.opening_odds).moneyline } catch { continue }
    if (ml && typeof ml === 'object') lines.push(ml)
  }
  return lines
}

/// Soccer games in a /context/date payload, split by whether they carry an
/// OPENING line. Distinct from soccerMoneylines above, which reads the shape of
/// a line that exists; this counts whether one exists at all.
///
/// Added 2026-08-23 for the closing-odds ask, and the reason is worth stating:
/// that ask sat "staged, blocked by a soccer slate running after bb04fc8" for
/// two days AFTER soccer had played. A staged item whose unblock condition is a
/// FUTURE EVENT goes stale silently, because nothing re-evaluates whether the
/// event happened — a human has to notice. Everything in this file re-evaluates
/// every sentinel run, which is the property that ask was missing.
///
/// SCOPED TO THE COMPETITIONS THE ASK NAMES (EPL and La Liga), not to every soccer sport. On 2026-11-10 the only soccer rows in the archive
/// were 17 EFL Trophy games, a competition the relay has never priced (D1, 2026-11-11: 0 of 17 with an opening line, and 0 of 33 FA Cup games
/// on 2026-11-07 and 0 of 4 on 2026-11-08, while every priced league showed lines on the days it played), so this counted soccer, found no
/// line, and the drift sentinel reported a landed ask as REGRESSED on an international-break midweek. The relay had not regressed; the
/// predicate was asking about leagues nobody asked the relay to price. A slate with no EPL or La Liga game is `null`, as an off-day is.
const OPENING_ASK_LABELS = new Set(['EPL', 'La Liga'])
const isOpeningAskSport = name => OPENING_ASK_LABELS.has(sportMeta(sportOfString(String(name ?? ''))).Label)

const soccerOpeningCoverage = j => {
  const games = Array.isArray(j?.games?.regular) ? j.games.regular : []
  const soccer = games.filter(g => isOpeningAskSport(g?.sport))
  const withOpen = soccer.filter(g => {
    if (!g?.opening_odds) return false
    try { return !!JSON.parse(g.opening_odds) } catch { return false }
  })
  return { soccer: soccer.length, withOpen: withOpen.length }
}

/// The deploy that ships spread prices. Rows captured BEFORE it can never gain
/// `homePrice` / `awayPrice`, so an ungated predicate would read `false` — "the
/// relay is not doing it" — for every historical row, forever. Gating on
/// `captured_at` makes the same predicate read NOT OBSERVABLE until the first
/// post-deploy capture and then answer honestly.
///
/// relay b3aae99, 2026-08-26 00:26 UTC. c2ef28a carried the capture but deploy
/// 877 went red on an unrelated assertion and shipped nothing; b3aae99 is the
/// commit that actually reached the worker.
const SPREAD_PRICE_DEPLOY = '2026-08-26T00:26:39Z'

/// Spreads on a /context/date payload, captured after a given instant.
///
/// A game is counted only if its opening_odds parse, carry a `spread`, and
/// carry a `captured_at` this can compare. A row with no parseable capture time
/// is SKIPPED, not assumed recent — assuming would let a pre-deploy row report
/// the fix as broken.
const spreadsCapturedAfter = (j, isoFloor) => {
  const games = Array.isArray(j?.games?.regular) ? j.games.regular : []
  const floor = Date.parse(isoFloor)
  const out = []
  for (const g of games) {
    if (!g?.opening_odds) continue
    let o
    try { o = typeof g.opening_odds === 'string' ? JSON.parse(g.opening_odds) : g.opening_odds } catch { continue }
    if (!o?.spread || typeof o.spread !== 'object') continue
    const t = Date.parse(o.captured_at ?? '')
    if (!Number.isFinite(t) || t < floor) continue
    out.push(o.spread)
  }
  return out
}

/// The deploy this ask is measured against: the latest of the fixes it covers.
/// Defects 1 and 3 shipped 2026-08-23 02:20 (relay 812bb5c); defect 2's enabler,
/// the EPL league-table line, shipped 05:33 (f2faa50). The later one governs,
/// because a brief written between them saw only half the fix.
const CONTAMINATION_FIX = '2026-08-23T05:33:54Z'
const CONTAINMENT_NOTE = 'relay f2faa50, 2026-08-23 05:33 UTC — the EPL table line, the last of the three fixes this ask covers'

/// When a brief was last WRITTEN, not when its row was created.
///
/// Three relay brief writers use `ON CONFLICT(id) DO UPDATE`, so `brief_text` is
/// rewritten in place while `created_at` never moves — the relay recorded a
/// brief carrying a fabricated figure at 19:09, clean at 21:14, still reporting
/// created_at 18:30:53. Reading created_at here would discard precisely the
/// regenerations that prove a fix landed.
///
/// Returns null when neither field is present, and the caller treats that as
/// NOT OBSERVABLE rather than falling back to an ungated scan. A silent fallback
/// would restore the unbounded behaviour this gate exists to remove, and would
/// do it invisibly the day the relay changes its projection.
const writtenAt = r => r?.updated_at || r?.created_at || null

// The soccer-brief defect scanner (cross-sport vocabulary, a vacuous 0-0-0
// record, a stalemate beside a stated lead) lives in ./soccer-brief-defect.mjs
// so the CC-CMD follow-up and the cross-repo evidence runner share one copy.
// `CC-CMD-2026-08-22-brief-sport-contamination` is a STOP-GENERATING ask: its
// observable consequence is those defects DISAPPEARING from the relay's soccer
// briefs, so the predicate below scans returned briefs and reports `still gen`
// until every one is clean.

/**
 * Asks that have LANDED, and the same predicate that showed they did.
 *
 * WHY THESE ARE NOT SIMPLY DELETED
 *
 * `quality-bar-scale` landed on 2026-08-18, confirmed by run 32094556326. Left
 * in the open list it would print `::notice::LANDED` on every sentinel run
 * forever — an alarm that can never be cleared, which the sentinel's own
 * issue-closing step argues against in its own words: "an issue that outlives
 * its cause trains people to ignore the next one."
 *
 * Deleting it is the other wrong answer. The ask landed because a field appeared
 * on a route, and a field that appeared can disappear. Laboratory now depends on
 * it — `Ceiling.relayReachable` is 245 and production finally reports the scale
 * it is measuring against.
 *
 * So the asymmetry is deliberate and is the whole point of this split:
 *
 *   AN OPEN ASK THAT HAS NOT LANDED IS NOT FATAL. It is someone else's backlog,
 *   and turning it into a red build here is the pressure that gets a check
 *   deleted.
 *
 *   A LANDED ASK THAT STOPS HOLDING IS FATAL. It is a regression against a fact
 *   this repository was told it could rely on.
 */
const LANDED = [
  {
    cmd: 'CC-CMD-2026-08-15-quality-bar-scale',
    ask: 'name the scale wherever the flat 240 bar is reported',
    route: '/quality/report',
    landedOn: '2026-08-18',
    landedIn: 'drift-sentinel run 32094556326',
    holds: j => {
      const s = JSON.stringify(j)
      return /reachable_ceiling|of_300|_of_245/.test(s)
    },
    mustFailOn: { below_240: 25, above_240: 0 },
    note: 'a denominator on below_240 / above_240 / below_flat_240_pct — the 240 bar is 80% of the nominal 300 but 97.96% of the 245 the relay can reach',
  },
  {
    cmd: 'CC-CMD-2026-08-23-soccer-three-way-odds',
    ask: 'project the draw price into opening_odds.moneyline for soccer markets',
    route: `/context/date/${yesterdayUTC()}`,
    landedOn: '2026-08-26',
    landedIn: 'drift-sentinel run 32923712900, probing /context/date/2026-08-25',
    // PROMOTED FROM THE OPEN LIST, which changes what a false reading MEANS.
    // As an open ask, "not landed" was someone else's backlog and non-fatal. As
    // a landed fact, a soccer moneyline that STOPS carrying a draw is a
    // regression against something this repository was told it could rely on:
    // `winProbability` renders a three-way market, and without the draw it falls
    // back to ThreeWayDrawMissing and the card reads "no draw price served".
    //
    // Three states are preserved. `null` when no soccer moneyline was served at
    // all — an off-day is not a regression, and the fatal list must not fire on
    // a Monday.
    holds: j => {
      const lines = soccerMoneylines(j)
      if (lines.length === 0) return null
      return lines.some(ml => 'draw' in ml)
    },
    mustFailOn: { games: { regular: [{ sport: 'MLS', opening_odds: '{"moneyline":{"home":-120,"away":260}}' }] } },
    note: 'THE ADAPTER IS PROVEN ELSEWHERE, DETERMINISTICALLY: field-relay-nba scripts/three-way-odds-check.mjs runs on every deploy (deploy.yml:335) with 12 assertions, including that a two-outcome market yields no draw, and needs no slate to run. This entry watches the FIELD behaviour, which depends on what books priced that day and can only ever be null/true/false. If it reads REGRESSED, check that check first. The relay adapter (5a2bacc, drawPriceFrom in src/odds-shape.js) identifies the draw by POSITION — the h2h outcome that is neither team — so a renamed selection cannot silently drop it again. First observed 2026-08-26 on the 2026-08-25 slate, the first slate captured against the deployed adapter',
  },
  {
    cmd: 'CC-CMD-2026-08-21-closing-odds-capture (surviving ask)',
    ask: 'capture opening_odds for EPL and La Liga, so the open/close pair is a real sequence',
    route: `/context/date/${yesterdayUTC()}`,
    // Three states, same discipline as the three-way ask below.
    //
    // `null` = no EPL or La Liga game in the payload at all (the competitions the
    // ask names; see `soccerOpeningCoverage`). An off-day, or a midweek of cup
    // and lower-league soccer nobody prices, proves nothing, and reporting it as
    // `false` would read as "the fix regressed" every Monday.
    //
    // `true`  = at least one soccer game carries an opening line. That IS the
    // surviving ask: the relay's own probe measured EPL 4/5 and La Liga 2/3 on
    // 2026-08-23 against a 23.1% / 11.8% pre-fix baseline.
    //
    // `false` = soccer games are served and NONE carries an opening line, which
    // is the pre-fix condition returning.
    //
    // WHY THIS ROUTE AND NOT A NEW SPLIT IN drift-check.mjs. The first plan was
    // to break the sentinel's `both/notseq/moved/unmoved` aggregate down by
    // sport. That would have measured ONE DAY'S SLATE — the same limitation the
    // sport-vocabulary check was built this morning to escape, reintroduced one
    // item later. Coverage is a property of a population, and the relay already
    // measures it properly: verify-staged-items.mjs check 2 is past-dates-only,
    // per-sport, against the measured baseline, with a min-games floor that
    // flags "La Liga (2/3)" rather than reporting 66.7% as settled. Duplicating
    // that here would be a second measurement free to disagree with it. This
    // predicate answers the narrower daily question — is the relay still doing
    // it — and the relay's own probe remains authoritative for the rate.
    landedOn: '2026-08-27',
    landedIn: 'drift-sentinel run 33035197618, probing /context/date/2026-08-26',
    // PROMOTED FROM THE OPEN LIST on the SECOND DISTINCT PROBE DATE, which is
    // not the same criterion the first check-in wrote down. That one asked for
    // "two consecutive runs" and got them: runs 32923712900 and 32972020175
    // both read LANDED, and both probed /context/date/2026-08-25, because
    // `yesterdayUTC()` resolves the same for a 01:30Z and a 12:00Z run.
    // `opening_odds` freeze at capture, so a second read of a frozen snapshot
    // is not a second observation — the criterion's name and its measurement
    // disagreed (outbox/2026-08-26-two-runs-is-one-observation.md, d4d4628).
    // The second sample is 2026-08-26, read by run 33035197618.
    //
    // What a false reading MEANS changes here. As an open ask, "not landed" was
    // the relay's backlog and non-fatal. As a landed fact, soccer games served
    // with NO opening line is the pre-fix condition returning, against
    // something this repository was told it could rely on: without an opening
    // price the open/close pair is not a sequence, and the Odds Story layer
    // falls back to NotASequence rather than narrating movement.
    //
    // The three states below are why this is safe on the fatal list: `null` for
    // a slate with no EPL or La Liga game, so an off-day never reads as a
    // regression. (It used to count EVERY soccer sport, and read `false` on
    // 2026-11-10, a slate of 17 EFL Trophy games nobody prices.)
    holds: j => {
      const { soccer, withOpen } = soccerOpeningCoverage(j)
      if (soccer === 0) return null
      return withOpen > 0
    },
    // Soccer served, none carrying an opening line: the pre-fix condition.
    mustFailOn: { games: { regular: [{ sport: 'EPL', opening_odds: null }] } },
    note: 'the rate lives in the relay\'s own staged-verification probe (EPL 4/5, La Liga 2/3 on 2026-08-23, baselines 23.1% / 11.8%); this reads LANDED while any soccer game still carries an opening line, and turns false if that stops',
  },
  {
    cmd: 'CC-CMD-2026-08-25-spread-price-capture',
    ask: 'store the spread price beside its point, so the handicap says who is favoured',
    route: `/context/date/${yesterdayUTC()}`,
    landedOn: '2026-08-28',
    landedIn: 'drift-sentinel run 33173538945, probing /context/date/2026-08-27',
    // PROMOTED ON A SECOND DISTINCT PROBE DATE, which is the whole criterion.
    //
    // It first read LANDED on 2026-08-27 (run 33035197618, probing
    // /context/date/2026-08-26) and was deliberately LEFT OPEN. 2026-08-26 is
    // the first date the relay could serve homePrice/awayPrice at all
    // (b3aae99), so that was one observation of a fact one day old.
    //
    // TWO RUNS IS NOT TWO OBSERVATIONS. `yesterdayUTC()` resolves identically
    // for the 01:30Z and 12:00Z runs on the same day, so both re-read one
    // frozen snapshot -- recorded in
    // outbox/2026-08-26-two-runs-is-one-observation.md. The second observation
    // had to be a second DATE, and this is it: run 33173538945 on 2026-08-28
    // probing /context/date/2026-08-27.
    // WHY THE POINT ALONE IS NOT ENOUGH, measured rather than argued. The relay
    // probed DraftKings MLB on 2026-08-26 (field-relay-nba
    // scripts/odds-spread-shape-probe.mjs, artifact
    // outbox/odds-spread-shape-20260826T002201Z.json):
    //
    //   Red Sox @ Marlins   home +1.5 at -371   home is the FAVOURITE
    //   Brewers @ Mets      home +1.5 at  +101  home is the UNDERDOG
    //
    // Same handicap, opposite meaning. favouriteAgreement found ten one-sided
    // disagreements it could not adjudicate because the relay had stored the
    // half of the market carrying no answer.
    //
    // Three states, gated on capture time.
    //
    // `null` = no spread captured since the deploy yet. Every historical row
    // predates the fix and can never gain the keys, so an ungated predicate
    // would print `false` forever and read as a regression.
    //
    // `true`  = a post-deploy spread carries finite prices on both sides.
    //
    // `false` = post-deploy spreads are being captured and none carries a
    // price, which is the pre-fix condition surviving the deploy.
    holds: j => {
      const spreads = spreadsCapturedAfter(j, SPREAD_PRICE_DEPLOY)
      if (spreads.length === 0) return null
      return spreads.some(sp => Number.isFinite(sp.homePrice) && Number.isFinite(sp.awayPrice))
    },
    // A post-deploy capture with the pre-fix shape — point, no price.
    mustFailOn: { games: { regular: [{ sport: 'MLB', opening_odds: '{"captured_at":"2026-08-27T10:01:00Z","spread":{"home":1.5,"away":-1.5}}' }] } },
    note: 'reads LANDED once one post-deploy spread carries homePrice and awayPrice as finite numbers. Until then NOT OBSERVABLE, never false — pre-deploy rows are excluded by captured_at, not counted as failures. When it lands, re-run favourite-band-census: the ten home-favourite disagreements become either a favourite\'s normal alternate line or a real defect, and CC-CMD-2026-08-25-spread-price-capture closes by naming which',
  },
  {
    cmd: 'CC-CMD-2026-08-23-finality-dimension (A3 stage 2, figure-window-record)',
    ask: "record each game brief's figure windows against the leaders its prompt carried (insert-only), served at GET /quality/figure-window",
    // Yesterday (UTC), as the other date-keyed asks: the row's `date` is the UTC date of the job's enqueue,
    // so yesterday's slate is complete whatever time the sentinel runs. `sport=NBA` is argued on the predicate.
    route: `/quality/figure-window?date=${yesterdayUTC()}&sport=NBA`,
    landedOn: '2026-12-19',
    landedIn: 'drift-sentinel run 50455108605 (2026-12-19T06:35Z), probing ?date=2026-12-18 with the open-ask predicate (all sports, compared >= 1); the NBA-keyed read of this entry was made locally against the live relay on 2026-12-19: ?date=2026-12-18 24 of 24 compared, ?date=2026-12-19 119 of 119',
    // PROMOTED FROM THE OPEN LIST, which changes what a false reading MEANS (see `figureWindowHolds`). The file's
    // own criterion for promotion is a second DISTINCT PROBE DATE read by the sentinel (a second run on the same
    // date re-reads one frozen snapshot, outbox/2026-08-26-two-runs-is-one-observation.md). The sentinel has
    // read one date (2026-12-18); its next run, 2026-12-20, reads ?date=2026-12-19 and is the second. The
    // second date above was read locally, on a day still in progress, so it is not the sentinel's observation.
    holds: j => figureWindowHolds(j),
    // Judgeable rows were written and NONE had a comparator. The denominator is present on purpose: a control
    // with `rows: 0` would exercise the null gate, not the defect path.
    mustFailOn: { ok: true, coverage: { rows: 12, compared: 0, no_comparator: 12, sport_not_judged: 0, figures: 0, mislabels: 0 } },
    note: 'field-relay-nba b3507ac, deployed 2026-12-18T21:32Z (run 50384807358). A comparator reached the record on NBA rows: `no rows` on an NBA-free date, REGRESSED when NBA rows exist and none carries a comparator, or the route stops answering in the contracted shape. Does NOT read the mislabel count (a measurement, read by hand) and does not see a break that hits NHL alone.',
  },
]

/// Golf rows and mislabelled-tour rows on a /context/date payload.
///
/// `sport = 'PGA Tour'` rows are the relay's generic ESPN scoreboard walker
/// writing a TOUR into the sport column: its home/away derivation falls back to
/// `teams[0]`/`teams[1]` on a field of players, so the row carries home=null,
/// away=null and the top two players' scores. The same event is already
/// archived correctly as `sport = 'golf'` -- measured 2026-08-25, ESPN event
/// 401811963 on both rows.
///
/// The golf count is the DENOMINATOR and it is the whole design of this probe.
/// "No PGA Tour row today" proves nothing on a week with no tournament, which
/// is most weeks. A `sport = 'golf'` row is the evidence that a tournament ran
/// and the walker had something to mislabel.
const golfRowCounts = j => {
  const games = Array.isArray(j?.games?.regular) ? j.games.regular : []
  return {
    golf: games.filter(g => g?.sport === 'golf').length,
    tour: games.filter(g => g?.sport === 'PGA Tour').length,
  }
}

/// A3 stage 2: the relay's figure-window record, read for ONE UTC date and ONE sport (NBA).
///
/// `GET /quality/figure-window?date=D&sport=NBA` answers `{ ok, coverage: { rows, compared, no_comparator,
/// sport_not_judged, ... }, results }` (field-relay-nba CONTRACTS.md, "GET /quality/figure-window"). The ask
/// was that each game brief the queue consumer writes leaves a row naming the leaders its prompt carried, so
/// the figure windows can be judged against them. The observable consequence is `coverage.compared >= 1`: at
/// least one row had a comparator. It LANDED 2026-12-19 (it was an open ask until then, `landed:` in ASKS).
///
/// THIS IS NOW A FATAL PREDICATE, which changes what `false` means and so what the states must be. As an open
/// ask `false` was "not yet" and cost nothing; as a landed fact `false` fails the sentinel run. So:
///
///   `null`  = the route answered and the date has NO ROW A COMPARATOR COULD BELONG TO: `compared +
///             no_comparator` is 0. That is an NBA-free date (or, with no `sport` filter, a date with no NBA or
///             NHL job at all), including a date whose rows are all `sport_not_judged`. `rows` is NOT the
///             test: the pre-promotion predicate returned `false` for `rows > 0` with `compared` 0, which on a
///             date of soccer and college football alone is a regression nobody caused.
///   `true`  = at least one row carried a comparator: the record is written AND the prompt's leaders reached it.
///   `false` = the route answered but not in the contracted shape (no `ok: true`, no `coverage`, a count that
///             is not a number), or judgeable rows exist and NONE had a comparator: the producer forwarding
///             nothing. Both are a landed field disappearing.
///
/// WHY `sport=NBA` ON THE ROUTE. Measured 2026-12-19 (`?date=...&sport=...`): NBA 24 of 24 compared on 12-18 and
/// 119 of 119 on 12-19, no `no_comparator` row at all; NHL 16 of 18 and 64 of 115, with 51 `no_comparator` rows
/// on 12-19 (live rows without a leaders line, and post-game prompts, which carry none). A date on which NHL
/// wrote only post-game rows would read `compared` 0 against `no_comparator` above 0, and that is not the
/// producer breaking. NBA has shown no such row in 143. What this gives up, said plainly: a break that hits NHL
/// alone is not seen here. Two dates of data is what the choice rests on, and it is the reason to read the
/// first NBA-free or NHL-only date by hand.
/// The counts must be numbers: a string `"4"` passes `>= 1` in JavaScript, and `4 + "5"` is `"45"`, so a route
/// that started serving its counts as strings would otherwise read as holding.
const figureWindowHolds = j => {
  const c = j?.coverage
  if (j?.ok !== true || !c || typeof c.rows !== 'number' || typeof c.compared !== 'number' || typeof c.no_comparator !== 'number') return false
  if (c.compared + c.no_comparator === 0) return null
  return c.compared >= 1
}

/// A1 follow-on item 8: the relay files a game recap's briefs row under the game's Eastern day (field-relay-nba
/// `c68d97bd0`, owner 2026-12-20: "Dating a day later is not intended."). Before it, `briefs.date` was the UTC day
/// of the job's enqueue, so a recap written after 00:00Z was filed under the day AFTER its game.
///
/// What is read: `GET /context/date/<D>` lists the briefs filed under D (`SELECT * FROM briefs WHERE date = ?`),
/// each with `date` (a day) and `created_at` (`YYYY-MM-DD HH:MM:SS`, UTC). The fix is observable as a recap filed
/// under D but WRITTEN on a later UTC day: `substr(created_at, 1, 10) > date`.
///
/// WHY THE ROWS ARE NARROWED TO `nhl:`-KEYED CRON RECAPS. The first candidate, any recap written on a later UTC
/// day than its date, was refuted by one query before this was written (D1 `field-archive`, 2026-12-20): 63 of
/// 496 cron recaps since 2026-12-06 already satisfy it, with the relay unchanged (NHL 24, NBA 27, NFL 7, CFB 3,
/// MLS 2, all keyed by an ESPN id). Those rows were filed first by the archive capture under the game's day and
/// written later. A predicate that counted them would read LANDED on the day it was written. The 108 `nhl:`-keyed
/// cron recaps (the NHL-final enqueue site's key) satisfy it in 0 of 108, every one filed under the UTC day it was
/// written, so a row of that kind written after 00:00Z and filed under the day before can only have come from a
/// job that carried `gameDay`. `source` is part of the narrowing for the same reason: a `completion-trigger` or
/// `kv_sweep` row is not written by that site.
///
/// Three states. `null` = no `nhl:`-keyed cron recap is filed under this date (an NHL-free day, or the day before
/// anything was recapped): nothing to observe, which is not "not yet". `true` = at least one was written on a later
/// UTC day than its date. `false` = such rows exist and every one was written on its own day, which is also what an
/// early game reads after the fix, so for an OPEN ask it means "not yet" and nothing else. A payload that is not
/// the contracted shape reads `false`.
const briefRowDateLanded = j => {
  if (!Array.isArray(j?.briefs)) return false
  const rows = j.briefs.filter(b => b?.brief_type === 'game_recap' && b?.source === 'cron' &&
    typeof b?.game_id === 'string' && b.game_id.startsWith('nhl:'))
  if (rows.length === 0) return null
  const day = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) ? v.slice(0, 10) : null
  return rows.some(b => day(b.created_at) !== null && day(b.date) !== null && day(b.created_at) > day(b.date))
}

/** Each OPEN ask, and the observable fact that would show it landed. */
const ASKS = [
  {
    cmd: 'CC-CMD-2026-08-16-quality-coverage-route',
    ask: 'expose jq-scoring-coverage on a GET route',
    route: '/quality/coverage?days=7',
    landed: j => j && j.ok === true && ('byDay' in j || 'era3ByType' in j),
    // A payload the predicate MUST reject. Every entry carries one, and the
    // self-test runs it: a predicate that accepts its own known-bad input has
    // no teeth, and `landed: () => true` would otherwise report every ask as
    // landed with nothing objecting.
    mustFailOn: { ok: false, error: 'route not found' },
    note: 'the route itself existing is the whole ask',
  },
  {
    cmd: 'CC-CMD-2026-08-16-quality-coverage-route (second ask)',
    ask: 'add scoring_version to the /archive/query projection',
    route: '/archive/query?date=2026-08-14&limit=1',
    landed: j => Array.isArray(j?.results) && j.results.length > 0 &&
      'scoring_version' in j.results[0],
    mustFailOn: { results: [{ id: 1, quality_score: 191 }] },
    note: 'Phase 2 unblocks the day this is true — every stored score gains a rubric',
  },
  {
    // A STOP-GENERATING ask — see `cessation` below and the scanner above.
    cmd: 'CC-CMD-2026-08-22-brief-sport-contamination',
    ask: 'soccer briefs carry no cross-sport vocabulary, no 0-0-0 record cited as season context, and no stalemate beside a stated lead',
    route: '/archive/query?sport=EPL&limit=40',
    cessation: true,
    // Three states, not two. `null` means "no EPL briefs came back this run" —
    // observable-but-empty, which is neither confirmation nor a defect and must
    // not read as "still generating". `true` = every returned brief is clean;
    // `false` = at least one still carries a flagged defect.
    landed: j => {
      const rows = Array.isArray(j?.results) ? j.results : []
      const withText = rows.filter(r => (r.brief_text || '').trim() !== '')
      if (withText.length === 0) return null
      // Only briefs written since the fixes deployed can testify about them.
      // Without this gate the predicate was `withText.every(clean)` over
      // whatever 40 briefs came back, so ONE pre-fix brief never regenerated
      // pinned this at "still generating" permanently and the fix could never
      // be observed. The relay's own verify-staged-items.mjs made this exact
      // error three times on 2026-08-22 and corrected it three times the same
      // way: a fix cannot be judged by rows it never touched.
      const testify = withText.filter(r => writtenAt(r) && writtenAt(r) > CONTAMINATION_FIX)
      // Not observable is not the same as not fixed. `null` covers both "no EPL
      // briefs came back" and "none of them post-dates the fix" — the second is
      // an off-day for this question, and reporting it as `false` would read as
      // a live defect on every quiet run.
      if (testify.length === 0) return null
      return testify.every(r => soccerBriefDefect(r.brief_text) === null)
    },
    // A post-baseline brief carrying the defect. Pre-baseline would read null,
    // so the timestamp is after the fix on purpose: the control must exercise
    // the DEFECT path, not the gate.
    mustFailOn: { results: [{ brief_text: 'Everton maintains a 107.7 DRTG, best in the NBA, despite playing soccer tonight.', updated_at: '2026-08-23T09:00:00Z' }] },
    note: `gated on ${CONTAINMENT_NOTE}; briefs written before it are history, not evidence. Requires updated_at on /archive/query (relay 7bde535) — created_at cannot serve here, because three brief writers use ON CONFLICT DO UPDATE and a brief regenerated clean keeps its original created_at, which would discard exactly the rewrites that prove the fix`,
  },
  {
    // A STOP-GENERATING ask, same family as the contamination one above: its
    // observable consequence is a row type DISAPPEARING.
    cmd: 'CC-CMD-2026-08-25-golf-sport-label',
    ask: "stop the archive catch-up writing sport='PGA Tour' — a tour is not a sport",
    route: `/context/date/${yesterdayUTC()}`,
    cessation: true,
    // Three states, and the null is doing real work.
    //
    // `null` = no golf row on this date, so no tournament ran and the walker
    // had nothing to mislabel. Reporting that as "stopped" would let this read
    // green through the entire off-season, which is most of the year — the
    // claim-from-no-data this file exists to refuse.
    // `true`  = a tournament ran AND no mislabelled row was written.
    // `false` = a tournament ran and one was.
    landed: j => {
      const { golf, tour } = golfRowCounts(j)
      // A mislabelled row is ITSELF proof a tournament ran, so it is read
      // before the denominator, not after it. The first version of this
      // predicate gated on `golf === 0` first and returned null for a payload
      // carrying the walker's row and no golf row beside it -- the defect
      // hiding behind its own missing denominator. Caught by the self-test case
      // below, which exists because that is the shape nobody would think to
      // check by hand.
      if (tour > 0) return false
      if (golf === 0) return null
      return true
    },
    // A payload where a tournament ran and the walker still wrote its row. The
    // denominator is present on purpose: a control with no golf row would
    // exercise the null gate, not the defect path.
    mustFailOn: { games: { regular: [
      { sport: 'golf', home: 'BMW Championship', away: 'R4', home_score: -17 },
      { sport: 'PGA Tour', home: null, away: null, home_score: -6, away_score: -6 },
    ] } },
    note: "relay 218ede4 flags the LEAGUES entry individual:true and gates the catch-up write. Reads `no rows` on any date with no golf row, which is correct and expected off-season — only a date carrying a sport='golf' row can testify. The historical sport='PGA Tour' rows are NOT covered here: deleting archive rows needs explicit human approval and is step 4 of the filed CC-CMD",
  },
  {
    cmd: 'CC-CMD-2026-08-23-finality-dimension (A1 follow-on item 8, brief-row-date)',
    ask: "an NHL recap the relay wrote after 00:00Z is filed under its game's Eastern day, not the day after",
    // Yesterday (UTC) at the sentinel's 06:35Z run is the Eastern day of the evening before, whose late games were
    // recapped between 00:00Z and the run. `/context/date/<D>` lists the briefs filed under D.
    route: `/context/date/${yesterdayUTC()}`,
    landed: briefRowDateLanded,
    // The pre-fix shape on a real day: an `nhl:`-keyed cron recap filed under the UTC day it was written (read
    // 2026-12-19, id game_recap_nhl_nhl:2026020561, date 2026-12-19, created_at 2026-12-19 02:46:49). Rows exist, so
    // this exercises the "not yet" path and not the null gate.
    mustFailOn: { briefs: [{ brief_type: 'game_recap', source: 'cron', game_id: 'nhl:2026020561', date: '2026-12-19', created_at: '2026-12-19 02:46:49' }] },
    note: 'field-relay-nba c68d97bd0, local until pushed, then a deploy. Reads `no rows` on a date with no nhl:-keyed cron recap, `not yet` while every one was written on its own day (every row before the deploy, 0 of 108), and LANDED once one was written on a later UTC day than the day it is filed under. When it lands, promote it to LANDED (once, with landedOn and landedIn) and tag the CC-CMD claim resolved. Game-complete and golf-round send no gameDay by design and are not read here.',
  },
]

// ── the self-test: do the predicates discriminate? ──────────────────────────
//
// These predicates have only ever run against the live relay, where a pass and
// a broken predicate look identical — `landed: () => true` would have reported
// every ask landed and nothing would have objected. Exercised here against
// fixtures, with no network, so the discrimination is the thing being tested.

if (SELF_TEST) {
  const { createChecks } = await import('./checks.mjs')
  const { check, summarize } = createChecks()

  const bar = LANDED.find(a => a.cmd.includes('quality-bar-scale'))
  check('the bar-scale predicate accepts a payload naming the scale',
    bar.holds({ below_240_of_245: 25, above_240: 0 }),
    'the shape that actually landed is rejected')
  check('and rejects one that reports the bar with no denominator',
    !bar.holds({ below_240: 25, above_240: 0, below_flat_240_pct: 100 }),
    'a bare count passes as though the scale were named — the ask is the denominator')

  // The closing-odds surviving ask. Its three states matter more than most:
  // this predicate replaced a staged note whose unblock condition was a future
  // event, and the whole point is that an off-day must not read as a regression.
  // The contamination gate. Every one of these would have passed before the
  // gate existed, which is the point: the old predicate could not distinguish
  // any of them.
  const cn = ASKS.find(a => a.cmd.includes('brief-sport-contamination'))
  const CN_DIRTY = 'Everton maintains a 107.7 DRTG, best in the NBA, despite playing soccer tonight.'
  const CN_CLEAN = 'Arsenal sit second on goal difference after three matches.'
  const cnBrief = (text, written) => ({ brief_text: text, updated_at: written })

  check('contamination: a pre-fix dirty brief no longer pins it red',
    cn.landed({ results: [cnBrief(CN_DIRTY, '2026-08-22T10:00:00Z')] }) === null,
    'one never-regenerated brief keeps the ask "still generating" forever')

  check('contamination: a post-fix dirty brief IS still a defect',
    cn.landed({ results: [cnBrief(CN_DIRTY, '2026-08-23T09:00:00Z')] }) === false,
    'the gate softened the check into uselessness')

  check('contamination: a post-fix clean brief reads landed',
    cn.landed({ results: [cnBrief(CN_CLEAN, '2026-08-23T09:00:00Z')] }) === true,
    'a real cessation cannot be observed')

  check('contamination: pre-fix dirt beside post-fix clean reads landed',
    cn.landed({ results: [cnBrief(CN_DIRTY, '2026-08-22T10:00:00Z'),
                          cnBrief(CN_CLEAN, '2026-08-23T09:00:00Z')] }) === true,
    'history outvotes evidence — the exact shape that was stuck')

  check('contamination: one post-fix defect among post-fix clean is not landed',
    cn.landed({ results: [cnBrief(CN_CLEAN, '2026-08-23T09:00:00Z'),
                          cnBrief(CN_DIRTY, '2026-08-23T11:00:00Z')] }) === false,
    'a live defect hides behind clean siblings')

  check('contamination: a row with no timestamp cannot testify',
    cn.landed({ results: [cnBrief(CN_DIRTY, undefined)] }) === null,
    'a missing projection silently restores the ungated scan')

  check('contamination: updated_at beats created_at on a regenerated brief',
    cn.landed({ results: [{ brief_text: CN_CLEAN,
                            created_at: '2026-08-22T18:30:53Z',
                            updated_at: '2026-08-23T09:00:00Z' }] }) === true,
    'a brief regenerated clean after the fix is discarded by its stale created_at')

  // ── every verifier must prove it can fail ────────────────────────────────
  //
  // This closes the one failure the other guards leave standing: a probe that
  // RUNS and cannot discriminate. Four instances this month, and every one
  // shared a single property — IT HAD NEVER BEEN SHOWN TO FAIL:
  //
  //   an n=2 "CONFIRMED" reaching an outbox;
  //   a 5.4-point gap reported on n=16 and reversed at n=95;
  //   the contamination predicate that could never observe a cessation;
  //   a staged-claim scanner finding zero claims because it matched an
  //   invented convention instead of the observed one.
  //
  // That property is mechanical, so the gate is mechanical rather than a
  // doctrine about writing good tests. Each entry declares `mustFailOn` — a
  // known-bad payload — and this asserts the predicate does NOT return true for
  // it. A predicate that accepts its own negative control is vacuous, and every
  // green it has printed was uninformative.
  //
  // A MISSING `mustFailOn` IS ITSELF A FAILURE. Optional would make it the
  // field nobody fills in, which is exactly how Rule 74's "exact verify
  // commands" became prose nobody executed.
  for (const a of [...ASKS, ...LANDED]) {
    const predicate = a.landed ?? a.holds
    const has = Object.prototype.hasOwnProperty.call(a, 'mustFailOn')
    check(`${a.cmd}: declares a negative control`, has,
      'no mustFailOn — the predicate has never been shown to fail, so a pass proves nothing')
    if (!has) continue
    check(`${a.cmd}: rejects its own negative control`,
      predicate(a.mustFailOn) !== true,
      'the predicate ACCEPTS a known-bad payload — it is vacuous')
  }

  // BOTH lists, for the reason the soccer ask records below: this entry MOVED
  // to LANDED on 2026-08-27, and `ASKS.find` returns undefined rather than
  // failing, so a hard-coded list would have stopped exercising it silently at
  // the moment it mattered most. The predicate is `landed` in one list and
  // `holds` in the other; the question is identical.
  const coEntry = [...ASKS, ...LANDED].find(a => a.cmd.includes('closing-odds-capture'))
  const co = { landed: coEntry.landed ?? coEntry.holds }
  const gm = (sport, opening) => ({ sport, opening_odds: opening })
  const payload = games => ({ games: { regular: games } })

  check('closing-odds: a soccer game with an opening line reads LANDED',
    co.landed(payload([gm('EPL', '{"moneyline":{"home":-142}}')])) === true,
    'the condition the relay measured at EPL 4/5 does not read as landed')

  check('closing-odds: soccer served with NO opening line reads not-landed',
    co.landed(payload([gm('EPL', null), gm('La Liga', null)])) === false,
    'the pre-fix condition returning would pass unnoticed')

  check('closing-odds: an off-day is null, not a regression',
    co.landed(payload([gm('MLB', '{"moneyline":{"home":-110}}')])) === null,
    'a Monday with no soccer would report the fix as broken every week')

  check('closing-odds: an empty payload is null, not a regression',
    co.landed(payload([])) === null && co.landed({}) === null,
    'an unobservable run reads as a defect')

  check('closing-odds: unparseable opening_odds does not count as coverage',
    co.landed(payload([gm('EPL', 'not json')])) === false,
    'a corrupt column passes as a captured line')

  // 2026-11-10: the archive's only soccer rows were 17 EFL Trophy games, which the relay has never priced. This read `false` and failed the sentinel.
  check('closing-odds: a slate whose only soccer is a competition nobody prices is null, not a regression',
    co.landed(payload([gm('EFL Trophy', null), gm('EFL Trophy', null), gm('FA Cup', null)])) === null,
    'the 2026-11-10 false positive: a break-week midweek read as the fix regressing')

  check('closing-odds: an EPL game with no line beside unpriced cup games is still not-landed',
    co.landed(payload([gm('EPL', null), gm('FA Cup', null), gm('EFL Trophy', null)])) === false,
    'scoping the predicate to the ask must not blind it to the pre-fix condition')

  check('closing-odds: an unpriced cup game with a line cannot stand in for an EPL one',
    co.landed(payload([gm('EPL', null), gm('FA Cup', '{"moneyline":{"home":-110}}')])) === false,
    'a stray line on a competition outside the ask reads the ask as landed')

  check('closing-odds: one covered soccer game among uncovered ones is enough',
    co.landed(payload([gm('EPL', null), gm('La Liga', '{"moneyline":{}}')])) === true,
    'partial coverage reads as total failure — EPL measured 4 of 5, not 5 of 5')

  const cov = ASKS.find(a => a.route.startsWith('/quality/coverage'))
  check('the coverage predicate needs the route to actually answer',
    cov.landed({ ok: true, byDay: [] }) && !cov.landed({ ok: false }) && !cov.landed(null),
    'an error body or a null passes as the route existing')

  const sv = ASKS.find(a => a.ask.includes('scoring_version'))
  check('the scoring_version predicate needs the FIELD, not a non-empty result',
    sv.landed({ results: [{ id: 1, scoring_version: null }] }) &&
    !sv.landed({ results: [{ id: 1 }] }) && !sv.landed({ results: [] }),
    'presence of rows is being mistaken for presence of the column')

  // The column may legitimately be null on old rows; the ask is that it is
  // PROJECTED. Stated so the looser reading is not adopted by accident later.
  check('a projected-but-null scoring_version counts as landed',
    sv.landed({ results: [{ scoring_version: null }] }),
    'requiring a non-null value would keep the ask open forever on historical rows')

  check('no ask appears in both the open and landed lists',
    !ASKS.some(a => LANDED.some(l => l.cmd === a.cmd)),
    'an ask is being reported twice, in two different states')

  // ── the soccer three-way draw probe discriminates ──────────────────────────
  //
  // The ask lands when a soccer moneyline carries a `draw` key. A predicate that
  // returned `true` on the two-way {home, away} the relay serves today would
  // report the ask landed while soccer win probability is still un-renderable —
  // the false confidence this file exists to refuse. Exercised against the real
  // MLS shape, a with-draw shape, and an MLB-only slate that must read "no rows".
  // Looked up in BOTH lists, because this ask MOVED. It landed 2026-08-26 and
  // was promoted from ASKS to LANDED, and a self-test that hard-codes which list
  // an entry lives in stops exercising it the moment it is promoted — silently,
  // since `ASKS.find` simply returns undefined. The predicate is named `landed`
  // in one list and `holds` in the other; the question it answers is identical.
  const drawEntry = [...ASKS, ...LANDED].find(a => a.cmd.includes('soccer-three-way-odds'))
  const draw = drawEntry && { landed: drawEntry.landed || drawEntry.holds }
  const soccerGame = (sport, moneyline) =>
    ({ sport, opening_odds: JSON.stringify({ moneyline }) })
  const MLS_TWO_WAY = { games: { regular: [soccerGame('MLS', { home: 125, away: 180 })] } }
  const MLS_THREE_WAY = { games: { regular: [soccerGame('MLS', { home: 125, draw: 240, away: 180 })] } }
  const MLB_ONLY = { games: { regular: [soccerGame('MLB', { home: -104, away: -103 })] } }

  check('the draw probe reads the live two-way MLS moneyline as NOT landed',
    draw.landed(MLS_TWO_WAY) === false,
    'a {home, away} soccer line passes as though a draw were served')
  check('it reads a soccer moneyline carrying a draw key as landed',
    draw.landed(MLS_THREE_WAY) === true,
    'the with-draw shape the ask is for is not recognised as landed')
  check('an MLB-only slate is "no rows", not "not landed"',
    draw.landed(MLB_ONLY) === null,
    "a two-way sport that cannot draw drags the ask to 'not yet' from nothing to observe")
  check('an empty slate reports null (not observable), never a false not-landed',
    draw.landed({ games: { regular: [] } }) === null && draw.landed(null) === null,
    'an empty or missing payload reads as a defect instead of nothing to observe')
  check('one soccer game with a draw among two-way lines counts as landed',
    draw.landed({ games: { regular: [
      soccerGame('MLS', { home: 125, away: 180 }),
      soccerGame('La Liga', { home: -110, draw: 240, away: 260 }),
    ] } }) === true,
    'a single with-draw line is masked by the two-way ones around it')

  // ── the golf/tour ask ─────────────────────────────────────────────────────
  //
  // The null gate is the one that matters here. A PGA tournament runs roughly
  // 40 weeks a year and a given DATE carries a golf row far less often than
  // that, so without a denominator this ask would read "stopped" on almost
  // every run whether or not the relay had changed anything — green from
  // absence, which is the failure mode this whole file was written against.
  const tour = ASKS.find(a => a.cmd === 'CC-CMD-2026-08-25-golf-sport-label')
  const golfRow = { sport: 'golf', home: 'BMW Championship', away: 'R4', home_score: -17 }
  const tourRow = { sport: 'PGA Tour', home: null, away: null, home_score: -6, away_score: -6 }

  check('a date with a tournament and no mislabelled row reads stopped',
    tour.landed({ games: { regular: [golfRow] } }) === true,
    'the fixed state is not recognised')
  check('a date with a tournament AND a mislabelled row reads still generating',
    tour.landed({ games: { regular: [golfRow, tourRow] } }) === false,
    'the defect passes as fixed')
  check('a slate with no golf row is null, never a false stopped',
    tour.landed({ games: { regular: [{ sport: 'MLB', home: 'Reds', away: 'Cardinals' }] } }) === null &&
    tour.landed({ games: { regular: [] } }) === null && tour.landed(null) === null,
    'an off-week reads as evidence the fix landed, which is green from absence')
  // The pathological case: the walker's row present with NO golf row beside it.
  // It must NOT read null just because the denominator is missing -- a
  // mislabelled row is itself proof a tournament ran.
  check('a mislabelled row alone still reads as still generating',
    tour.landed({ games: { regular: [tourRow] } }) === false,
    'the defect hides behind its own missing denominator')

  // ── the contamination scanner discriminates ───────────────────────────────
  //
  // A stop-generating predicate that returned `true` on the defect would confirm
  // the ask landed while the relay still ships the falsehood — the exact
  // false-confidence this file exists to refuse. Exercised against the two real
  // cards the CC-CMD was filed on, plus clean prose that must not be flagged.
  const contam = ASKS.find(a => a.cmd.includes('brief-sport-contamination'))
  const EVERTON = 'Everton secured a 2-0 win, maintaining a 107.7 DRTG, best in the NBA, despite playing soccer tonight.'
  const BRENTFORD = 'Brentford leads Spurs 3-0 in the 58th minute. Both teams hold 0-0-0 records this season. The game remains a 0-0-0 stalemate in league standings.'
  const CLEAN = 'Arsenal beat Coventry 3-0 at the Emirates, Saka scoring in the 34th; Arsenal sit top of the table on goal difference.'
  const MID_SEASON = 'City are 5-2-1 and sit second, chasing the Champions League places.'
  // These fixtures gained a timestamp on 2026-08-23. The predicate now gates on
  // when a brief was WRITTEN, so a brief with no timestamp cannot testify about
  // a fix — that is asserted separately above. Here the subject is whether
  // soccerBriefDefect DISCRIMINATES, so every fixture is dated after the fix and
  // the gate is held constant.
  const POST = '2026-08-23T09:00:00Z'
  const dated = text => ({ brief_text: text, updated_at: POST })

  check('the contamination probe flags a soccer brief naming NBA/DRTG (not landed)',
    contam.landed({ results: [dated(EVERTON)] }) === false,
    'cross-sport vocabulary passes as clean')
  check('it flags a stated lead called a stalemate, and reads 0-0-0 as a record not a 0-0 score',
    contam.landed({ results: [dated(BRENTFORD)] }) === false,
    'the Brentford card passes, or 0-0-0 is misread as a level score')
  check('it is silent on a clean soccer brief that leads with table position',
    contam.landed({ results: [dated(CLEAN)] }) === true,
    'a clean brief is flagged — the check would nag the relay over nothing')
  check('a discriminating mid-season record (5-2-1) is NOT flagged — only the vacuous 0-0-0 is',
    contam.landed({ results: [dated(MID_SEASON)] }) === true,
    'the probe flags records generally rather than the wrong-stat 0-0-0 line')
  check('no EPL briefs this run reports null (not observable), never "still generating"',
    contam.landed({ results: [] }) === null,
    'an empty slate reads as a defect instead of as nothing to observe')
  check('a mixed batch with one contaminated brief is not landed',
    contam.landed({ results: [dated(CLEAN), dated(EVERTON)] }) === false,
    'one clean brief masks a contaminated one')

  // A3 stage 2: the figure-window record. LANDED 2026-12-19 and promoted from ASKS, so it is looked up in BOTH
  // lists (the lesson the closing-odds and three-way comments record: `ASKS.find` returns undefined rather than
  // failing, and a hard-coded list stops exercising an entry silently at the moment it is promoted). The
  // predicate is `landed` in one list and `holds` in the other.
  const fwEntry = [...ASKS, ...LANDED].find(a => a.cmd.includes('figure-window-record'))
  check('figure-window: the entry exists, so the rows below are exercising something',
    !!fwEntry && typeof (fwEntry.landed ?? fwEntry.holds) === 'function',
    'find returned nothing: every figure-window row below would throw or pass vacuously')
  check('figure-window: the entry is on the fatal list, once, and not still an open ask',
    LANDED.filter(a => a.cmd.includes('figure-window-record')).length === 1 &&
    !ASKS.some(a => a.cmd.includes('figure-window-record')),
    'a landed fact reported as open, or reported twice')
  const fw = { holds: fwEntry.landed ?? fwEntry.holds, route: fwEntry.route }
  const fwCov = (rows, compared, noComparator = rows - compared) =>
    ({ ok: true, coverage: { rows, compared, no_comparator: noComparator, sport_not_judged: rows - compared - noComparator, figures: 0, mislabels: 0 } })
  check('figure-window: judgeable rows and at least one compared holds',
    fw.holds(fwCov(9, 4)) === true,
    'the record being written with its comparator does not hold')
  // Real read, 2026-12-19, GET /quality/figure-window?date=2026-12-18&sport=NBA, the coverage object as served.
  check('figure-window: the real 2026-12-18 NBA read (24 of 24 compared) holds',
    fw.holds({ ok: true, coverage: { rows: 24, compared: 24, no_comparator: 0, sport_not_judged: 0, figures: 0, mislabels: 0 } }) === true,
    'the shape the relay actually served is not recognised')
  check('figure-window: judgeable rows and NONE compared is REGRESSED (the producer forwards no leaders)',
    fw.holds(fwCov(12, 0)) === false,
    'a producer that forwards nothing reads as holding, or as an off-day')
  check('figure-window: rows that are ALL sport-not-judged are null, not a regression',
    fw.holds(fwCov(9, 0, 0)) === null,
    'a date of soccer and college football alone fails the sentinel run')
  check('figure-window: a date with no rows is null, never a regression',
    fw.holds(fwCov(0, 0)) === null,
    'an NBA-free day reads as a defect')
  check('figure-window: the catch-all body and an empty body are REGRESSED, not null',
    fw.holds({ error: 'path-not-whitelisted' }) === false && fw.holds({}) === false && fw.holds(null) === false,
    'a route that stopped answering in the contracted shape reads as nothing to observe')
  check('figure-window: ok:false with coverage in it is REGRESSED',
    fw.holds({ ok: false, coverage: { rows: 9, compared: 4, no_comparator: 5 } }) === false,
    'a refused answer that happens to carry the counts reads as holding')
  check('figure-window: counts served as strings are REGRESSED, whichever one is the string',
    fw.holds({ ok: true, coverage: { rows: '9', compared: 4, no_comparator: 5 } }) === false &&
    fw.holds({ ok: true, coverage: { rows: 9, compared: '4', no_comparator: 5 } }) === false &&
    fw.holds({ ok: true, coverage: { rows: 9, compared: 4, no_comparator: '5' } }) === false,
    'a string "4" passes >= 1 in JavaScript and 4 + "5" is "45", so the route reads as holding')
  check('figure-window: the route names the path, exactly one UTC date and the NBA',
    /^\/quality\/figure-window\?date=\d{4}-\d{2}-\d{2}&sport=NBA$/.test(fw.route),
    `the sentinel would read ${fw.route}, which is not one date of the NBA record`)

  // A1 follow-on item 8: the briefs row's date. Still an open ask, so it is looked up in BOTH lists for the reason the
  // figure-window block gives (a hard-coded list stops exercising an entry silently at the moment it is promoted).
  const brEntry = [...ASKS, ...LANDED].find(a => a.cmd.includes('brief-row-date'))
  check('brief-row-date: the entry exists, so the rows below are exercising something',
    !!brEntry && typeof (brEntry.landed ?? brEntry.holds) === 'function',
    'find returned nothing: every brief-row-date row below would throw or pass vacuously')
  const br = brEntry.landed ?? brEntry.holds
  const brRow = (over = {}) => ({ brief_type: 'game_recap', source: 'cron', game_id: 'nhl:2026020561', date: '2026-12-19', created_at: '2026-12-19 02:46:49', ...over })
  check('brief-row-date: an nhl: cron recap written on the day AFTER the day it is filed under is LANDED',
    br({ briefs: [brRow({ created_at: '2026-12-20 02:46:49' })] }) === true,
    'the fix being live does not read as landed')
  check('brief-row-date: ONE such row among rows written on their own day is LANDED (the early games do not mask it)',
    br({ briefs: [brRow(), brRow({ game_id: 'nhl:2026020562' }), brRow({ game_id: 'nhl:2026020563', created_at: '2026-12-20 03:10:00' })] }) === true,
    'a day with early and late games reads as not yet')
  check('brief-row-date: the real pre-fix shape (written on the day it is filed under) is false, never landed',
    br({ briefs: [brRow()] }) === false,
    'the defect surviving reads as landed')
  check('brief-row-date: rows written on their own day are false, not null (rows exist)',
    br({ briefs: [brRow(), brRow({ game_id: 'nhl:2026020562' })] }) === false,
    'a day with recaps reads as nothing to observe')
  // THE REFUTED PREMISE, as a control: 63 of 496 cron recaps since 2026-12-06 were written on a later UTC day than their date
  // with the relay unchanged. They are keyed by an ESPN id, so they must not count.
  check('brief-row-date: an ESPN-keyed recap written on a later day (63 of 496 already, before the fix) is not evidence',
    br({ briefs: [brRow({ game_id: '401910146', sport: 'NBA', created_at: '2026-12-20 01:10:00' })] }) === null &&
    br({ briefs: [brRow(), brRow({ game_id: '401910146', created_at: '2026-12-20 01:10:00' })] }) === false,
    'the capture-first rows read as the fix landing, on the day this was written')
  check('brief-row-date: a completion-trigger or kv_sweep row is not written by the NHL-final site and does not count',
    br({ briefs: [brRow({ source: 'completion-trigger', created_at: '2026-12-20 02:00:00' })] }) === null &&
    br({ briefs: [brRow({ source: 'kv_sweep', created_at: '2026-12-20 02:00:00' })] }) === null,
    'another writer\'s late row reads as the fix landing')
  check('brief-row-date: a row that is not a game_recap does not count',
    br({ briefs: [brRow({ brief_type: 'pre_game', created_at: '2026-12-20 02:00:00' })] }) === null,
    'a pre-game brief written late reads as the fix landing')
  check('brief-row-date: a day with no nhl: cron recap is null (nothing to observe), never not-yet',
    br({ briefs: [] }) === null && br({ briefs: [{ brief_type: 'game_recap', source: 'cron', game_id: '401910146', date: '2026-12-19', created_at: '2026-12-19 03:00:00' }] }) === null,
    'an NHL-free day reads as the fix not yet landed')
  check('brief-row-date: the same day is not later (a row written at 23:59 on its own day)',
    br({ briefs: [brRow({ created_at: '2026-12-19 23:59:59' })] }) === false,
    'a same-day row reads as landed: the comparison is >= and not >')
  check('brief-row-date: a created_at or date that is not a day string does not count',
    br({ briefs: [brRow({ created_at: null }), brRow({ date: undefined, created_at: '2026-12-20 02:00:00' }), brRow({ created_at: 12345 }), brRow({ created_at: 'tomorrow' }), brRow({ date: 'yesterday', created_at: '2026-12-20 02:00:00' })] }) === false,
    'a malformed row reads as landed')
  check('brief-row-date: the catch-all body, an empty body and a body with no briefs array are false, never null',
    br({ error: 'path-not-whitelisted' }) === false && br({}) === false && br(null) === false && br({ briefs: null }) === false,
    'a route that stopped answering in the contracted shape reads as nothing to observe')
  check('brief-row-date: the route reads the briefs of one UTC date',
    /^\/context\/date\/\d{4}-\d{2}-\d{2}$/.test(brEntry.route),
    `the sentinel would read ${brEntry.route}, which is not one date's briefs`)

  // ── the three-state driver, which is what actually broke ──────────────────
  check('a predicate returning null reads NOT OBSERVABLE, not REGRESSED',
    landedVerdict(null) === 'no rows')
  check('undefined reads the same way — a predicate that forgets to return',
    landedVerdict(undefined) === 'no rows')
  check('false is the only REGRESSED',
    landedVerdict(false) === 'REGRESSED')
  check('true holds', landedVerdict(true) === 'holds')
  check('THE COLLAPSE IS DETECTED: the old `!verdict` test cannot tell them apart',
    !null === !false && landedVerdict(null) !== landedVerdict(false),
    'both were falsy, so an off-day and a regression were the same verdict')

  process.exit(summarize() === 0 ? 0 : 1)
}

let unreachable = 0
const rows = []

// Landed asks first: a regression is more urgent than a pending ask.
const regressed = []
const notObservable = []
let landedUnverified = 0
for (const a of LANDED) {
  try {
    const r = await fetch(`${RELAY}${a.route}`, { signal: AbortSignal.timeout(20000) })
    if (!r.ok) { landedUnverified++; continue }
    // THREE STATES, AND THIS LOOP USED TO DESTROY TWO OF THEM.
    //
    // Every `holds` predicate here documents a `null` return for "the route
    // answered but carried nothing to observe" — the soccer entry's own comment
    // says "an off-day is not a regression, and the fatal list must not fire on
    // a Monday". This was `if (!a.holds(j)) regressed.push(a)`, and `!null` is
    // `true`, so every one of those off-days was reported as REGRESSED and
    // failed the build.
    //
    // That is what the 2026-08-27 verdict was. 42 soccer games played and
    // SOCCER_SPORTS could see 7 of them, so the predicate returned its
    // not-observable answer honestly and this line turned it into a regression
    // against a landed fact. Two sessions were then spent asking whether the
    // relay's adapter had broken. It had not: `three-way-odds-check.mjs` proves
    // it deterministically on every deploy (deploy.yml:335, 12 assertions
    // including a two-outcome market yielding no draw) and has never failed.
    //
    // The discipline was written into the predicates and thrown away by their
    // caller. `== null` catches both null and undefined on purpose.
    const verdict = landedVerdict(a.holds(await r.json()))
    if (verdict === 'no rows') notObservable.push(a)
    else if (verdict === 'REGRESSED') regressed.push(a)
  } catch { landedUnverified++ }
}

// Field-appearance asks read LANDED / not yet. A cessation ask reads stopped /
// still gen, and has a third truth its predicate returns as `null`: the route
// answered but carried nothing to observe this run — not a confirmation and not
// a defect, so it must never masquerade as either.
const stateFor = (a, ok) => {
  if (ok === null || ok === undefined) return 'no rows'
  if (a.cessation) return ok ? 'stopped' : 'still gen'
  return ok ? 'LANDED' : 'not yet'
}

for (const a of ASKS) {
  try {
    const r = await fetch(`${RELAY}${a.route}`, { signal: AbortSignal.timeout(20000) })
    if (!r.ok) { rows.push({ ...a, state: `HTTP ${r.status}` }); unreachable++; continue }
    const j = await r.json()
    rows.push({ ...a, state: stateFor(a, a.landed(j)) })
  } catch (e) {
    rows.push({ ...a, state: `unreachable: ${String(e).slice(0, 50)}` })
    unreachable++
  }
}

console.log('\nCC-CMD follow-up — the observable consequence of each ask\n')

for (const a of LANDED) {
  const state = regressed.includes(a) ? 'REGRESSED'
    : notObservable.includes(a) ? 'no rows'
    : landedUnverified ? 'unverified' : 'holds'
  // (the three real states come from landedVerdict; `unverified` is the fourth
  //  and separate case, an HTTP failure, where no predicate ever ran)
  console.log(`  ${state.padEnd(10)} ${a.cmd}`)
  console.log(`             landed ${a.landedOn}, ${a.landedIn}`)
  console.log(`             ${a.note}`)
  console.log('')
}

for (const r of rows) {
  console.log(`  ${r.state.padEnd(10)} ${r.cmd}`)
  console.log(`             ask:   ${r.ask}`)
  console.log(`             probe: ${r.route}`)
  console.log(`             ${r.note}`)
  console.log('')
}

const landed = rows.filter(r => r.state === 'LANDED')
const stopped = rows.filter(r => r.state === 'stopped')
const stillGen = rows.filter(r => r.state === 'still gen')
const noRows = rows.filter(r => r.state === 'no rows')
const pending = rows.filter(r => r.state === 'not yet')

console.log(`  ${landed.length} landed, ${stopped.length} stopped, ` +
  `${pending.length + stillGen.length} pending, ${noRows.length} not observable this run, ` +
  `${unreachable} unverifiable\n`)

if (landed.length) {
  console.log('::notice::A filed CC-CMD has landed — the laboratory-side work it unblocks is now available.')
  for (const r of landed) console.log(`::notice::LANDED ${r.cmd}: ${r.ask}`)
  console.log('::notice::Move it to LANDED in this file so it stops being reported as news.')
}

// A cessation ask that now reads clean is reported, but NOT with the "promote to
// the fatal LANDED list" instruction. A field that appeared can be relied on and
// its disappearance is a regression; a defect that stopped appearing on one
// slate is not a fact to build on, and making its return a red build here would
// be turning the relay's backlog into laboratory pressure — the thing this file
// opens by refusing to do. So it stays in the open ASKS list, monitored, either way.
if (stopped.length) {
  for (const r of stopped) {
    console.log(`::notice::CLEAN THIS RUN ${r.cmd}: the returned soccer briefs carried none of the flagged defects.`)
  }
  console.log('::notice::A cessation ask stays in the open ASKS list — one clean slate is not a landed fact. Do NOT promote it to the fatal LANDED list.')
}

// A landed ask whose slate carried nothing to look at. Warned, never fatal: this
// is the state whose collapse into REGRESSED cost two sessions, and it must stay
// visible rather than silent, or the fix becomes "it went quiet" instead of "it
// was never observable".
if (notObservable.length) {
  for (const a of notObservable) {
    console.log(`::warning::NOT OBSERVABLE ${a.cmd} — ${a.route} answered, but this slate carried nothing the predicate could judge. Not a regression.`)
  }
}

// Fatal, and reported before the unreachable case, because a regression is a
// finding and "no probe ran" is only an absence of one.
if (regressed.length) {
  for (const a of regressed) {
    console.log(`::error::REGRESSED ${a.cmd} — landed ${a.landedOn}, no longer holds on ${a.route}`)
    console.log(`          ${a.note}`)
  }
  console.log('\n=== RESULT: FAIL — a landed ask stopped holding ===')
  process.exit(1)
}

// Unverifiable is the only failure. "Not landed" is someone else's backlog;
// "could not tell" is a broken probe, and a probe nobody notices is broken is
// how a follow-up quietly stops following up.
if (unreachable === rows.length) {
  if (TOLERATE) {
    console.log('::warning::every probe was unreachable; follow-up not verified this run')
    process.exit(0)
  }
  console.log('=== RESULT: FAIL — no ask could be checked at all ===')
  process.exit(1)
}

process.exit(0)
