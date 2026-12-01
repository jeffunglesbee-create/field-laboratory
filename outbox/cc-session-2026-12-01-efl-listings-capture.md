# EFL US streaming listings capture (`2026-12-01`)

## What landed
- [scripts/capture-efl-listings.mjs](../scripts/capture-efl-listings.mjs): fetches five public sources and writes a small decoded JSON snapshot (~55 KB) to `data/efl-listings/latest.json` and `data/efl-listings/YYYY-MM-DD-HHMMZ.json`:
  - `paramount`: Paramount+ EFL show page (`Live Schedule` grid; ~11 days ahead; `streamStart` is ~40 min before kickoff, not kickoff time).
  - `wst`: World Soccer Talk Championship TV schedule (lists all services per match, including CBS Sports Network).
  - `cbs`: CBS Sports dated Championship schedule pages for today + 7 days (absence of a TV entry signals CBS is not streaming the match).
  - `roku`: `i.mjh.nz/Roku/all.xml.gz`, filtered to the CBS Sports Golazo Network channel (`b18a1af4fa8b5c58acd43dbc2cf5cc9f`, ~3 days ahead; raw XML is 37 MB and is never committed).
  - `pluto`: `api.pluto.tv/v2/channels`, filtered to the Golazo Network channel (`63a0e33a45264d000850ed7e`, ~14 hours ahead).
- [.github/workflows/capture-efl-listings.yml](../.github/workflows/capture-efl-listings.yml):
  - Runs daily at `09:00 UTC` (4:00 AM EST / 5:00 AM EDT) for midweek and weekend coverage, plus `10:30 UTC` on Thursday and Saturday (5:30 AM EST / 6:30 AM EDT) before ~7:00 AM ET weekend kickoffs.
  - Also supports `workflow_dispatch`.
  - Commits `data/efl-listings/` and fails the run if any of the five sources failed to decode (no silent defaults).

## Local verification
- `EFL_OUT=/tmp/efl-out node scripts/capture-efl-listings.mjs` exited 0 with all five sources `ok`: `paramount` 18 events, `wst` 42 events (0 untimed after deduplicating the fixture-line consumption), `cbs` 20 events across 8 days, `roku` 59 Golazo programmes, `pluto` 10 Golazo programmes.
- `ruby -ryaml` parsed `.github/workflows/capture-efl-listings.yml` cleanly.
- `npm run check:workflows` passed 71/71.

## Known gaps / next checks
- Neither Roku nor Pluto had an EFL match in today's Tuesday window; Thursday and Saturday captures will verify whether EFL matches appear on Golazo with fixture-level titles.
- Consumer wiring in `field-tonight` (reading `data/efl-listings/latest.json`, team-name normalisation, adding `CBSSportsNetwork` and `Golazo` to `Broadcast.fs`) is not part of this commit.
