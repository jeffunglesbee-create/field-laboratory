# Session 2026-12-20 (laboratory): the drift sentinel reads whether the relay files a late NHL recap under its game's day

Scope: `scripts/cc-cmd-followup.mjs` (the drift sentinel's executor) and its mutation entries in `scripts/mutation-check.mjs`, for the claim recorded as item 8 (vii) of
`docs/CC-CMD-2026-08-23-finality-dimension.md`. The covering CC-CMD is that one (BUILD-ON-A): no new CC-CMD was filed. The owner's words that started the
relay work: "Yes, build it locally" (push held); the owner's ruling it serves: "Dating a day later is not intended."

The relay build this reads is field-relay-nba `c68d97bd0` (local, not pushed, not deployed). Its session doc is
`outbox/cc-session-2026-12-20-brief-row-date-relay.md` in that repository.

## Why the verifier exists

The lab's `staged-verifier-check` refuses a STAGED claim with no executor ("a claim with no owner"). The claim is that a production job carries `gameDay`, which can only
be read after the relay is pushed and deployed and an NHL game ends after 00:00Z. The sentinel reads the relay daily at 06:35Z, so the read is automated rather than left to
someone remembering to look.

## Premises tested (Rule 100), one command each

| premise | command | result |
|---|---|---|
| a recap written on a later UTC day than its `date` is evidence the fix is live | D1 `field-archive`: `SUM(substr(created_at,1,10) > date)` over `game_recap` rows since 2026-12-06 grouped by `source` | **refuted.** `cron`: 63 of 496; `completion-trigger`: 0 of 15; `kv_sweep`: 0 of 2 |
| narrowing to the NHL-final site's rows removes them | the same, by sport and `game_id LIKE 'nhl:%'` | `nhl:`-keyed `cron` NHL: 108 rows, 0 written later than their date, 0 earlier. The 63 are ESPN-keyed: NHL 24, NBA 27, NFL 7, CFB 3, MLS 2 |
| `GET /context/date/<D>` carries `date`, `created_at`, `source`, `brief_type`, `game_id` | `curl` of `/context/date/2026-12-19` | `briefs` array of 474 with those keys; `created_at` is `YYYY-MM-DD HH:MM:SS` |
| the predicate reads `not yet` on today's relay | `node scripts/cc-cmd-followup.mjs` live | `not yet` on `?probe /context/date/2026-12-19` (10 `nhl:` cron rows, all written on their own day) |
| the `nhl:`-keyed `cron` rows are the NHL-final site's | read `src/index.js` of the relay at `c68d97bd0` | the site sends `eventId: g.id` (5587), and the NHL adapter sets `id: \`nhl:${g.id}\`` (1644). The cron-game site sends `eventId = ev.id` (10158); **I did not trace which feed's ids reach it for the NHL**. The data is consistent with ESPN ids (39 NHL `cron` recaps carry another key) but is not a proof that no `cron` site writes an `nhl:` id |

The first row is the one that mattered: the obvious predicate would have read LANDED on the day it was written, on 63 rows nobody had changed.

## What was built

- `briefRowDateLanded` in `scripts/cc-cmd-followup.mjs`: three states. `null` when no `nhl:`-keyed `cron` `game_recap` is filed under the date; `true` when one was written on a
  later UTC day than the day it is filed under; `false` otherwise or when the body is not the contracted shape. A day string must match `YYYY-MM-DD` at both ends.
- An open ASKS entry `CC-CMD-2026-08-23-finality-dimension (A1 follow-on item 8, brief-row-date)`, route `/context/date/<yesterday UTC>`, with a negative control (a real
  row written on its own day).
- Self-test: 12 rows (the fix live; one late row among same-day rows; the real pre-fix shape; the 63 as a control row; completion-trigger and kv_sweep rows; a `pre_game`
  brief; an NHL-free day is null; a same-day row at 23:59:59 is not later; malformed days; malformed bodies; the route names one date).
- Ten mutation entries `drift-brief-row-date-*` in `scripts/mutation-check.mjs`.

## Verified, with the artifact

- `node scripts/cc-cmd-followup.mjs --self-test`: 86 of 86.
- `node scripts/mutation-check.mjs --ids <the 10>`: the unmutated tree passes and 10 of 10 mutations are caught, tree restored (`git status` shows only the two edited files).
- `node scripts/mutation-check.mjs --anchors`: `checked 2725 of 2728 mutation anchors; 0 stale`.
- `node scripts/staged-verifier-check.mjs`: 3 staged claims, all resolved locally, including `brief-row-date @ drift-sentinel.yml`.
- One control I strengthened after reading my own rows: a malformed `created_at` of `12345` sorts below a date string, so dropping the day-format test survived it. The control now
  also carries `'tomorrow'` and a `date` of `'yesterday'`, and the `accepts-any-string-as-a-day` mutation is caught by them.

## Not verified, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| the entry reading LANDED | the relay is not pushed or deployed | the owner says yes to the push, the relay deploys, and an NHL game ends after 00:00Z | `node scripts/cc-cmd-followup.mjs` prints `LANDED` for `brief-row-date`; or `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/context/date/<D> \| node -e '...'` with a `game_recap` `nhl:` `cron` row whose `created_at` day is after its `date` |
| promotion to the fatal list | the entry has not yet read LANDED on a sentinel run | a second distinct probe date reads LANDED (the file's own criterion) | the sentinel's log shows `LANDED` on two dates; then move it with `landedOn` and `landedIn` |
| game-complete and golf-round | they send no `gameDay` by design (no start time in scope; golf not read) | the owner decides how game-complete gets a game day | this entry does not read them; a second predicate would be needed |
| the push | the owner's yes | the owner says yes | `git merge-base --is-ancestor HEAD origin/main` |
