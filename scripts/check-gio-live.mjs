#!/usr/bin/env node
// check-gio-live.mjs: reads the object `scripts/gio-lib.mjs --live` printed and says whether it is a well-formed `field.gio.v1`
// for the event that was asked for. Run by .github/workflows/gio-live-probe.yml on a runner (the sandbox cannot reach the deployed relay).
//
// What it checks, each against the shape assembleGio in gio-lib.mjs produces:
//   1. schema is exactly `field.gio.v1`
//   2. provenance.sources.slate is `ok` (a game was found, so the slate answered)
//   3. provenance.sources.context is one of ok | not_archived | unavailable, and .summary is one of ok | unavailable
//   4. espnEventId equals the event that was asked for
//   5. both competitors carry a name
//   6. context.briefType is present, a string or null, and null whenever context.brief is not a text
//   7. (2026-12-16, source-resilience Phase 4) the fields the relay's route has served since 2026-12-15, each checked WHEN PRESENT, because older committed evidence predates them
//      (`{ requireGroups: true }`, or `--require-groups`, makes their absence a failure, for a producer known to be current):
//        identity            espn and bsd are one of the relay's statuses, providerIds carries espn, nhle and bsd (a string or null), and the object's espnEventId is providerIds.espn
//        provenance.sources  nhl, bsd and scoreboard (2026-12-17: ESPN's scoreboard roof flag, asked for a hockey game), when present, are ok or unavailable
//        provenance.groups   all nine groups, each with a state of ok | unavailable | not_applicable | not_attempted, a named source when ok and none when not, and a state that
//                            AGREES with the value beside it: no zero for a number no source sent (injuries not ok => injuriesCount is null), no value under a state that says there is none,
//                            no group sourced from a source whose own state says it did not answer
// It does NOT judge the content (scores, odds, leaders): the committed object is the evidence and a reader judges it.
//
// Usage:  node scripts/check-gio-live.mjs <file.json> --event <espn event id> [--require-groups]
//         node scripts/check-gio-live.mjs --self-test   (a good object passes; each broken one must fail, by name, the rules of 1 to 6 and of 7; legitimate variants pass; four non-objects fail)
import { readFileSync } from 'node:fs'
import { isMain } from './checks.mjs'

const CONTEXT_STATES = ['ok', 'not_archived', 'unavailable']
const SUMMARY_STATES = ['ok', 'unavailable']
// The relay's enumerations (field-relay-nba CONTRACTS.md, the GIO section; src/gio-identity.js for the ESPN statuses, src/gio-v1.js for the rest).
const ADAPTER_STATES = ['ok', 'unavailable']
// `empty` (step 2b): the source was asked and answered "none". Only the `scoring` group can say it: two empty lists sit beside it, and it names its source as `ok` does.
const GROUP_STATES = ['ok', 'empty', 'unavailable', 'not_applicable', 'not_attempted']
const IDENTITY_ESPN = ['slate', 'archive_twin', 'not_attempted', 'none', 'ambiguous', 'start_mismatch', 'lookup_failed']
const IDENTITY_BSD = ['archive_stored', 'none', 'lookup_failed', 'not_attempted', 'not_applicable']
export const GROUP_NAMES = ['identity', 'venue', 'broadcast', 'linescores', 'leaders', 'market', 'injuries', 'series', 'brief']
// Step 2a (2026-12-23): the scoreboard's groups. Required only of a producer known to be current (requireGroups), checked whenever present, as the unavailable-players keys are.
export const BOARD_GROUP_NAMES = ['scoreboard', 'team', 'probables', 'status', 'situation', 'scoring']
// Fetch times (2026-12-25): those groups carry `fetchedAt`, an ISO time exactly where the group names a source.
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/
// Step 6 (2026-12-24): each side's box score. Required only of a producer known to be current, checked whenever present.
export const STATISTICS_GROUP_NAMES = ['statistics']
// A group's source names where the value came from; the one that is an upstream with its own state in provenance.sources must have answered.
const SOURCE_STATE = { espn_summary: s => s.summary, nhl_native: s => s.nhl, bsd: s => s.bsd }
const idOrNull = v => v === null || typeof v === 'string'

export function checkGio(gio, eventId, { requireGroups = false } = {}) {
  const fails = []
  if (!gio || typeof gio !== 'object') return ['not an object']
  if (gio.schema !== 'field.gio.v1') fails.push(`schema is ${JSON.stringify(gio.schema)}, not "field.gio.v1"`)
  const src = gio.provenance?.sources
  if (!src) fails.push('provenance.sources is missing')
  else {
    if (src.slate !== 'ok') fails.push(`provenance.sources.slate is ${JSON.stringify(src.slate)}, not "ok"`)
    if (!CONTEXT_STATES.includes(src.context)) fails.push(`provenance.sources.context is ${JSON.stringify(src.context)}`)
    if (!SUMMARY_STATES.includes(src.summary)) fails.push(`provenance.sources.summary is ${JSON.stringify(src.summary)}`)
  }
  if (eventId !== undefined && String(gio.espnEventId) !== String(eventId)) {
    fails.push(`espnEventId is ${JSON.stringify(gio.espnEventId)}, asked for ${JSON.stringify(String(eventId))}`)
  }
  for (const side of ['away', 'home']) {
    if (!gio.competitors?.[side]?.name) fails.push(`competitors.${side}.name is missing`)
  }
  // The type of the brief is served beside its text (owner, 2026-12-15: "Besides the text"): the key is there, it is a string or null, and a type with no text is not a thing.
  const ctx = gio.context
  if (!ctx || typeof ctx !== 'object') fails.push('context is missing')
  else if (ctx.briefType === undefined) fails.push('context.briefType is missing')
  else if (ctx.briefType !== null && typeof ctx.briefType !== 'string') fails.push(`context.briefType is ${JSON.stringify(ctx.briefType)}, not a string or null`)
  else if (ctx.briefType !== null && (typeof ctx.brief !== 'string' || ctx.brief === '')) fails.push('context.briefType is set but context.brief is not a text: a type with no text')
  checkIdentity(gio, fails, requireGroups)
  checkSources(gio, fails)
  checkGroups(gio, fails, requireGroups)
  checkUnavailable(gio, fails, requireGroups)
  checkBoard(gio, fails, requireGroups)
  checkStatistics(gio, fails, requireGroups)
  return fails
}

// The scoreboard facts (relay CONTRACTS.md, "The scoreboard facts", 2026-12-23): each side's short name, rank, records and probable, and the round and note. An absent value is null,
// never "" or 0; a group that is not ok has nothing beside it.
const textOrNull = v => v === null || (typeof v === 'string' && v !== '')
const RECORD_KEYS = ['total', 'home', 'road', 'conference']
const exactly = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join() === [...keys].sort().join()
function checkBoard(gio, fails, require) {
  const sides = ['away', 'home'].map(side => [side, gio.competitors?.[side] ?? {}])
  const current = sides.some(([, c]) => 'shortName' in c) || 'round' in (gio.context ?? {})
  if (!current) { if (require) fails.push('the scoreboard facts (competitors.*.shortName, rank, records, probable; context.round, note) are missing'); return }
  for (const [side, c] of sides) {
    for (const k of ['shortName', 'rank', 'records', 'probable']) if (!(k in c)) fails.push(`competitors.${side}.${k} is missing`)
    if ('shortName' in c && !textOrNull(c.shortName)) fails.push(`competitors.${side}.shortName is ${JSON.stringify(c.shortName)}, not a text or null`)
    if ('rank' in c && !(c.rank === null || (Number.isInteger(c.rank) && c.rank >= 1 && c.rank <= 25))) fails.push(`competitors.${side}.rank is ${JSON.stringify(c.rank)}, not 1 to 25 or null`)
    const r = c.records
    if (r !== undefined && r !== null && !(exactly(r, RECORD_KEYS) && RECORD_KEYS.every(k => textOrNull(r[k])) && RECORD_KEYS.some(k => r[k] !== null))) fails.push(`competitors.${side}.records is ${JSON.stringify(r)}: the four keys, each a text or null, at least one a text, or null`)
    const p = c.probable
    if (p !== undefined && p !== null && !(exactly(p, ['player', 'wins', 'losses', 'era']) && typeof p.player === 'string' && p.player !== '' && ['wins', 'losses', 'era'].every(k => textOrNull(p[k])))) fails.push(`competitors.${side}.probable is ${JSON.stringify(p)}: a named player with wins, losses and era each a text or null, or null`)
  }
  for (const k of ['round', 'note']) if (!(k in (gio.context ?? {})) || !textOrNull(gio.context[k])) fails.push(`context.${k} is ${JSON.stringify(gio.context?.[k])}, not a text or null`)
}

