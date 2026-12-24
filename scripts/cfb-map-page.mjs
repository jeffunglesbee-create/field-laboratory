#!/usr/bin/env node
// Draws the zone map's numbers (scripts/cfb-map-run.mjs) as one self-contained page. It reads aggregated numbers only.
//
//   node scripts/cfb-map-page.mjs <map.json> <out.html>
//
// Colour is the difference from the college average (blue less often, red more often, grey near it), and every cell prints its numbers, so colour is never the only channel.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** The difference, in points, at which the colour reaches full strength. Fixed, so a small difference looks small in every game. */
export const FULL_AT = 8

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const signed = v => (v > 0.05 ? `+${v.toFixed(1)}` : v < -0.05 ? `−${Math.abs(v).toFixed(1)}` : '0.0')
const zoneName = (type, z) => (type === 'pass' ? `${z} passes` : `runs ${z.replace('run ', '')}`)

function cell (map, team, type, i) {
  const share = 100 * team[type].share[i], avg = 100 * map.league[type][i], diff = share - avg
  const strength = Math.round(100 * Math.min(1, Math.abs(diff) / FULL_AT))
  const side = diff < 0 ? 'less' : 'more'
  const name = zoneName(type, map.zones[type][i])
  const label = `${team.name}, ${name}: ${share.toFixed(1)}% of its ${type === 'pass' ? 'passes' : 'runs'}. College average ${avg.toFixed(1)}%. ${signed(diff)} points.`
  return `<div class="cell ${side}" style="--s:${strength}%" tabindex="0" title="${esc(label)}" aria-label="${esc(label)}"><b>${share.toFixed(0)}<small>%</small></b><span>${signed(diff)}</span></div>`
}

function standouts (map, team) {
  const all = []
  for (const type of ['pass', 'run']) map.zones[type].forEach((z, i) => all.push({ type, z, diff: 100 * (team[type].share[i] - map.league[type][i]) }))
  const top = all.filter(x => Math.abs(x.diff) >= 1).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 2)
  if (top.length === 0) return 'Within a point of the college average everywhere.'
  return top.map(x => `${zoneName(x.type, x.z)} ${Math.abs(x.diff).toFixed(1)} points ${x.diff > 0 ? 'more' : 'less'} often`).join('; ').replace(/^./, c => c.toUpperCase()) + ' than average.'
}

function panel (map, team) {
  const row = (label, type, indexes) => `<div class="row"><div class="rl">${label}</div>${indexes.map(i => cell(map, team, type, i)).join('')}</div>`
  return `<section class="team">
<h2>${esc(team.name)} <span>offense</span></h2>
<p class="stand">${esc(standouts(map, team))}</p>
<div class="field">
<div class="row head"><div class="rl"></div><div>Left</div><div>Middle</div><div>Right</div></div>
${row('Deep<br>pass', 'pass', [3, 4, 5])}
${row('Short<br>pass', 'pass', [0, 1, 2])}
<div class="los"><span>line of scrimmage</span></div>
${row('Run', 'run', [0, 1, 2])}
</div>
<p class="n">${team.pass.plays} passes and ${team.run.plays} runs with a recorded zone. Keeps ${Math.round(100 * team.pass.kept)}% of its own pass difference and ${Math.round(100 * team.run.kept)}% of its run difference.</p>
</section>`
}

