# Session doc: the vendor's answer to the old Slash Golf key, measured from a runner (2026-12-10)

**Approval, verbatim.** The question was whether to run a one-shot workflow on a GitHub runner that sends the old Slash Golf key to the vendor's schedule endpoint once, commits only the status and message, and then delete the workflow. The owner's answer on 2026-12-10 was "yes".

**Why it exists.** The client repository's session doc (`jubilant-bassoon` `outbox/cc-session-2026-12-10-slash-golf-out-client.md`, Part 3) recorded the owner's report "Revoked today" and could not read the vendor's answer, because this session's network refuses `live-golf-data.p.rapidapi.com`. Part 3 left the measurement as the owner's call. The owner made it. LAB-FIRST-A puts the build here, and it keeps the vendor's host out of the client repository, which has just stopped using it.

## Result

Run 48671484561 (`push`, head `8b2e410a`, job `success`, 2026-12-10 about 23:22Z). Artifact: `outbox/slash-golf-key-check-20261210T232200Z.json`, committed by the run as `90331285`.

| request | HTTP | body | what the vendor said |
|---|---|---|---|
| `GET https://live-golf-data.p.rapidapi.com/schedule?orgId=1&year=2026`, no key header | **401** | JSON object, 108 bytes | `Invalid API key. Go to https://docs.rapidapi.com/docs/keys-and-key-rotation for more info.` |
| the same request with the old key in `x-rapidapi-key` | **200** | JSON object, 16,089 bytes | no message; quota headers: `x-ratelimit-requests-limit` 250, `x-ratelimit-requests-remaining` 249; `x-ratelimit-scorecards-limit` 20, remaining 20; the free-plans hard limit 500,000, remaining 499,999 |

Verdict printed by the script: `ACCEPTED: the vendor serves the old key (HTTP 200)`. The two answers differ (`oldKeyIsTheSameAnswerAsNoKey: false`), and the no-key answer is the baseline for how a refusal reads on this host: a 401 with "Invalid API key".

**The owner's report and the measurement disagree.** Part 3 of the client session doc, section 18 of the lineup-edge CC-CMD and `HANDOFF.md` part 12 of the client record the key as revoked, on the owner's word alone. At 23:22Z the vendor served a full schedule to that key. What this does not say: why. The candidates are a revocation not yet applied at the vendor, a different key revoked than the one in the removed source, or a revocation in an account that is not the one this key belongs to. None of those was probed and none is claimed. The key is the 50-character token at `ed8203c4:src/legacy/field.js`, one definition line, and that source is in the client's public history.

**What only the owner can do.** Revoke or regenerate that key in the vendor's dashboard, then read the same request again ("To run it again" below). A repeat costs one request against the key's quota.

## What was built and proved

| commit | what | proof |
|---|---|---|
| `8b2e410a` | `outbox/slash-golf-key-check-2026-12-10.mjs` (the check), `outbox/slash-golf-key-check-mutation-2026-12-10.mjs` (its mutation harness), the first run's file `outbox/slash-golf-key-check-mutation-first-run-2026-12-10.json`, `.github/workflows/slash-golf-key-check.yml` and `outbox/.trigger-slash-golf-key-check` | `--self-test` 20 of 20 designed cases (no network, synthetic key); harness 13 of 13 as declared (10 mutants each red for exactly the declared cases, 2 equivalent survivors, 1 control), anchors 12 of 12 unique and applied; the lab's workflow guard 82 of 82, `check:no-bdl` 0 hits over 2,723 of 2,723 tracked files, the staged-outbox pairing, the script-orphans ledger and the literal-secret-writes scan all passed at the door |
| `90331285` | the run's artifact, committed by the workflow | read end to end below |

The harness's declared sets were written into its header from the code before its first run, and the first run matched all 13. Its first-run file is kept as `outbox/slash-golf-key-check-mutation-first-run-2026-12-10.json`.

**How the key was handled (the constraint was: never printed, never written).**

- The script reads the client source on stdin, accepts exactly one `const SLASH_GOLF_KEY = "..."` line (zero or several aborts with exit 3 before any request), and prints `::add-mask::<key>` when it runs under Actions so the runner masks it in every later line.
- It sends the key only as the `x-rapidapi-key` request header, with a 20-second timeout and no retry, and keeps for each answer only the status, a body kind and size, a message cut to 160 characters with the key replaced by `[KEY]`, and an allow-list of headers (rate-limit headers, `retry-after`, `x-rapidapi-version`, `content-type`, `date`).
- It serialises the artifact and aborts (exit 4, nothing written) if the key's text is in it. The same test ran after the run, from the source, against every committed file this session added: the key text is in none of them (matcher control: the extraction found one definition line of 50 characters of the allowed alphabet in the real source, tested without printing it).
- The runner fetched the client history anonymously by full SHA (`git -c http.https://github.com/.extraheader= fetch --depth=1 ... ed8203c40c2f48cebfbdc75de82d55ad35a29f6e`), to keep the laboratory's token from being sent to the other repository (the fetch succeeded; whether the header would have been sent without the override was not tested).

## Coverage (Rule 91)

Two requests (one without the key, one with it), one runner, one reading each, one endpoint (`/schedule`), one key; the vendor was asked nothing else. It does not show: whether the key works on any other endpoint, whether it will keep working (a revocation that propagates later would read differently on a second look), which account owns it, or what a 429 would have read like (the run found quota left). The quota arithmetic (249 of 250 remaining after the request) is read from the headers and is not a statement about earlier use; the vendor's counting rule was not read.

## Cleanup

The workflow and its trigger file are deleted in the commit that adds this document, so the vendor's host does not stay in a runnable workflow. The script, the harness, its first run and the artifact stay in `outbox/` as the record (the NO-BDL-A guard skips `outbox/` by name, and this is not that provider).

## To run it again (after the owner revokes)

Restore `.github/workflows/slash-golf-key-check.yml` from `8b2e410a` (`git show 8b2e410a:.github/workflows/slash-golf-key-check.yml`), push it with a changed `outbox/.trigger-slash-golf-key-check`, and read the new `outbox/slash-golf-key-check-<UTC>.json`. A 401 or 403 with a message that names a subscription would mean the key still exists at the vendor and is not subscribed; a 401 or 403 that reads "Invalid API key" would match the baseline above and mean the vendor no longer knows it.
