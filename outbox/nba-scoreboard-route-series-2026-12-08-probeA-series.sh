#!/bin/bash
# Usage: probeA-series.sh <runs.tsv> <out.tsv>
# For each completed deploy.yml run of field-relay-nba (id, created_at, event, conclusion), read the log of its job named "deploy" and print the
# "PROBE A" step's own lines: `NBA scoreboard: <HTTP status>` and, when the status was 200, the line that follows it
# (`✅ NBA CDN OK — games today: N`, or the 200-but-unexpected-JSON warning). A run whose log has no such line is printed as "no PROBE A line".
IN="$1"; OUT="$2"; : > "$OUT"
while IFS=$'\t' read -r RID CAT EVT CON; do
  J=$(gh api "repos/jeffunglesbee-create/field-relay-nba/actions/runs/$RID/jobs?per_page=20" --jq '.jobs[] | select(.name=="deploy") | .id' 2>/dev/null | head -1)
  if [ -z "$J" ]; then printf '%s\t%s\t%s\t%s\tNO-DEPLOY-JOB\t\n' "$CAT" "$RID" "$EVT" "$CON" >> "$OUT"; continue; fi
  T=$(gh api "repos/jeffunglesbee-create/field-relay-nba/actions/jobs/$J/logs" 2>/dev/null | sed -E 's/^[^ ]+Z //' | grep -a -A1 -m1 -E "^NBA scoreboard: [0-9]+")
  S=$(printf '%s\n' "$T" | sed -n '1p'); G=$(printf '%s\n' "$T" | sed -n '2p')
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$CAT" "$RID" "$EVT" "$CON" "${S:-no PROBE A line}" "$G" >> "$OUT"
done < "$IN"
