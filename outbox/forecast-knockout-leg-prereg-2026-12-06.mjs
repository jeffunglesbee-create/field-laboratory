// THE PRE-REGISTERED RULE FOR A LEG-LEVEL 90-MINUTE LINE ON UEFA KNOCKOUT TIES: uefa-knockout-leg-v1. Written 2026-12-06 for docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md
// ("Addendum 2026-12-05 (night)" and the owner's UEFA brief "Pre-Registered Knockout Leg Line"). VERSION 1.
//
// THIS FILE, AT THE COMMIT THAT FIXES THIS VERSION, HOLDS THE RULE AND NO SCORING CODE. When it is committed nothing has been scored: no model number exists on any knockout leg. The data, the scorer and the
// runner come in separate commits made AFTER, each leaving the RULE block below byte-identical (its sha256 is printed by --print-rule-hash and recorded in the commit message of the commit that fixes the version).
//
//   Today:  node outbox/forecast-knockout-leg-prereg-2026-12-06.mjs --print-rule-hash     (prints the sha256 of the RULE block)
//           node outbox/forecast-knockout-leg-prereg-2026-12-06.mjs --print-rule          (prints the RULE block)
// The hash by hand:  sed -n '/^\/\/ ==== RULE BEGIN$/,/^\/\/ ==== RULE END$/p' outbox/forecast-knockout-leg-prereg-2026-12-06.mjs | head -c -1 | sha256sum     (sed prints a final newline; head -c -1 drops it).
// LICENCE of the match data (BSD, through the relay) is NOT assessed here (STANDARDS Rule 45): flagged for a human.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const SELF_PATH = fileURLToPath(import.meta.url)
const sha256 = b => createHash('sha256').update(b).digest('hex')

