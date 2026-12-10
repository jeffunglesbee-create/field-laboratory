#!/usr/bin/env node
// One-shot measurement, run on a GitHub runner because this sandbox's proxy refuses the vendor's host: what does the Slash Golf vendor answer TODAY to the key the client used to carry?
// Spec and owner approval: jubilant-bassoon outbox/cc-session-2026-12-10-slash-golf-out-client.md, Part 3 ("To measure it ..."), and the owner's "yes" of 2026-12-10 to running it.
// The owner reported the key revoked ("Revoked today", 2026-12-10); that report is the only evidence of it. The newest vendor answer on file is an HTTP 429 to /schedule on 2026-12-06.
//
//   git show <removal parent>:src/legacy/field.js | node outbox/slash-golf-key-check-2026-12-10.mjs [--out outbox]     the real run: reads the client source on stdin
//   node outbox/slash-golf-key-check-2026-12-10.mjs --self-test                                                         designed cases only, no network, no key
//
// WHAT IT SENDS: the engine's own request, `GET https://live-golf-data.p.rapidapi.com/schedule?orgId=1&year=<year>` with the headers `x-rapidapi-host` and `Content-Type: application/json`,
// ONCE without `x-rapidapi-key` (the baseline: how a refusal reads) and ONCE with the key found in the source on stdin. No retry: a 429 is the answer, not a fault. Two requests, then it stops.
//
// THE KEY IS NEVER PRINTED OR WRITTEN. It is read from stdin into a variable, registered with the runner's masker (`::add-mask::`) before any request, sent only as a request header, and
// redacted from every string that reaches the artifact; the serialized artifact is then searched for it and the run aborts (exit 4, nothing written) if it is found. The artifact holds
// statuses, a short message, the length of the key and a classification, nothing else of the response body.
//
// COVERAGE (printed in the last line and stored in the artifact, Rule 91): two requests, one runner, one reading each, one endpoint (`/schedule`), one key.
import fs from 'node:fs';
import path from 'node:path';

const HOST = 'live-golf-data.p.rapidapi.com';
const KEY_LINE = /^const SLASH_GOLF_KEY\s*=\s*"([A-Za-z0-9_-]{20,})"\s*;/gm;

// the key literal of the client source: exactly one definition line, or null
export function extractKey(src) {
  const all = [...String(src).matchAll(KEY_LINE)];
  return all.length === 1 ? all[0][1] : null;
}

// one response -> the fields the artifact may hold. The message is the JSON `message` if there is one, else the first 160 characters of the text; the key is redacted from it either way.
export function summarize(status, headers, text, key) {
  const redact = (s) => (key ? String(s).split(key).join('[KEY]') : String(s));
  let message = null;
  let bodyKind = 'empty';
  const t = String(text || '');
  if (t.trim()) {
    try {
      const j = JSON.parse(t);
      bodyKind = Array.isArray(j) ? 'json-array' : typeof j === 'object' && j ? 'json-object' : 'json-scalar';
      if (j && typeof j === 'object' && typeof j.message === 'string') message = redact(j.message).slice(0, 160);
    } catch (_e) {
      bodyKind = 'text';
    }
    if (message === null && bodyKind === 'text') message = redact(t.trim()).slice(0, 160);
  }
  const seen = {};
  for (const [k, v] of Object.entries(headers || {})) {
    if (/^(x-ratelimit-|retry-after$|x-rapidapi-version$|content-type$|date$)/i.test(k)) seen[k.toLowerCase()] = redact(v).slice(0, 120);
  }
  return { status, bodyKind, bodyBytes: Buffer.byteLength(t), message, headers: seen };
}