function checkIdentity(gio, fails, require) {
  const id = gio.identity
  if (id === undefined) { if (require) fails.push('identity is missing'); return }
  if (!id || typeof id !== 'object') { fails.push('identity is not an object'); return }
  if (!IDENTITY_ESPN.includes(id.espn)) fails.push(`identity.espn is ${JSON.stringify(id.espn)}, not one of ${IDENTITY_ESPN.join(' | ')}`)
  if (!IDENTITY_BSD.includes(id.bsd)) fails.push(`identity.bsd is ${JSON.stringify(id.bsd)}, not one of ${IDENTITY_BSD.join(' | ')}`)
  const p = id.providerIds
  if (!p || typeof p !== 'object') { fails.push('identity.providerIds is missing'); return }
  for (const k of ['espn', 'nhle', 'bsd']) if (!idOrNull(p[k])) fails.push(`identity.providerIds.${k} is ${JSON.stringify(p[k])}, not a string or null`)
  if ((gio.espnEventId ?? null) !== (p.espn ?? null)) fails.push(`espnEventId ${JSON.stringify(gio.espnEventId)} is not identity.providerIds.espn ${JSON.stringify(p.espn)}`)
  if (['slate', 'archive_twin'].includes(id.espn) && !(typeof p.espn === 'string' && p.espn)) fails.push(`identity.espn is ${id.espn} but identity.providerIds.espn is ${JSON.stringify(p.espn)}, not an event id`)
  if (!['slate', 'archive_twin'].includes(id.espn) && p.espn) fails.push(`identity.espn is ${id.espn} but identity.providerIds.espn is ${JSON.stringify(p.espn)}`)
  if ((id.bsd === 'archive_stored') !== /^\d+$/.test(String(p.bsd ?? ''))) fails.push(`identity.bsd is ${id.bsd} and identity.providerIds.bsd is ${JSON.stringify(p.bsd)}: a stored id and an id must go together`)
}

function checkSources(gio, fails) {
  const src = gio.provenance?.sources
  if (!src) return
  for (const k of ['nhl', 'bsd', 'scoreboard']) if (k in src && !ADAPTER_STATES.includes(src[k])) fails.push(`provenance.sources.${k} is ${JSON.stringify(src[k])}, not ok | unavailable`)
}

// What each group's `ok` means about the value beside it. A group that is not ok must leave that value absent (null, or an empty list), and an ok group must have it.
const HAS = {
  venue: g => Boolean(g.venue?.name),
  broadcast: g => Array.isArray(g.broadcast?.streams) && g.broadcast.streams.length > 0,
  // an empty list is no value: the relay's slate gives [] for a game not started (read live 2026-12-16, an NBA and a CBB pre game), beside a not_applicable group
  linescores: g => [g.competitors?.away?.linescores, g.competitors?.home?.linescores].some(l => Array.isArray(l) && l.length > 0),
  leaders: g => Array.isArray(g.leaders) && g.leaders.length > 0,
  market: g => g.market != null,
  injuries: g => g.context?.injuriesCount != null,
  series: g => typeof g.context?.seasonSeriesSummary === 'string' && g.context.seasonSeriesSummary !== '',
  brief: g => typeof g.context?.brief === 'string' && g.context.brief !== '',
  team: g => ['away', 'home'].some(x => (g.competitors?.[x]?.shortName ?? g.competitors?.[x]?.rank ?? g.competitors?.[x]?.records ?? null) !== null),
  probables: g => ['away', 'home'].some(x => (g.competitors?.[x]?.probable ?? null) !== null),
  status: g => (g.status ?? null) !== null,
  situation: g => (g.situation ?? null) !== null,
  scoring: g => (g.scoring ?? null) !== null,
  statistics: g => ['away', 'home'].some(x => (g.competitors?.[x]?.statistics ?? null) !== null),
}
// The `scoreboard` group is the read itself: ok with no round and no note is ordinary, and a read that is not ok leaves every field it feeds null.
// Goals, cards and a shootout's totals have a second source: BSD's incidents can give them when the scoreboard gave none, and the scoring group then says `bsd`.
const scoredElsewhere = g => g.provenance?.groups?.scoring?.source === 'bsd'
const hasShootout = g => ['away', 'home'].some(x => (g.competitors?.[x]?.shootoutScore ?? null) !== null)
const fromBoard = g => Boolean(g.context?.round ?? g.context?.note) || HAS.team(g) || HAS.probables(g) || HAS.status(g) || HAS.situation(g) || (g.scoreboard ?? null) !== null
  || (!scoredElsewhere(g) && (HAS.scoring(g) || hasShootout(g)))
  || ['away', 'home'].some(x => (g.competitors?.[x]?.teamLeaders ?? null) !== null)

function checkGroups(gio, fails, require) {
  const groups = gio.provenance?.groups
  if (groups === undefined) { if (require) fails.push('provenance.groups is missing'); return }
  if (!groups || typeof groups !== 'object') { fails.push('provenance.groups is not an object'); return }
  const src = gio.provenance?.sources ?? {}
  for (const name of [...GROUP_NAMES, ...BOARD_GROUP_NAMES.filter(n => require || groups[n] !== undefined), ...STATISTICS_GROUP_NAMES.filter(n => require || groups[n] !== undefined)]) {
    const g = groups[name]
    if (!g || typeof g !== 'object') { fails.push(`provenance.groups.${name} is missing`); continue }
    if (!GROUP_STATES.includes(g.state)) { fails.push(`provenance.groups.${name}.state is ${JSON.stringify(g.state)}, not one of ${GROUP_STATES.join(' | ')}`); continue }
    // the group has a value beside it: `ok`, or for goals and red cards `empty` (two lists with nothing in them)
    const carries = g.state === 'ok' || g.state === 'empty'
    if (g.state === 'empty' && name !== 'scoring') { fails.push(`provenance.groups.${name} is empty, a word only the scoring group can say`); continue }
    if (carries && !(typeof g.source === 'string' && g.source)) fails.push(`provenance.groups.${name} is ${g.state} and names no source`)
    if (!carries && g.source !== null) fails.push(`provenance.groups.${name} is ${g.state} and names a source (${JSON.stringify(g.source)})`)
    // Required of a current producer, checked whenever the key is there.
    if (BOARD_GROUP_NAMES.includes(name) && (require || 'fetchedAt' in g) && !(g.source === null ? g.fetchedAt === null : ISO_TIME.test(g.fetchedAt))) {
      fails.push(`provenance.groups.${name}.fetchedAt is ${JSON.stringify(g.fetchedAt)} beside the source ${JSON.stringify(g.source)}`)
    }
    if (name === 'identity') {
      if (g.state !== 'ok' && !(typeof g.reason === 'string' && g.reason)) fails.push(`provenance.groups.identity is ${g.state} and gives no reason`)
      continue
    }
    if (name === 'scoreboard' && g.state !== 'ok' && fromBoard(gio)) fails.push(`provenance.groups.scoreboard is ${g.state} and there is a scoreboard value beside it`)
    if (HAS[name]) {
      const has = HAS[name](gio)
      if (carries && !has) fails.push(`provenance.groups.${name} is ${g.state} and there is no ${name} value beside it`)
      if (!carries && has) fails.push(`provenance.groups.${name} is ${g.state} and there is a ${name} value beside it`)
    }
    if (name === 'scoring' && carries && gio.scoring) {
      const entries = (gio.scoring.goals?.length ?? 0) + (gio.scoring.redCards?.length ?? 0) + (gio.scoring.yellowCards?.length ?? 0)
      if (g.state === 'ok' && entries === 0) fails.push('provenance.groups.scoring is ok and there is no goal and no card: that is empty')
      if (g.state === 'empty' && entries !== 0) fails.push('provenance.groups.scoring is empty and there is a goal or a card')
    }
    // a value zero is a value: injuries that no source sent are null, never {away: 0, home: 0}
    if (name === 'injuries' && g.state !== 'ok' && gio.context?.injuriesCount != null) fails.push(`provenance.groups.injuries is ${g.state} but context.injuriesCount is ${JSON.stringify(gio.context.injuriesCount)}, not null`)
    const upstream = SOURCE_STATE[g.source]
    if (carries && upstream && upstream(src) !== 'ok') fails.push(`provenance.groups.${name} is sourced from ${g.source} and provenance.sources says that source is ${JSON.stringify(upstream(src))}`)
    if (g.state === 'ok' && g.source === 'archive' && src.context === 'unavailable') fails.push(`provenance.groups.${name} is sourced from the archive and provenance.sources.context is unavailable`)
  }
}

