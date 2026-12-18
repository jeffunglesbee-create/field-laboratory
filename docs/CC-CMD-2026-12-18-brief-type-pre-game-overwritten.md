# Claude Code Command — the relay is relabelling damaged `pre_game` rows as `pre_game_overwritten`; the laboratory's brief registry has no case for it, and its own corpus holds 36 such rows under the old label

**Branch:** main — commit directly, no feature branch, no PR
**Repo:** field-laboratory
**Filed:** 2026-12-18 by CC, on the owner's "Relabel" (relay session, 2026-12-18), as the laboratory half of `field-relay-nba` `docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md`, section "Earlier days"
**Confidence gate:** `npm run gate` >= 95 before any commit
**Status:** DONE 2026-12-18. Unblock probe: `field-archive` holds 1,468 `pre_game_overwritten` rows (read 2026-12-18 through the D1 connector). Built on the owner's "build the lab brief type case": `PreGameOverwritten` in `src/Journalism.fs`, two checks and the `SEEN` literal in `scripts/journalism-check.mjs`, three mutations in `scripts/mutation-check.mjs`. Runner proof on `proof-brief-type-pgo` @ `3489cb0e`: `verify` 50233014341 success, `verify-full` 50234927629 success (gate record 530 of 530). Record: `outbox/cc-session-2026-12-18-brief-type-pre-game-overwritten-lab.md`.

BUILD-ON-A: searched `docs/` for `brief_type`, `BriefType`, `Unmodelled` and `briefPhase`. `CC-CMD-2026-11-15-brief-phase-card-identity.md` is DONE and concerns the card matcher, not the registry. `CC-CMD-2026-08-20-brief-data-quality.md` is CLOSED. `CC-CMD-2026-08-22-brief-sport-contamination.md` is about sport text. None covers a new type or a mislabelled `pre_game` row. No ruling or hold is touched.

---

## What was measured

Relay session 2026-12-17/18, `field-archive` (D1), read-only SELECTs: 1,468 of 2,650 `pre_game` rows (first date 2026-07-19) have `brief_text` byte-identical to a `game_recap` row of the same game. Cause: `sweepKVBriefs` rewrote the text, score and hash of `pre_game` rows with the recap's (fixed in relay commit `61ec6cac`; the rows already written stay as they were). The owner chose to relabel them, not delete them. The relay writes `brief_type = 'pre_game_overwritten'` to exactly those rows.

The laboratory's own committed corpus holds the same damage. Probe, run in this repo on 2026-12-18:

```
node -e '
const c=JSON.parse(require("fs").readFileSync("data/brief-recency-corpus.json","utf8"));
const b=c.briefs, txt=x=>x.brief_text;
const recaps=new Map();
for(const r of b) if(r.brief_type==="game_recap"&&txt(r)) (recaps.get(r.game_id)||recaps.set(r.game_id,[]).get(r.game_id)).push(txt(r));
let pre=0,eq=0;
for(const r of b) if(r.brief_type==="pre_game"){pre++; if((recaps.get(r.game_id)||[]).includes(txt(r))) eq++}
console.log(pre,eq)'
```

Output: `60 36`. So 36 of the corpus's 60 `pre_game` rows (window 2026-08-23..29, committed 2026-08-29) carry a recap's text. Matching is by exact `game_id`, so it is a lower bound.

Consequence here: `briefPhase PreGame` is `DuringPlay` (`src/Journalism.fs`, `briefPhase`). A damaged row therefore reads as a during-play brief that describes a finished game. After the relabel, a damaged row's phase is not known, and `Unmodelled _ -> NotPhased` already gives that answer ("never displaces a brief whose phase is known"), so the rendering is safe the day the relay writes the type. What is not safe is the registry check.

## What breaks, and when

`scripts/journalism-check.mjs` builds `SEEN` from nine literals plus every `brief_type` in `data/brief-recency-corpus.json`, and asserts `every brief_type production actually writes is modelled`. It passes today because the corpus predates the type. A recapture of the corpus after the relabel puts `pre_game_overwritten` into `SEEN` and that assertion fails with `unmodelled: pre_game_overwritten`. Nothing recaptures the corpus on a schedule (files that read or name it: `journalism-check.mjs` and `docs-check.mjs` read it; `generate-scouting.mjs`, `brief-phase-live-check.mjs` and `live-check.yml` mention it in comments), so the failure waits for a person to recapture.

## The change (when unblocked)

1. `src/Journalism.fs`: add the case `PreGameOverwritten` to `BriefType` with a comment stating what it is and the date it was observed. Add it to `briefTypeName` (`"pre_game_overwritten"`), `briefTypeOfString`, and `briefPhase` (`NotPhased`). Do not map it to `PreGame`: its text is a recap's.
2. `scripts/journalism-check.mjs`: add `'pre_game_overwritten'` beside the nine literals in `SEEN`, so the registry check covers it without a recapture, and assert `briefPhase` for it is `NotPhased` and that it round-trips.
3. Mutation (MUTATE-FIRST-A): map it to `PreGame` in `briefTypeOfString`, and separately drop the `briefPhase` arm; the check must fail on each, with the anchor asserted unique and applied.
4. Do not touch the corpus. It is a capture; the 36 damaged rows in it stay as captured, and are named here.

## Done condition (artifact, VERIFY-ARTIFACT-A)

- `node scripts/journalism-check.mjs` prints the registry assertion with `SEEN` including `pre_game_overwritten`, all PASS, and both mutants reported as failing, in the committed outbox record.
- `npm run gate` >= 95 and `verify` green on the landing commit.
- `grep -c PreGameOverwritten src/Journalism.fs` is at least 3.

## Not in scope

The relay side (sets that exclude the type from the quality alerts, the D1 update) is `field-relay-nba` `9cd89e85` and its session record. The client prints any `brief_type` as text and has 0 references to `pre_game` (`jubilant-bassoon`, `src/legacy/field.js`), so it needs nothing.