// the doc's rule (Part 3): a 429 or a 200 means the vendor still accepts the key; a 401 or 403 means read the message, and "not subscribed" would mean the key still exists on the vendor's side.
export function classify(oldKey) {
  const { status } = oldKey;
  const msg = String(oldKey.message || '');
  if (!status) return 'REQUEST-FAILED: no HTTP answer, nothing is shown about the key';
  if (status === 200) return 'ACCEPTED: the vendor serves the old key (HTTP 200)';
  if (status === 429) return 'ACCEPTED: the vendor still counts the old key against its quota (HTTP 429)';
  if (status === 401 || status === 403) {
    if (/not subscribed|subscribe/i.test(msg)) return `KEY-EXISTS: refused for subscription, not for the key (HTTP ${status}); the key is still known to the vendor`;
    return `REJECTED: the vendor refuses the old key (HTTP ${status}); read the message`;
  }
  return `UNCLASSIFIED: HTTP ${status}; read the message`;
}

// true when the two answers are the same refusal: same status and same message
export function sameAs(a, b) {
  return a.status === b.status && (a.message || '') === (b.message || '');
}

export function assertNoKey(serialized, key) {
  if (key && String(serialized).includes(key)) throw new Error('the key is in the artifact');
  return true;
}

export function buildArtifact({ year, ranAt, source, noKey, oldKey, keyLength }, key) {
  const art = {
    probe: 'slash-golf-key-check',
    ranAt,
    request: `GET https://${HOST}/schedule?orgId=1&year=${year}`,
    keySource: source,
    keyLength,
    noKey,
    oldKey,
    oldKeyIsTheSameAnswerAsNoKey: sameAs(noKey, oldKey),
    verdict: classify(oldKey),
    coverage: 'two requests (one without the key, one with it), one runner, one reading each, one endpoint (/schedule), one key; the vendor was asked nothing else',
  };
  assertNoKey(JSON.stringify(art), key);
  return art;
}