// Team figures (relay CONTRACTS.md, "Team figures", 2026-12-24): per side null, or a list of {name, label, value} with at least one entry. Baseball's entries also carry {group, advanced}, the basics
// first. The only reason a group gives is baseball's.
const BASEBALL_GROUPS = ['batting', 'pitching', 'fielding']
function checkStatistics(gio, fails, require) {
  for (const side of SIDES) {
    const c = gio.competitors?.[side] ?? {}
    if (!('statistics' in c)) { if (require) fails.push(`competitors.${side}.statistics is missing`); continue }
    const list = c.statistics
    if (list === null) continue
    if (!Array.isArray(list) || list.length === 0) { fails.push(`competitors.${side}.statistics is not null or a list with an entry`); continue }
    list.forEach((e, i) => {
      const grouped = 'group' in (e ?? {}) || 'advanced' in (e ?? {})
      const keys = grouped ? ['name', 'label', 'value', 'group', 'advanced'] : ['name', 'label', 'value']
      if (!exactly(e, keys) || typeof e.name !== 'string' || !e.name || !textOrNull(e.label) || typeof e.value !== 'string' || !e.value) fails.push(`competitors.${side}.statistics[${i}] is not {name, label, value}`)
      else if (grouped && (!BASEBALL_GROUPS.includes(e.group) || typeof e.advanced !== 'boolean')) fails.push(`competitors.${side}.statistics[${i}] has a group or an advanced mark that is not baseball's`)
      else if (i > 0 && grouped !== ('group' in (list[0] ?? {}))) fails.push(`competitors.${side}.statistics mixes grouped and flat figures`)
      else if (grouped && !e.advanced && list[i - 1]?.advanced === true) fails.push(`competitors.${side}.statistics[${i}] is a basic figure after an advanced one`)
    })
  }
  const group = gio.provenance?.groups?.statistics
  if (group && 'reason' in group && !(group.state === 'unavailable' && group.reason === 'grouped_figures_not_served')) fails.push(`provenance.groups.statistics carries a reason (${JSON.stringify(group.reason)}) that does not go with ${group.state}`)
}

// Who is unavailable (relay CONTRACTS.md, "Who is unavailable", 2026-12-16): per-side counts of injured and suspended players and the named list BSD gave, served together or not at all. The counts are
// not free-standing values: they are counts OF the list, so the checker recounts them (a count that disagrees with the list beside it is a defect in one of the two), and a list from BSD makes
// the injuries group read `ok` from `bsd`. Only checked when the keys are there: an object from before 2026-12-16 has neither, and is accepted unless the producer is known to be current.
const LINEUP_STATUS = /^(predicted|confirmed|status-absent|status-unrecognised:.+)$/
const INJURIES_BSD_REASONS = ['lineups_unavailable', 'event_mismatch', 'no_unavailable_players', 'no_entries']
const SIDES = ['away', 'home']
const isCount = v => Number.isInteger(v) && v >= 0
const sidesOf = v => v && typeof v === 'object' && !Array.isArray(v) && 'away' in v && 'home' in v

function checkUnavailable(gio, fails, require) {
  const c = gio.context
  if (!c || typeof c !== 'object') return
  for (const k of ['suspensionsCount', 'unavailablePlayers']) if (!(k in c) && require) fails.push(`context.${k} is missing`)
  const sus = c.suspensionsCount ?? null, list = c.unavailablePlayers ?? null
  const grp = gio.provenance?.groups?.injuries
  if ((sus === null) !== (list === null)) { fails.push(`context.suspensionsCount is ${sus === null ? 'null' : 'set'} and context.unavailablePlayers is ${list === null ? 'null' : 'set'}: they are served together or not at all`); return }
  if (grp && typeof grp === 'object') {
    if ('lineupStatus' in grp && !(typeof grp.lineupStatus === 'string' && LINEUP_STATUS.test(grp.lineupStatus))) fails.push(`provenance.groups.injuries.lineupStatus is ${JSON.stringify(grp.lineupStatus)}, not predicted | confirmed | status-absent | status-unrecognised:<word>`)
    if ('lineupStatus' in grp !== 'beta' in grp) fails.push('provenance.groups.injuries carries lineupStatus and beta together or neither')
    if ('beta' in grp && grp.beta !== null && typeof grp.beta !== 'boolean') fails.push(`provenance.groups.injuries.beta is ${JSON.stringify(grp.beta)}, not a boolean or null`)
    if ('bsd' in grp && !INJURIES_BSD_REASONS.includes(grp.bsd)) fails.push(`provenance.groups.injuries.bsd is ${JSON.stringify(grp.bsd)}, not one of ${INJURIES_BSD_REASONS.join(' | ')}`)
    for (const k of ['uncounted', 'dropped']) if (k in grp && !(Number.isInteger(grp[k]) && grp[k] > 0)) fails.push(`provenance.groups.injuries.${k} is ${JSON.stringify(grp[k])}, not a positive whole number (it is left out when it is zero)`)
  }
  if (list === null) {
    if (grp && typeof grp === 'object') {
      if (grp.source === 'bsd') fails.push('provenance.groups.injuries is sourced from bsd and context.unavailablePlayers is null')
      if ('uncounted' in grp) fails.push('provenance.groups.injuries.uncounted is set and context.unavailablePlayers is null: nothing was listed to be left uncounted')
    }
    return
  }
  if (!sidesOf(list)) { fails.push('context.unavailablePlayers is not an object with away and home'); return }
  if (!sidesOf(sus) || !SIDES.every(k => isCount(sus[k]))) { fails.push(`context.suspensionsCount is ${JSON.stringify(sus)}, not {away, home} whole numbers`); return }
  const inj = c.injuriesCount
  if (!sidesOf(inj) || !SIDES.every(k => isCount(inj[k]))) { fails.push(`context.unavailablePlayers is set and context.injuriesCount is ${JSON.stringify(inj)}, not {away, home} whole numbers`); return }
  let total = 0
  for (const side of SIDES) {
    const entries = list[side]
    if (!Array.isArray(entries)) { fails.push(`context.unavailablePlayers.${side} is not a list`); continue }
    entries.forEach((e, i) => {
      const at = `context.unavailablePlayers.${side}[${i}]`
      if (!e || typeof e !== 'object' || Array.isArray(e)) { fails.push(`${at} is not an object`); return }
      if (!(typeof e.name === 'string' && e.name.trim() !== '')) fails.push(`${at}.name is ${JSON.stringify(e.name)}, not a text`)
      for (const k of ['status', 'reason']) if (e[k] !== null && typeof e[k] !== 'string') fails.push(`${at}.${k} is ${JSON.stringify(e[k])}, not a text or null`)
      if (typeof e.reason === 'string' && e.reason.trim() === '') fails.push(`${at}.reason is blank: a blank reason is null`)
    })
    total += entries.length
    const injured = entries.filter(e => e?.status === 'injured').length, suspended = entries.filter(e => e?.status === 'suspended').length
    if (injured !== inj[side]) fails.push(`context.injuriesCount.${side} is ${inj[side]} and the list holds ${injured} injured on that side`)
    if (suspended !== sus[side]) fails.push(`context.suspensionsCount.${side} is ${sus[side]} and the list holds ${suspended} suspended on that side`)
  }
  if (total === 0) fails.push('context.unavailablePlayers holds no entry on either side: with none usable the three fields are null, never zero')
  const uncounted = total - inj.away - inj.home - sus.away - sus.home
  if (uncounted !== (grp?.uncounted ?? 0)) fails.push(`the list holds ${uncounted} entries that are neither injured nor suspended and provenance.groups.injuries.uncounted says ${JSON.stringify(grp?.uncounted ?? 0)}`)
  if (grp && typeof grp === 'object') {
    if (grp.source !== 'bsd') fails.push(`context.unavailablePlayers is set and provenance.groups.injuries.source is ${JSON.stringify(grp.source)}, not bsd`)
    if (typeof grp.lineupStatus !== 'string') fails.push('context.unavailablePlayers is set and provenance.groups.injuries carries no lineupStatus: the list is read with the lineup state it was read in')
    if ('bsd' in grp) fails.push(`provenance.groups.injuries names the reason BSD gave nothing (${grp.bsd}) and context.unavailablePlayers is set`)
  }
}

