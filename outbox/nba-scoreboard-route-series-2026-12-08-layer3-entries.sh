#!/bin/bash
# Usage: layer3-entries.sh <jubilant-bassoon job id>...
# For each Layer 3 job: its run, the run's head SHA, whether that head contains 9278e0c (the commit after which fetchNBARelayScores no longer asks
# the scoreboard route while FIELD_V2_SOURCES.nba is on and debug is off), the number of log lines naming todaysScoreboard_00.json, and, for every
# `Received array` line, how many quoted `NNN https://...` entries it holds and how many of them name the route. Reads GitHub only (gh api).
R=jeffunglesbee-create/jubilant-bassoon
GATE=9278e0c
for J in "$@"; do
  META=$(gh api "repos/$R/actions/jobs/$J" --jq '[.run_id,.started_at,.completed_at,.conclusion]|@tsv')
  RUN=$(printf '%s' "$META" | cut -f1); JS=$(printf '%s' "$META" | cut -f2); JE=$(printf '%s' "$META" | cut -f3); JC=$(printf '%s' "$META" | cut -f4)
  RM=$(gh api "repos/$R/actions/runs/$RUN" --jq '[.created_at,.head_sha,.event]|@tsv')
  RC=$(printf '%s' "$RM" | cut -f1); HEAD=$(printf '%s' "$RM" | cut -f2)
  REL=$(gh api "repos/$R/compare/$GATE...$HEAD" --jq .status 2>/dev/null)
  case "$REL" in ahead|identical) HAS="contains $GATE";; *) HAS="does NOT contain $GATE (compare status: ${REL:-unknown})";; esac
  LOG=$(gh api "repos/$R/actions/jobs/$J/logs" 2>/dev/null | sed -E 's/^[^ ]+Z //')
  N=$(printf '%s\n' "$LOG" | grep -a -c todaysScoreboard_00.json)
  PER=$(printf '%s\n' "$LOG" | grep -a "Received array" | awk '{m=gsub(/"[0-9][0-9][0-9] https?:[^"]*"/,"&"); n=gsub(/todaysScoreboard_00\.json/,"&"); print m" entries ("n" naming the route)"}' | sort | uniq -c | sed -E 's/^ +([0-9]+) (.*)$/\1 line(s) with \2/' | paste -sd';' -)
  RES=$(printf '%s\n' "$LOG" | grep -a -E "^[[:space:]]+[0-9]+ (passed|failed|skipped)" | sed -E 's/^[[:space:]]+//; s/ \([0-9.]+s\)//' | awk '!s[$0]++' | paste -sd',' -)
  FAILS=$(printf '%s\n' "$LOG" | grep -a -E "^[[:space:]]+[0-9]+\) \[chromium\]" | sed -E 's/^[[:space:]]+[0-9]+\) \[chromium\] › field_browser.test.js:[0-9]+:[0-9]+ › //' | cut -c1-90 | paste -sd'|' -)
  printf 'job %s | run %s | run created %s | head %s | %s\n' "$J" "$RUN" "$RC" "${HEAD:0:7}" "$HAS"
  printf '   job %s -> %s, conclusion %s\n' "$JS" "$JE" "$JC"
  printf '   log lines naming the URL: %s | Received array lines: %s\n' "$N" "${PER:-none}"
  printf '   result lines: %s | failing tests: %s\n' "${RES:-none}" "${FAILS:-none}"
done