function selfTest() {
  const K = 'KEYKEYKEYKEYKEYKEYKEYKEYKEYKEYKEYKEYKEY12';
  const src = (n) => Array.from({ length: n }, () => `const SLASH_GOLF_KEY  = "${K}";`).join('\n');
  const noKey = { status: 403, message: 'Missing RapidAPI application key' };
  const cases = [
    ['C1 extractKey finds the one literal', () => extractKey(`x\n${src(1)}\ny`) === K],
    ['C2 extractKey is null when there is none', () => extractKey('const A = 1;') === null],
    ['C3 extractKey is null when there are two definitions', () => extractKey(src(2)) === null],
    ['C4 summarize reads the JSON message', () => summarize(403, {}, JSON.stringify({ message: 'You are not subscribed to this API.' }), K).message === 'You are not subscribed to this API.'],
    ['C5 summarize redacts the key from a text body', () => { const s = summarize(500, {}, `oops ${K} oops`, K); return !JSON.stringify(s).includes(K) && s.message.includes('[KEY]'); }],
    ['C6 summarize redacts the key from a JSON message', () => { const s = summarize(403, {}, JSON.stringify({ message: `bad ${K}` }), K); return !JSON.stringify(s).includes(K) && s.message === 'bad [KEY]'; }],
    ['C7 summarize keeps only the allow-listed headers', () => { const s = summarize(429, { 'X-RateLimit-Remaining': '0', 'x-rapidapi-key': K, 'set-cookie': 'a=b', 'Retry-After': '30' }, '', K); return JSON.stringify(Object.keys(s.headers).sort()) === JSON.stringify(['retry-after', 'x-ratelimit-remaining']); }],
    ['C8 classify 200 is ACCEPTED', () => classify({ status: 200 }).startsWith('ACCEPTED')],
    ['C9 classify 429 is ACCEPTED', () => classify({ status: 429 }).startsWith('ACCEPTED')],
    ['C10 classify 403 "not subscribed" is KEY-EXISTS', () => classify({ status: 403, message: 'You are not subscribed to this API.' }).startsWith('KEY-EXISTS')],
    ['C11 classify 403 "Invalid API key" is REJECTED', () => classify({ status: 403, message: 'Invalid API key' }).startsWith('REJECTED')],
    ['C12 classify 401 is REJECTED', () => classify({ status: 401, message: 'Unauthorized' }).startsWith('REJECTED')],
    ['C13 classify status 0 is REQUEST-FAILED', () => classify({ status: 0 }).startsWith('REQUEST-FAILED')],
    ['C14 classify 500 is UNCLASSIFIED', () => classify({ status: 500 }).startsWith('UNCLASSIFIED')],
    ['C15 sameAs is true for the same status and message', () => sameAs({ status: 403, message: 'm' }, { status: 403, message: 'm' }) === true],
    ['C16 sameAs is false when only the message differs', () => sameAs({ status: 403, message: 'm' }, { status: 403, message: 'n' }) === false],
    ['C17 assertNoKey throws when the key is present', () => { try { assertNoKey(`a ${K} b`, K); return false; } catch (_e) { return true; } }],
    ['C18 assertNoKey passes when it is absent', () => assertNoKey('a b', K) === true],
    ['C19 buildArtifact never carries the key even if the vendor echoed it', () => { const old = summarize(403, {}, JSON.stringify({ message: `bad ${K}` }), K); const a = buildArtifact({ year: 2026, ranAt: 't', source: 's', noKey, oldKey: old, keyLength: K.length }, K); return !JSON.stringify(a).includes(K); }],
    ['C20 buildArtifact aborts if a raw key reaches it', () => { try { buildArtifact({ year: 2026, ranAt: 't', source: 's', noKey, oldKey: { status: 403, message: `bad ${K}` }, keyLength: K.length }, K); return false; } catch (_e) { return true; } }],
  ];
  let bad = 0;
  for (const [label, f] of cases) { let pass = false; try { pass = !!f(); } catch (_e) { pass = false; } if (!pass) bad += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}`); }
  console.log(`self-test: ${cases.length - bad} of ${cases.length} cases as declared (designed inputs only: no network, no real key)`);
  process.exit(bad ? 1 : 0);
}

async function ask(url, headers) {
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    const text = await r.text();
    const h = {};
    r.headers.forEach((v, k) => { h[k] = v; });
    return { status: r.status, headers: h, text };
  } catch (e) {
    return { status: 0, headers: {}, text: `request failed: ${e && e.name ? e.name : 'error'}` };
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const outDir = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : 'outbox';
  const src = fs.readFileSync(0, 'utf8');
  const key = extractKey(src);
  if (!key) { console.error(`ABORT: stdin (${src.length} chars) holds ${[...src.matchAll(KEY_LINE)].length} Slash Golf key definition lines; exactly one is needed. Nothing was sent.`); process.exit(3); }
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::add-mask::${key}`);
  const ranAt = new Date().toISOString();
  const year = ranAt.slice(0, 4);
  const url = `https://${HOST}/schedule?orgId=1&year=${year}`;
  const base = { 'x-rapidapi-host': HOST, 'Content-Type': 'application/json' };
  const a = await ask(url, base);
  const b = await ask(url, { ...base, 'x-rapidapi-key': key });
  const noKey = summarize(a.status, a.headers, a.text, key);
  const oldKey = summarize(b.status, b.headers, b.text, key);
  let art;
  try { art = buildArtifact({ year, ranAt, source: 'jubilant-bassoon ed8203c4:src/legacy/field.js (the removal\'s parent), const SLASH_GOLF_KEY', noKey, oldKey, keyLength: key.length }, key); }
  catch (e) { console.error(`ABORT: ${e.message}; nothing was written`); process.exit(4); }
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `slash-golf-key-check-${ranAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}.json`);
  fs.writeFileSync(file, `${JSON.stringify(art, null, 1)}\n`);
  console.log(`no key:  HTTP ${noKey.status}  ${noKey.message === null ? '(no message)' : JSON.stringify(noKey.message)}`);
  console.log(`old key: HTTP ${oldKey.status}  ${oldKey.message === null ? '(no message)' : JSON.stringify(oldKey.message)}`);
  console.log(`same answer as no key: ${art.oldKeyIsTheSameAnswerAsNoKey}`);
  console.log(`verdict: ${art.verdict}`);
  console.log(`wrote ${file}`);
  console.log(`coverage: ${art.coverage}`);
  process.exit(a.status && b.status ? 0 : 1);
}

if (process.argv.includes('--self-test')) selfTest();
else if (import.meta.url === `file://${process.argv[1]}`) await main();
