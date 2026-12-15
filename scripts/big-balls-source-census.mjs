#!/usr/bin/env node
/**
 * Read-only Big Balls Sports Data source census.
 * No FIELD ingestion, persistence, or production writes.
 */
import { mkdir, writeFile } from "node:fs/promises";

const BASE = (process.env.BBS_API_BASE || "https://api.bigballsdata.com").replace(/\/$/, "");
const KEY = process.env.BIGBALLS_API_KEY || "";
const TIMEOUT_MS = 15000;
const startedAt = new Date().toISOString();

function compactRow(row) {
  if (!row || typeof row !== "object") return row;
  const fields = ["id","sport","league","season","home","away","home_team","away_team","kickoff_utc","status","score","has_odds"];
  const sample = {};
  for (const key of fields) if (key in row) sample[key] = row[key];
  return { keys: Object.keys(row), sample };
}

function summarize(body) {
  if (Array.isArray(body)) return { kind: "array", count: body.length, sample: body.slice(0,3).map(compactRow) };
  if (!body || typeof body !== "object") return { value: body };
  const data = body.data;
  return {
    kind: "object",
    topLevelKeys: Object.keys(body),
    data: Array.isArray(data)
      ? { count: data.length, sample: data.slice(0,3).map(compactRow) }
      : data && typeof data === "object" ? data : data ?? null,
    meta: body.meta ?? null,
    error: body.error ?? null
  };
}

async function get(path, auth = false) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const headers = { accept: "application/json" };
  if (auth && KEY) headers.authorization = `Bearer ${KEY}`;
  const t0 = Date.now();
  try {
    const response = await fetch(`${BASE}${path}`, { headers, signal: controller.signal });
    const raw = await response.text();
    let body;
    try { body = JSON.parse(raw); } catch { body = { nonJsonPreview: raw.slice(0,400) }; }
    return {
      path, status: response.status, ok: response.ok, latencyMs: Date.now()-t0,
      headers: {
        bbsVersion: response.headers.get("bbs-version"),
        rateLimit: response.headers.get("ratelimit"),
        retryAfter: response.headers.get("retry-after")
      },
      response: summarize(body)
    };
  } catch (e) {
    return { path, ok: false, latencyMs: Date.now()-t0, error: e.name === "AbortError" ? "timeout" : String(e) };
  } finally { clearTimeout(timer); }
}

const results = [];
// These two catalogue routes are explicitly public and are safe to probe without a key.
const sports = await get("/v1/sports");
const coverage = await get("/v1/coverage");
results.push(sports, coverage);

if (KEY) {
  results.push(await get("/v1/user/me", true));
  const rows = sports.response?.data;
  const catalogue = Array.isArray(rows) ? rows : [];
  const slugs = [...new Set(catalogue.map(x => x?.slug).filter(x => typeof x === "string" && x.length))];
  for (const slug of slugs.slice(0, 9)) {
    results.push(await get(`/v1/matches?sport=${encodeURIComponent(slug)}&limit=3`, true));
  }
} else {
  results.push({ path: "/v1/user/me", skipped: true, reason: "BIGBALLS_API_KEY GitHub Actions secret is not configured." });
  results.push({ path: "/v1/matches", skipped: true, reason: "Authenticated sample calls require BIGBALLS_API_KEY." });
}

const report = {
  probe: "Big Balls Sports Data — Source Census",
  mode: "read-only; no FIELD ingestion, persistence, or production writes",
  startedAt,
  completedAt: new Date().toISOString(),
  baseUrl: BASE,
  authenticationConfigured: Boolean(KEY),
  requestCount: results.filter(x => !x.skipped).length,
  results
};

await mkdir("outbox", { recursive: true });
await writeFile("outbox/big-balls-source-census-latest.json", JSON.stringify(report, null, 2) + "\n");
const lines = [
  "# Big Balls Sports Data — Source Census",
  "",
  `- Started: ${startedAt}`,
  `- Completed: ${report.completedAt}`,
  `- Authentication configured: ${report.authenticationConfigured}`,
  `- Requests: ${report.requestCount}`,
  "- Mode: read-only; no FIELD ingestion, persistence, or production writes",
  ""
];
for (const item of results) {
  lines.push(`## ${item.path}`);
  if (item.skipped) lines.push(`Skipped: ${item.reason}`);
  else {
    lines.push(`- HTTP: ${item.status ?? "no response"}`, `- Latency: ${item.latencyMs ?? "n/a"} ms`);
    if (item.headers?.bbsVersion) lines.push(`- BBS-Version: ${item.headers.bbsVersion}`);
    if (item.error) lines.push(`- Error: ${item.error}`);
    lines.push("", "```json", JSON.stringify(item.response ?? {}, null, 2), "```");
  }
  lines.push("");
}
await writeFile("outbox/big-balls-source-census-latest.md", lines.join("\n"));
console.log(JSON.stringify({
  probe: report.probe, authenticationConfigured: report.authenticationConfigured,
  requestCount: report.requestCount,
  results: results.map(x => ({path:x.path,status:x.status,ok:x.ok,skipped:x.skipped,latencyMs:x.latencyMs,error:x.error}))
}, null, 2));
if (results.some(x => x.path === "/v1/user/me" && x.status === 401)) process.exitCode = 2;