function table (map) {
  const rows = []
  for (const type of ['pass', 'run']) {
    map.zones[type].forEach((z, i) => rows.push(`<tr><th scope="row">${esc(zoneName(type, z))}</th><td>${(100 * map.league[type][i]).toFixed(1)}%</td>${map.teams.map(t => `<td>${(100 * t[type].share[i]).toFixed(1)}%</td>`).join('')}</tr>`))
  }
  return `<details><summary>All numbers as a table</summary><div class="scroll"><table><thead><tr><th scope="col">Zone</th><th scope="col">College average</th>${map.teams.map(t => `<th scope="col">${esc(t.name)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div></details>`
}

export function page (map) {
  const { game } = map
  const when = new Date(game.start).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
  const depth = map.depth && map.depth.holds >= 0.99
    ? `In this data a pass is deep from ${map.depth.yards} yards in the air (true of ${(100 * map.depth.holds).toFixed(1)}% of passes with a recorded distance).`
    : 'The feed marks each pass short or deep; where it draws the line is not stated.'
  const title = `${game.away} vs ${game.home}: where each offense goes`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="claude:search" content="A college football zone map for one game. It shows where each of the two offenses has passed and run this season, as shares by depth and direction against the college average, drawn as two field grids with a table of all numbers.">
<style>
:root{color-scheme:light;--page:#f9f9f9;--card:#ffffff;--ink:#191919;--ink2:#5c5c5c;--mid:#efefef;--less:#257de0;--more:#ec4647;--line:#c2c2c2;--reach:45%}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])){color-scheme:dark;--page:#0b0b0b;--card:#191919;--ink:#efefef;--ink2:#a6a6a6;--mid:#333333;--less:#338ced;--more:#eb6263;--line:#474747;--reach:55%}}
:root[data-theme="dark"]{color-scheme:dark;--page:#0b0b0b;--card:#191919;--ink:#efefef;--ink2:#a6a6a6;--mid:#333333;--less:#338ced;--more:#eb6263;--line:#474747;--reach:55%}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:920px;margin:0 auto;padding:24px 16px 40px}
h1{font-size:22px;line-height:1.25;margin:0 0 4px}
h2{font-size:17px;margin:0}
h2 span{font-weight:400;color:var(--ink2)}
.sub{color:var(--ink2);margin:0 0 16px}
.key{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:0 0 16px;color:var(--ink2);font-size:13px}
.scale{display:flex;align-items:center;gap:8px;white-space:nowrap}
.ramp{display:inline-block;width:110px;height:10px;border-radius:4px;background:linear-gradient(90deg,color-mix(in srgb,var(--less) var(--reach),var(--mid)),var(--mid),color-mix(in srgb,var(--more) var(--reach),var(--mid)))}
.teams{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.team{background:var(--card);border-radius:10px;padding:16px}
.stand{margin:6px 0 12px;min-height:2.9em}
.row{display:grid;grid-template-columns:48px repeat(3,minmax(0,1fr));gap:2px;margin-bottom:2px}
.head{color:var(--ink2);font-size:12px;text-align:center}
.rl{color:var(--ink2);font-size:12px;align-self:center;line-height:1.2}
.cell{border-radius:4px;padding:10px 4px;text-align:center;background:color-mix(in srgb,var(--hue) calc(var(--s) * var(--f)),var(--mid))}
.cell.less{--hue:var(--less)}
.cell.more{--hue:var(--more)}
.cell:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
.cell b{display:block;font-size:24px;line-height:1.1}
.cell b small{font-size:13px;font-weight:600}
.cell span{font-size:12px}
.field{--f:.45}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])) .field{--f:.55}}
:root[data-theme="dark"] .field{--f:.55}
.los{display:flex;align-items:center;gap:8px;margin:6px 0 6px 50px;color:var(--ink2);font-size:11px}
.los::before,.los::after{content:"";flex:1;border-top:2px solid var(--line)}
.n{color:var(--ink2);font-size:12px;margin:10px 0 0}
details{margin-top:16px}
summary{cursor:pointer}
.scroll{overflow-x:auto}
table{border-collapse:collapse;margin-top:8px;font-variant-numeric:tabular-nums}
th,td{text-align:right;padding:4px 12px;border-bottom:1px solid var(--line);white-space:nowrap}
th:first-child{text-align:left}
ul{color:var(--ink2);font-size:13px;padding-left:18px;margin-top:16px}
</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
<p class="sub">${esc(game.name ?? '')}${game.name ? ' · ' : ''}${esc(when)} ET · share of each team's passes and of its runs, this season</p>
<div class="key"><span>Compared with the college average, in points:</span><span class="scale"><span>${FULL_AT}+ less often</span><span class="ramp" aria-hidden="true"></span><span>${FULL_AT}+ more often</span></span></div>
<div class="teams">
${map.teams.map(t => panel(map, t)).join('\n')}
</div>
${table(map)}
<ul>
<li>Each big number is a share of that team's passes (six zones) or of its runs (three directions). The small number is the difference from the college average.</li>
<li>Shares are pulled toward the average, because part of a season is a noisy sample. Run direction has the stadium's effect taken out.</li>
<li>${esc(depth)} Left and right follow the play-by-play record, drawn from the offense's side (the usual convention, not confirmed for this feed).</li>
<li>These are season tendencies. Bowl opt-outs, transfers and new play callers are not reflected.</li>
<li>Offense only: in testing, the zones a defense had faced barely carried over to later weeks.</li>
<li>Data provided by CollegeFootballData.com.</li>
</ul>
</main>
</body>
</html>
`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to] = process.argv.slice(2)
  if (!from || !to) { console.log('usage: node scripts/cfb-map-page.mjs <map.json> <out.html>'); process.exit(2) }
  writeFileSync(to, page(JSON.parse(readFileSync(from, 'utf8'))))
  console.log(`wrote ${to}`)
}