// ==== RULE BEGIN
// uefa-knockout-leg-v1, VERSION 1, written 2026-12-06. The block's bytes are the text from the first character of the line that opens it (the RULE BEGIN marker line) to the last character of the line that
// closes it (the RULE END marker line), lines joined with LF, no trailing newline; the file is ASCII only; each marker line occurs exactly once in the file as a whole line.
//
// AUTHORITY. Owner, 2026-12-06: "for pre-registering, go with Claude's best recommendations and explain what they are", and, on the order of work, that writing this rule block "settles ruling (a)" without
// changing origin/main until verify-full has finished. Read here, and recorded as a reading and not as the owner's words: the knockout leg line of the owner's brief is pre-registered by this rule and is judged by
// its verdict alone. BUILD permits the card-path change of the brief; DO NOT BUILD means knockout-tie forecasts stay under "Not in scope" of the CC-CMD. This rule does not test the bracket view as a view.
//
// WHAT IS TESTED. ONE gating hypothesis: candidate U = uefa-table-v1 (src/Forecast.fs: UEFA_HOME_ADVANTAGE 1.34, UEFA_SCALE 1.97, UEFA_DRAW_SHARE 0.18, K = 3, rating = points per game + 0.25 * goal difference per
// game + 0.10 * goals for per game), CONSTANTS FROZEN, scored on the 90-minute result of each leg of two-legged UEFA knockout ties, from the side of that leg's own home club, against a table-free base rate. There is exactly one gating candidate because
// every added hypothesis spends the same alpha: with two, each would need a stricter bar and the test, already weak (see POWER), would be weaker. U is the one built into the league-phase card path, whose constants were
// fitted on UEFA matches, and whose entry point (Forecast.uefaForecastFor) is the one the brief's BUILD path edits.
// REPORTED, NOT GATING: candidate S = scoreline-poisson-v1 (src/SeasonForecast.fs: muH 0.487, muA 0.255, cAtt 0.811, cDef 0.648, m 3.937, mu0 1.417763157894737, fitted on EPL 2021-22 and 2022-23, no UEFA
// match). It is scored by the same statistic on the same legs and its numbers are printed beside U's. Its role is a measurement: src/SeasonForecast.fs `simulateUefaKnockouts` already applies these EPL constants to
// UEFA clubs and no UEFA match has tested that transfer. S cannot make a verdict BUILD, and a verdict of DO NOT BUILD for U is not changed by S. If S does better than U the finding is reported and a new rule is
// a new decision.
//
// THE TEST SET. The events of data/uefa-knockout-bsd-2025-26.json (sha256 and size below) whose stage is not 'final': the playoff round, round of 16, quarterfinals and semifinals of the three competitions, 132 legs
// in 66 ties (66 first legs, 66 second legs; a leg is a second leg iff previous_leg_event_id is set, the tie is identified by its first leg's event id). The three finals are single neutral-ground matches and are
// excluded from every gating number (home advantage does not apply) and reported on their own line. THE TARGET is the 90-minute result of the leg from the event's home_score and away_score (BSD's row, which the
// capture of 2026-12-05 established to be the 90-minute score: the rule "row + extra_time_score = BSD's head_to_head copy" held on 135 of 135 events and on 7 of 7 events with extra-time goals, and the 9 second legs level
// on aggregate after 90 minutes are exactly the 9 with extra time or a shootout set), coded 0 home win, 1 draw, 2 away win. The archive's stored scores are NOT used as a target (they are the 120-minute score on 7 of 7
// matches with extra-time goals).
//
// THE INPUTS. For each club, the final league-phase table row of the SAME competition and season, frozen at the end of the league phase (before any knockout match): played g, points (3 / 1 / 0), goals for gf, goals
// against ga, from the finished events with stage 'league-phase' of data/uefa-league-phase-bsd-2025-26.json (BSD, 90-minute scores, which are the final scores because a league-phase match has no extra time). The
// same BSD source supplies both inputs and outcomes, so clubs are joined by BSD team id and no name is matched. A club of the test set that has no row in its competition's table, or fewer than K = 3 played, STOPS
// the run at G3 (no leg is dropped silently). The table is not updated by knockout matches (a stated limit: a quarterfinalist's rating is its league-phase rating).
//   U:  gap = rating(home) - rating(away);  pH = (1 - share) * logistic((gap + home) / scale);  pD = share;  pA = 1 - share - pH.   rating(x) = pts/g + 0.25 * (gf - ga)/g + 0.10 * gf/g.
//   S:  alpha_i = (gf_i + m * mu0) / (g_i + m);  delta_i = (ga_i + m * mu0) / (g_i + m);  lambdaH = exp(muH + cAtt * ln(alpha_h / mu0) + cDef * ln(delta_a / mu0));  lambdaA = exp(muA + cAtt * ln(alpha_a / mu0) + cDef * ln(delta_h / mu0));
//       P(x, y) = Pois(x | lambdaH) * Pois(y | lambdaA) for x, y = 0..12, divided by the sum over that 13 x 13 grid;  pH = sum over x > y, pD = sum over x = y, pA = sum over x < y.
// THE BASE RATE. [122, 43, 69] / 234 for home win, draw, away win: the frozen base rate of outbox/forecast-replicate-uefa-2026-11-28.mjs (baseCounts and baseN, stated there to be the counts of the 234 eligible 2025-26
// league-phase forecasts of the 2026-11-27 fit; the fit's own artifact, outbox/forecast-fit-uefa-2026-11-27.txt, prints base shares 0.521 / 0.184 / 0.295, which are 122, 43 and 69 over 234 to three places; this rule did
// not recount them). It is known before every knockout match, needs no knockout outcome, and is the same benchmark in every look.
//
// THE STATISTIC. Brier = sum over the three outcomes of (p_k - 1[k = y])^2 (the uniform forecast scores 0.6667). D_i = Brier(U, leg i) - Brier(BASE, leg i); negative favours U. z = mean(D) / SE, where SE is
// CLUSTERED BY TIE (the two legs of a tie share both clubs and are not independent): SE = sqrt( sum over ties t of ( sum over the legs i of t of (D_i - mean(D)) )^2 ) / n, n the number of legs, no small-cluster
// correction (CR0). The cell statistics of G1 are the plain paired z, mean(D) / (sd(D) / sqrt(n_cell)), sd with n_cell - 1, within the cell. The home-win slope of G2 is the coefficient c1 of the logistic regression
// of 1[home win] on [1, logit(pH of U)], Newton's method from (0, 1), at most 100 iterations, stopping when the step is below 1e-12, its standard error sqrt(i00 / det) of the information matrix at the solution
// (the slope of outbox/forecast-replicate-uefa-2026-11-28.mjs, homeSlope in scripts/uefa-replicate-score.mjs); a run that does not converge is not a number and fails G2.
//
// TWO LOOKS, THE ALPHA OF THE REPLICATION RULE (one-sided 0.05 in all: 0.0125 spent at Look 1, 0.0375 at Look 2, the bars of outbox/forecast-replicate-uefa-2026-11-28.mjs).
//   LOOK 1: the 132 legs of 2025-26. If z <= -2.241402728: go to G1 and G2; both pass: BUILD, otherwise DO NOT BUILD. If z > -2.241402728: CONTINUE TO LOOK 2 (this is not a failure and not a verdict).
//   LOOK 2 (only after CONTINUE TO LOOK 2): the 132 legs of 2025-26 and the legs of the 2024-25 knockout rounds, pooled, scored by the SAME frozen constants, base rate and statistic, the 2024-25 inputs being
//     that season's own league-phase final tables (BSD, the same capture rule; the format's size is 144 + 45, 144 + 45 and 108 + 45 events for league ids 7, 8 and 83, the 189, 189 and 153 per competition that
//     an ESPN read-only dry run recorded for 2024-25: an inherited count, not read from BSD). If pooled z <= -1.780464342: G1 and G2 on the pooled legs; both pass: BUILD, otherwise DO NOT BUILD. If z > -1.780464342: DO NOT BUILD. The 2024-25 bundle is captured and committed
//     only after a CONTINUE TO LOOK 2 and before it is scored; its date list is not fixed here (a request budget is measured first, STANDARDS Rule 78).
//   AFTER LOOK 2, OR AFTER ANY VERDICT OTHER THAN CONTINUE TO LOOK 2, NO FURTHER LOOK: no leg of either season is scored again under another candidate, constant, cell or bar. Any revision is a new decision with new
//   matches to read.
// G1 (no cell clearly worse than the base rate): the two cells 'Leg 1' and 'Leg 2' each have a finite paired z <= +1.0. G2 (calibration): the home-win slope and its SE are finite, SE > 0, and |slope - 1| <= 1.96 * SE.
// G3 (integrity; a failure STOPS the run, it is not a verdict, and is repaired in the TOOLING, never in this rule, at most 2 repairs per look, the third stop being NO VERDICT; a stop that tooling cannot repair because a count or hash written here is itself wrong ends this version unscored, and a version 2 is then a new decision made before any leg is scored): (a) the knockout bundle's sha256
//   and byte count equal those below, it holds 135 events, 132 of stage other than 'final', 66 second legs, every second leg's first leg present with the teams swapped, 3 finals, every event finished; (b) the
//   league-phase bundle (NOT YET READ from BSD when this rule is fixed; the counts are the archive's, read from ARCHIVE_DB on 2026-12-05 and again on 2026-12-06: 144, 144 and 108 league-phase rows, none unscored) holds 144, 144 and 108 finished events for league ids 7, 8 and 83, each competition has 36 clubs, every club has played 8, 8 and 6, and its data commit message records
//   `bundle sha256: <64 hex> <bytes> bytes <path>` equal to the bytes read; (c) every club of every leg has a table row with g >= 3; (d) this block's sha256 equals the one recorded in the commit message of the
//   commit that fixed this version; (e) the scorer and runner commits, the two bundles and this rule each precede the run's checkout, and the run is made on a runner; (f) an independent recomputation, sharing
//   no code with the scorer, agrees with the run on z, both cell z values, the slope and its SE to 1e-9; the verdict stands only with that agreement.
//
// REPORTED, NEVER GATING (printed with their n): S's Brier, z and slope beside U's; U and S per competition and per stage; the base rate's Brier; observed home, draw, away shares of the legs against U's mean
// predicted shares; the three finals; log loss of U, S and the base rate; the iid z beside the clustered z.
//
// SEEN, BEFORE THIS RULE (what the author read, so a reader can judge what could have steered it; each list below was recomputed from the committed bundle and from the session's own probe results on 2026-12-06).
//   2025-26 bundle: the aggregate 90-minute results of the 135 events (home win 62, draw 23, away win 50, finals included), 10 extra-time events (7 with extra-time goals, 3 goalless followed by a shootout), and the
//   scores of the matches named in the capture's output. LEGS OF THE 132 WHOSE SCORES WERE DISPLAYED: 19 (ids 7378 to 7385, both legs of the four Champions League playoff ties of 2026-02-18 and 2026-02-24;
//   7585 and 7589, Real Madrid-Manchester City, round of 16; and the nine legs that went to extra time or a shootout: 7387, 7573, 7574, 7578, 7588, 7606, 7609, 225646, 225675). The first legs of those nine ties MAY ALSO HAVE
//   BEEN DISPLAYED (not recorded), so the bound is 28 of 132 legs at Look 1. The scores of the three finals (206891, 206718, 225663) were displayed; the finals are not gating.
//   2024-25: ten knockout events (ids 304580 and 304613 to 304621: both legs of the five Champions League playoff ties Manchester City-Real Madrid, Celtic-Bayern, Monaco-Benfica, Club Brugge-Atalanta, Milan-Feyenoord)
//   and their scores, so at most 10 of the legs of Look 2's 2024-25 half. League-phase matches displayed (these are inputs, not outcomes of this test): 2025-26 ids 2177, 2182, 2088; 2024-25 id 304519.
//   This list is what the author could recover from this session's probe results and the capture's output: a lower bound on what was seen, not a proof that nothing else was.
//   No model was run on any leg. NOTHING IS EXCLUDED for having been seen: the models are frozen and no design choice above used a leg's result, but the numbers above are stated so the verdict can be discounted.
//   The constants of U were fitted on 2025-26 league-phase matches (outbox/forecast-fit-uefa-2026-11-27.mjs, 234 eligible forecasts) and replicated on 2024-25 league-phase matches (run 46110744155): the inputs and the
//   base rate here come from that same league phase, the knockout results are in neither fit.
//
// POWER, DISCLOSED BEFORE ANY NUMBER. In the cross-validation of the 2026-11-27 fit, U scored 0.5858 against the base rate's 0.6174 (n 234, paired z -2.29), a difference of 0.0316 whose paired standard deviation
// was 0.211. If that difference carried over to knockout legs unchanged, 132 legs would give an expected z of about -1.72 (iid; the tie clustering can only widen the standard error), so the chance of passing the
// Look 1 bar -2.2414 is about 30%; pooled over about 264 legs the expected z is about -2.43 and the chance of passing the Look 2 bar -1.7805 is about 74%. These are the chances of clearing the z bar alone; G1 and G2 must also pass for BUILD. Knockout clubs are the clubs that advanced from each league phase, so
// their ratings are likely closer together than the whole field's (an expectation, not measured here) and the true difference is more likely smaller than larger. A verdict of DO NOT BUILD is therefore NOT evidence that the table has no skill on knockout legs; it is the statement
// that this test, with this n, did not show it.
//
// LIMITS. The ratings are frozen at the end of the league phase; a second leg is forecast without the first leg's result or the aggregate (the Leg 1 and Leg 2 cells exist to show whether that matters); the
// home advantage of U (1.34) was fitted on league-phase matches; BSD is the single source of both inputs and outcomes; the 90-minute target is established for 2025-26 by the two checks above and is not checked
// against a source other than BSD.
const RULE = {
  id: 'uefa-knockout-leg-v1',
  version: 1,
  candidate: { id: 'uefa-table-v1', constants: { home: 1.34, scale: 1.97, share: 0.18 }, weights: { gd: 0.25, gf: 0.10 }, K: 3 },
  reported: { id: 'scoreline-poisson-v1', constants: { muH: 0.487, muA: 0.255, cAtt: 0.811, cDef: 0.648, m: 3.937, mu0: 1.417763157894737, maxGoals: 12 } },
  baseCounts: [122, 43, 69],
  baseN: 234,
  knockoutBundle: { path: 'data/uefa-knockout-bsd-2025-26.json', sha256: 'e8bb88575248a8b75f8c3c5f8de9d7832aecab9e3477181d418f74d2e561cf7e', bytes: 82754, events: 135, legs: 132, ties: 66, finals: 3 },
  leaguePhaseBundle: { path: 'data/uefa-league-phase-bsd-2025-26.json', stage: 'league-phase', events: { 7: 144, 8: 144, 83: 108 }, gamesPerClub: { 7: 8, 8: 8, 83: 6 }, clubsPerCompetition: 36 },
  bsdLeagueIds: { 'UEFA Champions League': 7, 'UEFA Europa League': 8, 'UEFA Europa Conference League': 83 },
  look1: { alpha: 0.0125, z: -2.241402728, season: '2025-26' },
  look2: { alpha: 0.0375, z: -1.780464342, season: '2024-25' },
  cells: ['Leg 1', 'Leg 2'],
  foldMaxZ: 1.0,
  slopeSigma: 1.96,
  slopeStepTol: 1e-12,
  slopeMaxIter: 100,
  repairsPerLook: 2,
  recomputeTol: 1e-9,
}
// m = { integrityOk, z, cells: [{ name, z }], slope, slopeSE }: z is the TIE-CLUSTERED paired z of U against the base rate over the legs of the look (Look 1: the 132 legs of 2025-26; Look 2: the pooled legs).
// decide is called with integrityOk true after G3 has passed; every comparison is made on a finite number and any other input lands on a named failure.
const fin = v => typeof v === 'number' && Number.isFinite(v)
function decide(look, m) {
  if (look !== 1 && look !== 2) return { verdict: 'NO VERDICT', failed: ['the look is neither 1 nor 2'] }
  if (m === null || typeof m !== 'object') return { verdict: 'NO VERDICT', failed: ['there is no measurement'] }
  if (m.integrityOk !== true) return { verdict: 'STOPPED AT G3', failed: ['a G3 integrity check failed (the caller names the stop with stopVerdict)'] }
  if (!fin(m.z)) return { verdict: 'NO VERDICT', failed: ['z is not a finite number'] }
  const bar = look === 1 ? RULE.look1.z : RULE.look2.z
  if (!(m.z <= bar)) return { verdict: look === 1 ? 'CONTINUE TO LOOK 2' : 'DO NOT BUILD', failed: [`tie-clustered paired z ${m.z} is not <= ${bar}`] }
  const failed = []
  const names = Array.isArray(m.cells) ? m.cells.map(c => (c !== null && typeof c === 'object' ? c.name : undefined)) : []
  if (!(names.length === RULE.cells.length && RULE.cells.every(n => names.filter(x => x === n).length === 1))) failed.push('G1 the cells are not Leg 1 and Leg 2')
  else for (const c of m.cells) if (!(fin(c.z) && c.z <= RULE.foldMaxZ)) failed.push(`G1 ${c.name}: paired z ${c.z} is not a finite number <= ${RULE.foldMaxZ}`)
  if (!(fin(m.slope) && fin(m.slopeSE) && m.slopeSE > 0 && Math.abs(m.slope - 1) <= RULE.slopeSigma * m.slopeSE)) failed.push(`G2 home-win slope ${m.slope} (SE ${m.slopeSE}) is not a finite number within ${RULE.slopeSigma} SE of 1`)
  return { verdict: failed.length === 0 ? 'BUILD' : 'DO NOT BUILD', failed }
}
// stops: the number of stops at G3 of one look, this one included (a positive integer): the first two stops are not a verdict, the third is NO VERDICT.
function stopVerdict(stops) {
  if (!Number.isInteger(stops) || stops < 1) throw new Error('stops must be a positive integer')
  return stops > RULE.repairsPerLook ? 'NO VERDICT' : 'STOPPED AT G3'
}
// ==== RULE END