function selfTest() {
  const FETCHED = '2026-12-25T14:59:50.000Z'
  const good = () => ({
    schema: 'field.gio.v1',
    espnEventId: '401910098',
    competitors: { away: { name: 'Boston Celtics' }, home: { name: 'Brooklyn Nets' } },
    context: { brief: 'Boston closed it out.', briefType: 'game_brief' },
    provenance: { sources: { slate: 'ok', context: 'ok', summary: 'ok' } },
  })
  const cases = [
    ['wrong schema', g => { g.schema = 'field.gio.v2' }, 'schema is'],
    ['slate not ok', g => { g.provenance.sources.slate = 'unavailable' }, 'sources.slate'],
    ['context state outside the enumeration', g => { g.provenance.sources.context = 'maybe' }, 'sources.context'],
    ['another event', g => { g.espnEventId = '1' }, 'espnEventId'],
    ['a home competitor without a name', g => { g.competitors.home.name = null }, 'competitors.home.name'],
    ['an away competitor without a name', g => { g.competitors.away.name = null }, 'competitors.away.name'],
    ['no competitors at all (named, not a crash)', g => { delete g.competitors }, 'competitors.away.name'],
    ['no provenance.sources', g => { delete g.provenance.sources }, 'provenance.sources is missing'],
    ['a summary state outside the enumeration', g => { g.provenance.sources.summary = 'maybe' }, 'sources.summary'],
    ['not_archived is a context state and not a summary state', g => { g.provenance.sources.summary = 'not_archived' }, 'sources.summary'],
    ['no context block', g => { delete g.context }, 'context is missing'],
    ['no briefType beside the brief', g => { delete g.context.briefType }, 'context.briefType is missing'],
    ['a briefType that is not a string', g => { g.context.briefType = 7 }, 'not a string or null'],
    ['a briefType with no text beside it', g => { g.context.brief = null }, 'a type with no text'],
  ]
  // What must be ACCEPTED matters as much: a checker that rejects a legitimate object fails the probe for a reason the relay did not give.
  const accepted = [
    ['a context that is not archived', g => { g.provenance.sources.context = 'not_archived' }, '401910098'],
    ['a context that is unavailable', g => { g.provenance.sources.context = 'unavailable' }, '401910098'],
    ['a summary that is unavailable', g => { g.provenance.sources.summary = 'unavailable' }, '401910098'],
    ['any event, when none was asked for', g => { g.espnEventId = '7' }, undefined],
    ['no stored brief: no text and no type', g => { g.context.brief = null; g.context.briefType = null }, '401910098'],
    ['a stored brief that has no type', g => { g.context.briefType = null }, '401910098'],
  ]
  const clean = checkGio(good(), '401910098')
  if (clean.length) { console.error(`check-gio-live self-test FAIL: the good object was rejected: ${clean.join('; ')}`); process.exit(1) }
  for (const [name, mutate, asked] of accepted) {
    const g = good(); mutate(g)
    const r = checkGio(g, asked)
    if (r.length) { console.error(`check-gio-live self-test FAIL: "${name}" was rejected (${r.join('; ')})`); process.exit(1) }
  }
  for (const v of [null, undefined, 'text', 7]) {
    const r = checkGio(v, '401910098')
    if (r.length !== 1 || r[0] !== 'not an object') { console.error(`check-gio-live self-test FAIL: ${JSON.stringify(v)} was not rejected as "not an object" (got: ${r.join('; ') || 'nothing'})`); process.exit(1) }
  }
  for (const [name, mutate, needle] of cases) {
    const g = good(); mutate(g)
    const r = checkGio(g, '401910098')
    if (!r.some(m => m.includes(needle))) {
      console.error(`check-gio-live self-test FAIL: "${name}" was not caught by name (got: ${r.join('; ') || 'nothing'})`)
      process.exit(1)
    }
  }
  // Rule 7: the identity block, the adapters' sources and the nine field groups. The object is an NHL game whose ESPN twin was found in the archive (every group ok), written out
  // by hand, so that each case below changes ONE thing and the checker must name it. Before 2026-12-16 `checkGio` did not look at any of this: an object with four defects in these
  // fields passed (probed 2026-12-16 with the relay's own object for an NHL game).
  const goodNew = () => ({
    schema: 'field.gio.v1',
    espnEventId: '401892930',
    identity: { espn: 'archive_twin', bsd: 'not_applicable', providerIds: { espn: '401892930', nhle: '2026020535', bsd: null } },
    competitors: {
      away: { name: 'San Jose Sharks', linescores: [1, 0, 1], statistics: [{ name: 'goals', label: 'Goals', value: '2' }], shortName: 'Sharks', rank: null, records: { total: '10-20-1', home: '5-9-0', road: '5-11-1', conference: null }, probable: null, teamLeaders: null },
      home: { name: 'Montréal Canadiens', linescores: [2, 1, 2], statistics: [{ name: 'goals', label: null, value: '5' }], shortName: 'Canadiens', rank: null, records: null, probable: null, teamLeaders: null },
    },
    status: { detail: 'Final', clock: '0:00', period: 3 },
    situation: null,
    scoring: null,
    scoreboard: { series: null, odds: null, indoor: true, broadcast: 'NBCSCA' },
    venue: { name: 'Bell Centre', city: 'Montréal' },
    broadcast: { streams: [{ label: 'NBCSCA' }] },
    leaders: [{ category: 'first star' }],
    market: { provider: 'DraftKings' },
    context: { brief: 'Montréal closed it out.', briefType: 'game_recap', injuriesCount: { away: 1, home: 0 }, suspensionsCount: null, unavailablePlayers: null, seasonSeriesSummary: 'SJS leads series 2-0', round: null, note: null },
    provenance: {
      sources: { slate: 'ok', context: 'ok', summary: 'ok', nhl: 'ok' },
      groups: {
        identity: { state: 'ok', source: 'archive_twin' },
        venue: { state: 'ok', source: 'espn_summary', citySource: 'espn_summary' },
        broadcast: { state: 'ok', source: 'nhl_native', territory: 'US' },
        linescores: { state: 'ok', source: 'nhl_native' },
        leaders: { state: 'ok', source: 'espn_summary' },
        statistics: { state: 'ok', source: 'espn_summary' },
        market: { state: 'ok', source: 'espn_summary' },
        injuries: { state: 'ok', source: 'espn_summary' },
        series: { state: 'ok', source: 'espn_summary' },
        brief: { state: 'ok', source: 'archive' },
        scoreboard: { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED },
        team: { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED },
        probables: { state: 'unavailable', source: null, fetchedAt: null },
        status: { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED },
        situation: { state: 'not_applicable', source: null, fetchedAt: null },
        scoring: { state: 'unavailable', source: null, fetchedAt: null },
      },
    },
  })
  // No scoreboard value anywhere: what a read that failed, or was not made, leaves behind.
  const noBoard = (g, state) => {
    for (const c of [g.competitors.away, g.competitors.home]) Object.assign(c, { shortName: null, rank: null, records: null, probable: null, teamLeaders: null })
    Object.assign(g.context, { round: null, note: null })
    Object.assign(g, { status: null, situation: null, scoring: null, scoreboard: null })
    for (const n of ['scoreboard', 'team', 'probables', 'status', 'situation', 'scoring']) g.provenance.groups[n] = { state, source: null, fetchedAt: null }
  }
  const starter = (g, probable) => { g.competitors.home.probable = probable; g.provenance.groups.probables = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED } }
  const notOk = (g, name, over = {}) => { g.provenance.groups[name] = { state: 'unavailable', source: null, fetchedAt: null, ...over } }
  // goals and red cards of a soccer match: `entries` goals, the group saying `state`
  const goals = (g, entries, state = entries ? 'ok' : 'empty', source = 'espn_scoreboard') => {
    g.scoring = { goals: Array.from({ length: entries }, () => ({ player: 'P', clock: "12'", penalty: false, ownGoal: false })), redCards: [] }
    g.provenance.groups.scoring = { state, source, fetchedAt: source === null ? null : FETCHED }
  }
  // The object of a soccer game whose injuries came from BSD's lineups document: one away player out, one home player out, one home player suspended, the lineup predicted. Each case changes ONE thing.
  const withBsd = g => {
    g.identity.bsd = 'archive_stored'; g.identity.providerIds.bsd = '642951'
    g.provenance.sources.bsd = 'ok'
    g.provenance.groups.injuries = { state: 'ok', source: 'bsd', lineupStatus: 'predicted', beta: true }
    g.context.injuriesCount = { away: 1, home: 1 }
    g.context.suspensionsCount = { away: 0, home: 1 }
    g.context.unavailablePlayers = { away: [{ name: 'A One', status: 'injured', reason: 'Knee' }], home: [{ name: 'H One', status: 'injured', reason: null }, { name: 'H Two', status: 'suspended', reason: 'Red card' }] }
  }
  const bsdAsked = (g, injuries) => { g.provenance.sources.bsd = 'unavailable'; g.provenance.groups.injuries = injuries }
  const casesNew = [
    ['a short name that is an empty text', g => { g.competitors.away.shortName = '' }, 'competitors.away.shortName is'],
    ['a rank of 0', g => { g.competitors.away.rank = 0 }, 'competitors.away.rank is'],
    ['a rank past 25', g => { g.competitors.home.rank = 26 }, 'competitors.home.rank is'],
    ['a side with no rank key', g => { delete g.competitors.home.rank }, 'competitors.home.rank is missing'],
    ['records without one of the four keys', g => { delete g.competitors.away.records.conference }, 'competitors.away.records is'],
    ['records that are all null', g => { g.competitors.away.records = { total: null, home: null, road: null, conference: null } }, 'competitors.away.records is'],
    ['a record that is a number', g => { g.competitors.away.records.total = 10 }, 'competitors.away.records is'],
    ['a probable with no player', g => starter(g, { player: '', wins: '1', losses: '0', era: '2.00' }), 'competitors.home.probable is'],
    ['a probable without its figure keys', g => starter(g, { player: 'P' }), 'competitors.home.probable is'],
    ['a probable figure that is an empty text', g => starter(g, { player: 'P', wins: '', losses: null, era: null }), 'competitors.home.probable is'],
    ['no context.note key', g => { delete g.context.note }, 'context.note is'],
    ['a round that is an empty text', g => { g.context.round = '' }, 'context.round is'],
    ['a group naming a source with no fetch time', g => { g.provenance.groups.scoreboard.fetchedAt = null }, 'provenance.groups.scoreboard.fetchedAt is null beside the source'],
    ['a group naming no source with a fetch time', g => { g.provenance.groups.probables.fetchedAt = FETCHED }, 'provenance.groups.probables.fetchedAt is "2026-12-25T14:59:50.000Z" beside the source null'],
    ['a fetch time that is not ISO', g => { g.provenance.groups.team.fetchedAt = 'today' }, 'provenance.groups.team.fetchedAt is "today" beside the source'],
    ['a team group ok with no team fact beside it', g => { for (const c of [g.competitors.away, g.competitors.home]) Object.assign(c, { shortName: null, records: null }) }, 'provenance.groups.team is ok and there is no team value'],
    ['a probables group ok with no probable beside it', g => { g.provenance.groups.probables = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED } }, 'provenance.groups.probables is ok and there is no probables value'],
    ['a team group not ok with team facts beside it', g => { notOk(g, 'team') }, 'provenance.groups.team is unavailable and there is a team value'],
    // the live facts (step 2b)
    ['a status group ok with no status', g => { g.status = null }, 'provenance.groups.status is ok and there is no status value'],
    ['a situation beside a group that is not ok', g => { g.situation = { lastPlay: 'A play' } }, 'provenance.groups.situation is not_applicable and there is a situation value'],
    ['goals beside a group that is not ok', g => { goals(g, 1, 'unavailable', null) }, 'provenance.groups.scoring is unavailable and there is a scoring value'],
    ['a scoring group ok with no goal and no card', g => goals(g, 0, 'ok'), 'there is no goal and no card: that is empty'],
    ['a scoring group empty with a goal', g => goals(g, 1, 'empty'), 'provenance.groups.scoring is empty and there is a goal or a card'],
    ['a scoring group empty with nothing beside it', g => { g.provenance.groups.scoring = { state: 'empty', source: 'espn_scoreboard', fetchedAt: FETCHED } }, 'provenance.groups.scoring is empty and there is no scoring value'],
    ['a scoring group empty that names no source', g => goals(g, 0, 'empty', null), 'provenance.groups.scoring is empty and names no source'],
    ['empty said by a group that is not scoring', g => { g.provenance.groups.status.state = 'empty' }, 'a word only the scoring group can say'],
    ['goals from the scoreboard beside a scoreboard that was not read', g => { noBoard(g, 'unavailable'); goals(g, 1) }, 'provenance.groups.scoreboard is unavailable and there is a scoreboard value'],
    ['a shootout total beside a scoreboard that was not read and no BSD scoring', g => { noBoard(g, 'unavailable'); g.competitors.home.shootoutScore = 5 }, 'provenance.groups.scoreboard is unavailable and there is a scoreboard value'],
    ['goals said to be BSD\'s while sources.bsd says it did not answer', g => { goals(g, 1, 'ok', 'bsd'); g.provenance.sources.bsd = 'unavailable' }, 'provenance.groups.scoring is sourced from bsd and provenance.sources says'],
    ['an empty scoring group said to be BSD\'s while sources.bsd says it did not answer', g => { goals(g, 0, 'empty', 'bsd'); g.provenance.sources.bsd = 'unavailable' }, 'provenance.groups.scoring is sourced from bsd and provenance.sources says'],
    ['a yellow card read as empty', g => { goals(g, 0); g.scoring.yellowCards = [{ player: 'P' }] }, 'provenance.groups.scoring is empty and there is a goal or a card'],
    ['a scoreboard group not ok with only a status beside it', g => { noBoard(g, 'unavailable'); g.status = { detail: 'Final', clock: null, period: null } }, 'provenance.groups.scoreboard is unavailable and there is a scoreboard value'],
    ['a scoreboard group not ok with only side leaders beside it', g => { noBoard(g, 'unavailable'); g.competitors.home.teamLeaders = [{ category: 'Goals', player: 'P', displayValue: '4', window: 'season' }] }, 'provenance.groups.scoreboard is unavailable and there is a scoreboard value'],
    ['a probable beside a probables group that is not ok', g => { g.competitors.home.probable = { player: 'P', wins: '1', losses: '0', era: '2.00' } }, 'provenance.groups.probables is unavailable and there is a probables value'],
    ['a scoreboard group not ok with its facts beside it', g => { notOk(g, 'scoreboard') }, 'provenance.groups.scoreboard is unavailable and there is a scoreboard value'],
    ['a scoreboard group not ok with only a note beside it', g => { noBoard(g, 'unavailable'); g.context.note = 'Cup Final' }, 'provenance.groups.scoreboard is unavailable and there is a scoreboard value'],
    // The needle names the ENUMERATION rule ("not one of ..."): `identity.espn is` alone also matches the rule for an id carried beside a status that found none, and the case then passed with the enumeration rule deleted (mutation gio-check-identity-espn-unchecked survived).
    ['a statistics group ok with no figures', g => { g.competitors.away.statistics = null; g.competitors.home.statistics = null }, 'provenance.groups.statistics is ok and there is no statistics value'],
    ['figures beside a statistics group that is not ok', g => { notOk(g, 'statistics') }, 'provenance.groups.statistics is unavailable and there is a statistics value'],
    ['figures that are an object and not a list', g => { g.competitors.away.statistics = { goals: '2' } }, 'competitors.away.statistics is not null or a list'],
    ['an empty list of figures', g => { g.competitors.home.statistics = [] }, 'competitors.home.statistics is not null or a list'],
    ['a figure with no name', g => { g.competitors.away.statistics[0].name = '' }, 'competitors.away.statistics[0] is not {name, label, value}'],
    ['a figure whose value is a number', g => { g.competitors.home.statistics[0].value = 5 }, 'competitors.home.statistics[0] is not {name, label, value}'],
    ['a figure with an empty value', g => { g.competitors.home.statistics[0].value = '' }, 'competitors.home.statistics[0] is not {name, label, value}'],
    ['a figure carrying a key of its own', g => { g.competitors.away.statistics[0].rank = 1 }, 'competitors.away.statistics[0] is not {name, label, value}'],
    ['a grouped figure with no advanced mark', g => { g.competitors.away.statistics[0].group = 'batting' }, 'competitors.away.statistics[0] is not {name, label, value}'],
    ['a group that is not one of baseball\'s', g => { Object.assign(g.competitors.away.statistics[0], { group: 'records', advanced: false }) }, "has a group or an advanced mark that is not baseball's"],
    ['an advanced mark that is not a boolean', g => { Object.assign(g.competitors.away.statistics[0], { group: 'batting', advanced: 'yes' }) }, "has a group or an advanced mark that is not baseball's"],
    ['a flat figure among grouped ones', g => { const s = g.competitors.away.statistics; Object.assign(s[0], { group: 'batting', advanced: false }); s.push({ name: 'x', label: null, value: '1' }) }, 'mixes grouped and flat figures'],
    ['a basic figure after an advanced one', g => { const e = { name: 'x', label: null, value: '1', group: 'batting' }; g.competitors.away.statistics = [{ ...e, advanced: true }, { ...e, advanced: false }] }, 'is a basic figure after an advanced one'],
    ['a reason on a statistics group that is ok', g => { g.provenance.groups.statistics.reason = 'grouped_figures_not_served' }, 'carries a reason'],
    ['identity.espn outside the enumeration', g => { g.identity.espn = 'wat' }, 'not one of slate | archive_twin'],
    ['identity.bsd outside the enumeration', g => { g.identity.bsd = 'wat' }, 'not one of archive_stored'],
    ['no providerIds', g => { delete g.identity.providerIds }, 'identity.providerIds is missing'],
    ['a providerId that is a number', g => { g.identity.providerIds.nhle = 2026020535 }, 'identity.providerIds.nhle is'],
    ['espnEventId is not the ESPN provider id', g => { g.espnEventId = '1' }, 'is not identity.providerIds.espn'],
    ['an ESPN id obtained and none carried', g => { g.identity.providerIds.espn = null; g.espnEventId = null }, 'not an event id'],
    ['no ESPN id obtained and one carried', g => { g.identity.espn = 'none' }, 'identity.providerIds.espn'],
    ['a stored BSD id and none carried', g => { g.identity.bsd = 'archive_stored' }, 'a stored id and an id must go together'],
    ['a BSD id carried and none stored', g => { g.identity.providerIds.bsd = '642951' }, 'a stored id and an id must go together'],
    ['sources.nhl outside the enumeration', g => { g.provenance.sources.nhl = 'maybe' }, 'provenance.sources.nhl'],
    ['sources.bsd outside the enumeration', g => { g.provenance.sources.bsd = 'ok2' }, 'provenance.sources.bsd'],
    ['sources.scoreboard outside the enumeration', g => { g.provenance.sources.scoreboard = 'maybe' }, 'provenance.sources.scoreboard'],
    ['provenance.groups that is not an object', g => { g.provenance.groups = 'x' }, 'provenance.groups is not an object'],
    ['a group missing', g => { delete g.provenance.groups.market }, 'provenance.groups.market is missing'],
    ['a group state outside the enumeration', g => { g.provenance.groups.venue.state = 'maybe' }, 'provenance.groups.venue.state'],
    ['an ok group that names no source', g => { g.provenance.groups.venue.source = null }, 'is ok and names no source'],
    ['a group that is not ok and names a source', g => { notOk(g, 'series', { source: 'nhl_native' }); g.context.seasonSeriesSummary = null }, 'is unavailable and names a source'],
    ['an identity group that is not ok and gives no reason', g => { g.provenance.groups.identity = { state: 'unavailable', source: null }; g.identity.espn = 'none'; g.identity.providerIds.espn = null; g.espnEventId = null }, 'gives no reason'],
    ['a venue group ok with no venue name', g => { g.venue.name = null }, 'provenance.groups.venue is ok and there is no venue value'],
    ['a market group unavailable with a market beside it', g => { notOk(g, 'market') }, 'provenance.groups.market is unavailable and there is a market value'],
    ['injuries unavailable and a zero served for them', g => { notOk(g, 'injuries'); g.context.injuriesCount = { away: 0, home: 0 } }, 'not null'],
    ['a linescores group not_applicable with period scores beside it', g => { g.provenance.groups.linescores = { state: 'not_applicable', source: null } }, 'provenance.groups.linescores is not_applicable and there is a linescores value'],
    ['a linescores group ok with only empty lists', g => { g.competitors.away.linescores = []; g.competitors.home.linescores = [] }, 'provenance.groups.linescores is ok and there is no linescores value'],
    ['a leaders group ok with no leaders', g => { g.leaders = [] }, 'provenance.groups.leaders is ok and there is no leaders value'],
    ['a brief group ok with no brief', g => { g.context.brief = null; g.context.briefType = null }, 'provenance.groups.brief is ok and there is no brief value'],
    ['a group sourced from the NHL while sources.nhl says unavailable', g => { g.provenance.sources.nhl = 'unavailable' }, 'sourced from nhl_native and provenance.sources says'],
    ['a group sourced from ESPN while sources.summary says unavailable', g => { g.provenance.sources.summary = 'unavailable' }, 'sourced from espn_summary and provenance.sources says'],
    ['a group sourced from BSD with no sources.bsd', g => { g.provenance.groups.venue = { state: 'ok', source: 'bsd', citySource: 'bsd' } }, 'sourced from bsd and provenance.sources says'],
    ['a group sourced from the archive while sources.context says unavailable', g => { g.provenance.sources.context = 'unavailable' }, 'sourced from the archive'],
    // who is unavailable (2026-12-16): each case starts from the good BSD object and breaks ONE thing
    ['suspension counts and no list', g => { withBsd(g); g.context.unavailablePlayers = null }, 'served together or not at all'],
    ['a list and no suspension counts', g => { withBsd(g); g.context.suspensionsCount = null }, 'served together or not at all'],
    ['an injury count that is not the list\'s injured', g => { withBsd(g); g.context.injuriesCount.home = 2 }, 'context.injuriesCount.home is 2 and the list holds 1'],
    ['a suspension count that is not the list\'s suspended', g => { withBsd(g); g.context.suspensionsCount.home = 0 }, 'context.suspensionsCount.home is 0 and the list holds 1'],
    ['an entry that is neither injured nor suspended, with no uncounted noted', g => { withBsd(g); g.context.unavailablePlayers.away.push({ name: 'A Two', status: 'doubtful', reason: null }) }, 'neither injured nor suspended and provenance.groups.injuries.uncounted says 0'],
    ['an uncounted noted for a list that has none', g => { withBsd(g); g.provenance.groups.injuries.uncounted = 1 }, 'neither injured nor suspended and provenance.groups.injuries.uncounted says 1'],
    ['a list with no entry on either side', g => { withBsd(g); g.context.unavailablePlayers = { away: [], home: [] }; g.context.injuriesCount = { away: 0, home: 0 }; g.context.suspensionsCount = { away: 0, home: 0 } }, 'holds no entry on either side'],
    ['an entry with no name', g => { withBsd(g); g.context.unavailablePlayers.away[0].name = null }, 'is null, not a text'],
    ['an entry with a blank name', g => { withBsd(g); g.context.unavailablePlayers.away[0].name = '  ' }, 'not a text'],
    ['an entry whose reason is blank text', g => { withBsd(g); g.context.unavailablePlayers.away[0].reason = ' ' }, 'a blank reason is null'],
    ['an entry whose status is a number', g => { withBsd(g); g.context.unavailablePlayers.away[0].status = 1 }, 'not a text or null'],
    ['a side that is not a list', g => { withBsd(g); g.context.unavailablePlayers.away = {} }, 'context.unavailablePlayers.away is not a list'],
    ['a list with only an away side', g => { withBsd(g); delete g.context.unavailablePlayers.home }, 'not an object with away and home'],
    ['a suspension count that is not a whole number', g => { withBsd(g); g.context.suspensionsCount.away = '0' }, 'not {away, home} whole numbers'],
    ['a list and no injury count', g => { withBsd(g); g.context.injuriesCount = null }, 'context.injuriesCount is null'],
    ['a list under a group that names another source', g => { withBsd(g); g.provenance.groups.injuries.source = 'espn_summary' }, 'is "espn_summary", not bsd'],
    ['a list with no lineup state', g => { withBsd(g); delete g.provenance.groups.injuries.lineupStatus; delete g.provenance.groups.injuries.beta }, 'carries no lineupStatus'],
    ['a lineup state outside the words', g => { withBsd(g); g.provenance.groups.injuries.lineupStatus = 'probable' }, 'not predicted | confirmed'],
    ['a lineup state with no beta', g => { withBsd(g); delete g.provenance.groups.injuries.beta }, 'lineupStatus and beta together or neither'],
    ['a beta that is not a boolean', g => { withBsd(g); g.provenance.groups.injuries.beta = 'true' }, 'not a boolean or null'],
    ['a list beside the reason BSD gave nothing', g => { withBsd(g); g.provenance.groups.injuries.bsd = 'no_entries' }, 'names the reason BSD gave nothing'],
    ['a BSD reason outside the enumeration', g => { bsdAsked(g, { state: 'unavailable', source: null, bsd: 'timeout' }) }, 'not one of lineups_unavailable'],
    ['a group sourced from bsd and no list', g => { withBsd(g); g.context.suspensionsCount = null; g.context.unavailablePlayers = null }, 'sourced from bsd and context.unavailablePlayers is null'],
    ['an uncounted noted and no list', g => { bsdAsked(g, { state: 'unavailable', source: null, bsd: 'no_entries', lineupStatus: 'predicted', beta: false, uncounted: 1 }); g.context.injuriesCount = null }, 'nothing was listed'],
    ['a dropped noted as zero', g => { bsdAsked(g, { state: 'unavailable', source: null, bsd: 'no_entries', lineupStatus: 'predicted', beta: false, dropped: 0 }); g.context.injuriesCount = null }, 'provenance.groups.injuries.dropped is 0'],
  ]
  const acceptedNew = [
    ['the good NHL object', g => g, undefined],
    ['the scoreboard was not asked: its three groups not_attempted and every field null', g => noBoard(g, 'not_attempted'), undefined],
    ['the scoreboard was asked and not read: its three groups unavailable and every field null', g => noBoard(g, 'unavailable'), undefined],
    ['a match with no goal yet: the scoring group empty, two empty lists beside it', g => goals(g, 0), undefined],
    ['a match with a goal', g => goals(g, 1), undefined],
    ['a match with a yellow card and nothing else: the group ok', g => { goals(g, 0, 'ok'); g.scoring.yellowCards = [{ player: 'P' }] }, undefined],
    ['the scoreboard not read, the goals and the shootout from BSD', g => {
      noBoard(g, 'unavailable'); goals(g, 1, 'ok', 'bsd'); g.competitors.away.shootoutScore = 4; g.competitors.home.shootoutScore = 5
      g.identity.bsd = 'archive_stored'; g.identity.providerIds.bsd = '642951'; g.provenance.sources.bsd = 'ok'
    }, undefined],
    ['a game in play with a situation', g => { g.situation = { lastPlay: 'A play' }; g.provenance.groups.situation = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED } }, undefined],
    ['a ranked side and a named probable with no figures', g => { g.competitors.away.rank = 1; starter(g, { player: 'P', wins: null, losses: null, era: null }) }, undefined],
    ['no ESPN id found: identity none, the identity group unavailable with its reason, NHL documents carrying the venue and streams', g => {
      g.identity = { espn: 'none', bsd: 'not_applicable', providerIds: { espn: null, nhle: '2026020535', bsd: null } }; g.espnEventId = null
      g.provenance.groups.identity = { state: 'unavailable', source: null, reason: 'none' }
      g.provenance.sources.summary = 'unavailable'
      g.provenance.groups.venue = { state: 'ok', source: 'nhl_native', citySource: 'nhl_native' }
      for (const k of ['leaders', 'series']) g.provenance.groups[k].source = 'nhl_native'
      notOk(g, 'market', { state: 'not_attempted' }); g.market = null
      notOk(g, 'injuries', { state: 'not_attempted' }); g.context.injuriesCount = null
      notOk(g, 'statistics', { state: 'not_attempted' }); g.competitors.away.statistics = null; g.competitors.home.statistics = null
    }, undefined],
    ['a BSD refusal: sources.bsd unavailable and the venue group carrying the reason', g => {
      g.provenance.sources.bsd = 'unavailable'; g.provenance.groups.venue.bsd = 'kickoff_mismatch'; g.identity.bsd = 'archive_stored'; g.identity.providerIds.bsd = '642951'
    }, undefined],
    ['a venue conflict recorded beside an ok venue', g => { g.provenance.groups.venue.conflict = { espn_summary: 'A', nhl_native: 'B' } }, undefined],
    ['a game not started: the period scores are not_applicable and absent', g => {
      g.provenance.groups.linescores = { state: 'not_applicable', source: null }; g.competitors.away.linescores = null; g.competitors.home.linescores = null
    }, undefined],
    ['a game not started as the relay serves it: the period scores are not_applicable and empty lists (an NBA pre game, read live 2026-12-16)', g => {
      g.provenance.groups.linescores = { state: 'not_applicable', source: null }; g.competitors.away.linescores = []; g.competitors.home.linescores = []
    }, undefined],
    ['a brief found under no archive row: sources.context not_archived and the brief group still ok from the archive', g => { g.provenance.sources.context = 'not_archived' }, undefined],
    ['injuries from BSD: counts, suspensions and the named list, the lineup predicted', g => withBsd(g), undefined],
    ['injuries from BSD on a confirmed lineup, a side with nobody out reading 0 and []', g => { withBsd(g); g.provenance.groups.injuries.lineupStatus = 'confirmed'; g.provenance.groups.injuries.beta = false; g.context.unavailablePlayers.away = []; g.context.injuriesCount.away = 0 }, undefined],
    ['injuries from BSD with a status that is neither word: listed, counted in neither, noted', g => { withBsd(g); g.context.unavailablePlayers.away.push({ name: 'A Two', status: 'doubtful', reason: 'Illness' }); g.provenance.groups.injuries.uncounted = 1 }, undefined],
    ['injuries from BSD with a status BSD did not state and an entry dropped for want of a name', g => { withBsd(g); g.context.unavailablePlayers.away.push({ name: 'A Two', status: null, reason: null }); g.provenance.groups.injuries.uncounted = 1; g.provenance.groups.injuries.dropped = 2; g.provenance.groups.injuries.lineupStatus = 'status-unrecognised:partial' }, undefined],
    ['BSD asked and its lists empty, nothing else answered: null counts, the reason and the lineup state on the group', g => {
      bsdAsked(g, { state: 'unavailable', source: null, bsd: 'no_entries', lineupStatus: 'predicted', beta: false, dropped: 2 }); g.context.injuriesCount = null
    }, undefined],
    ['BSD asked and not answering: null counts and the reason alone', g => { bsdAsked(g, { state: 'unavailable', source: null, bsd: 'lineups_unavailable' }); g.context.injuriesCount = null }, undefined],
    ['BSD asked, nothing listed, ESPN\'s count the stand-in: the group ok from espn_summary and the reason beside it, no names and no suspensions', g => {
      g.provenance.sources.bsd = 'unavailable'; g.provenance.groups.injuries = { state: 'ok', source: 'espn_summary', bsd: 'no_entries', lineupStatus: 'status-absent', beta: null }
    }, undefined],
  ]
  for (const [name, mutate, asked] of acceptedNew) {
    const g = goodNew(); mutate(g)
    const r = checkGio(g, asked, { requireGroups: true })
    if (r.length) { console.error(`check-gio-live self-test FAIL: "${name}" was rejected (${r.join('; ')})`); process.exit(1) }
  }
  for (const [name, mutate, needle] of casesNew) {
    const g = goodNew(); mutate(g)
    const r = checkGio(g, '401892930')
    if (!r.some(m => m.includes(needle))) {
      console.error(`check-gio-live self-test FAIL: "${name}" was not caught by name (got: ${r.join('; ') || 'nothing'})`)
      process.exit(1)
    }
  }
  // An object from before the relay served these fields has none of them, and is accepted unless the producer is known to be current.
  const before = good()
  if (checkGio(before, '401910098').length) { console.error('check-gio-live self-test FAIL: an object with no identity and no groups was rejected by default'); process.exit(1) }
  const required = checkGio(before, '401910098', { requireGroups: true })
  for (const [name, needle] of [['identity', 'identity is missing'], ['provenance.groups', 'provenance.groups is missing'], ['scoreboard facts', 'the scoreboard facts']]) {
    if (!required.some(m => m.includes(needle))) { console.error(`check-gio-live self-test FAIL: with requireGroups, a missing ${name} was not caught by name (got: ${required.join('; ') || 'nothing'})`); process.exit(1) }
  }
  // A producer known to be current serves both new keys, null or not: a missing key is named, and an object from before 2026-12-16 (neither key) is accepted without the flag.
  const noKeys = goodNew(); delete noKeys.context.suspensionsCount; delete noKeys.context.unavailablePlayers
  if (checkGio(noKeys, '401892930').length) { console.error('check-gio-live self-test FAIL: an object with neither unavailable-players key was rejected by default'); process.exit(1) }
  const missing = checkGio(noKeys, '401892930', { requireGroups: true })
  for (const k of ['suspensionsCount', 'unavailablePlayers']) {
    if (!missing.some(m => m.includes(`context.${k} is missing`))) { console.error(`check-gio-live self-test FAIL: with requireGroups, a missing context.${k} was not caught by name (got: ${missing.join('; ') || 'nothing'})`); process.exit(1) }
  }
  // A producer known to be current serves the three scoreboard groups too: one missing is named under requireGroups.
  { const g = goodNew(); delete g.competitors.away.statistics
    if (!checkGio(g, '401892930', { requireGroups: true }).some(m => m.includes('competitors.away.statistics is missing'))) { console.error('check-gio-live self-test FAIL: with requireGroups, missing team figures were not caught by name'); process.exit(1) } }
  for (const k of ['scoreboard', 'team', 'probables', 'status', 'situation', 'scoring', 'statistics']) {
    const g = goodNew(); delete g.provenance.groups[k]
    if (!checkGio(g, '401892930', { requireGroups: true }).some(m => m.includes(`provenance.groups.${k} is missing`))) { console.error(`check-gio-live self-test FAIL: with requireGroups, a missing ${k} group was not caught by name`); process.exit(1) }
  }
  console.log(`check-gio-live self-test PASS (1 good object accepted, ${cases.length} of ${cases.length} broken objects rejected by name, ${accepted.length} legitimate variants accepted, 4 non-objects rejected; identity, adapter sources and field groups: ${casesNew.length} of ${casesNew.length} defects named, ${acceptedNew.length} legitimate objects accepted, old objects accepted by default and refused with requireGroups)`)
}

// Importing this file (for checkGio) must not run the command line: scripts/import-purity-check.mjs imports every exporting module, and failed this file's first version (exit 2 on import).
if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) selfTest()
  else {
    const file = args.find(a => !a.startsWith('--') && a !== args[args.indexOf('--event') + 1])
    const ei = args.indexOf('--event')
    const eventId = ei >= 0 ? args[ei + 1] : undefined
    if (!file) { console.error('usage: check-gio-live.mjs <file.json> --event <id> | --self-test'); process.exit(2) }
    let gio
    try { gio = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { console.error(`check-gio-live: ${file} is not JSON (${e.message})`); process.exit(1) }
    const fails = checkGio(gio, eventId, { requireGroups: args.includes('--require-groups') })
    if (fails.length) { for (const f of fails) console.error(`FAIL: ${f}`); console.error(`check-gio-live: ${fails.length} failing`); process.exit(1) }
    console.log(`check-gio-live PASS: ${file} is field.gio.v1 for event ${eventId ?? '(any)'}; sources ${JSON.stringify(gio.provenance.sources)}`)
  }
}