const src = fs.readFileSync(SELF_PATH, 'utf8')
const lines = src.split('\n')
const beginAt = lines.map((l, i) => (l === '// ==== RULE BEGIN' ? i : -1)).filter(i => i >= 0)
const endAt = lines.map((l, i) => (l === '// ==== RULE END' ? i : -1)).filter(i => i >= 0)
const ruleBlock = beginAt.length === 1 && endAt.length === 1 && endAt[0] > beginAt[0] ? lines.slice(beginAt[0], endAt[0] + 1).join('\n') : null
const ruleBlockSha256 = ruleBlock === null ? null : sha256(ruleBlock)
const MARKER_LINES = { begin: beginAt.length, end: endAt.length }
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(SELF_PATH)) {
  const argv = process.argv.slice(2)
  if (ruleBlock === null) { console.error(`the RULE block is missing or its marker lines do not each occur once (${JSON.stringify(MARKER_LINES)})`); process.exit(2) }
  if (argv.includes('--print-rule-hash')) { console.log(`${ruleBlockSha256}  RULE block, ${ruleBlock.length} characters`); process.exit(0) }
  if (argv.includes('--print-rule')) { console.log(ruleBlock); process.exit(0) }
  console.error('This file holds only the rule: nothing is collected, scored or fitted here. Use --print-rule-hash or --print-rule.')
  process.exit(2)
}
export { RULE, decide, stopVerdict, ruleBlock, ruleBlockSha256, MARKER_LINES }
