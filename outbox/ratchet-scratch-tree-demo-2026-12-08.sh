#!/bin/bash
# Reproduces what the client's pre-push hook ratchet (jubilant-bassoon scripts/pre-push, the Rule 99 ratchet) does when a gitignored mutation scratch tree sits in the relay checkout's src/.
# Everything happens in throwaway clones under /tmp/rg3; the real working trees are never touched.
#   CLIENT=<jubilant-bassoon checkout> RELAY=<field-relay-nba checkout> [SCRATCH_NAME=<directory name>] bash outbox/ratchet-scratch-tree-demo-2026-12-08.sh
# SCRATCH_NAME defaults to .mutant-tree-demo. Setting it to a name the scanner skips (node_modules) makes scenario 2 pass the ratchet, which the script must report as NO: that is how the check is made to fail on purpose.
# Exit code: 0 only if the three scenarios read as declared: (1) clean clones: ratchet exit 0; (2) a scratch tree in the relay's src/: ratchet exit non-zero and the relay's `git status` still empty; (3) the tree removed: exit 0.
set -u
CLIENT=${CLIENT:-/home/user/jubilant-bassoon}
RELAY=${RELAY:-/home/user/field-relay-nba}
SCRATCH_NAME=${SCRATCH_NAME:-.mutant-tree-demo}
rm -rf /tmp/rg3; mkdir -p /tmp/rg3; cd /tmp/rg3 || exit 9
git clone -q "$CLIENT" jubilant-bassoon || exit 9
git clone -q "$RELAY" field-relay-nba || exit 9
cd jubilant-bassoon || exit 9
rc1=9; rc2=9; rc3=9
run() {
  node scripts/check-absence-collapse.mjs . ../field-relay-nba \
    --require=src/legacy/field.js --require=field-relay-nba/src/index.js \
    --baseline=docs/absence-collapse-baseline.json \
    --baseline=../field-relay-nba/docs/absence-collapse-baseline.json > /tmp/rg3/out.txt 2>&1
  RC=$?
  tail -"${1:-4}" /tmp/rg3/out.txt | cut -c1-230
  echo "exit code: $RC"
}
echo "client $(git rev-parse --short HEAD), relay $(git -C ../field-relay-nba rev-parse --short HEAD); the invocation is scripts/pre-push lines 35 to 39"
echo
echo "== 1. control: clean clones"
run 3; rc1=$RC
echo
echo "== 2. a mutation scratch tree in the relay's src/ (a copy of src/index.js in src/$SCRATCH_NAME/; the relay's .gitignore line 13 ignores .mutant-*)"
st_before=$(git -C ../field-relay-nba status --short | tr '\n' ' ')
mkdir ../field-relay-nba/src/$SCRATCH_NAME && cp ../field-relay-nba/src/index.js ../field-relay-nba/src/$SCRATCH_NAME/index.js
st_after=$(git -C ../field-relay-nba status --short | tr '\n' ' ')
echo "   git status in the relay clone before: [$st_before]  after creating it: [$st_after]"
run 6; rc2=$RC
echo
echo "== 3. the scratch tree removed, nothing else changed"
rm -rf ../field-relay-nba/src/$SCRATCH_NAME
run 3; rc3=$RC
echo
ok=1
[ "$rc1" -eq 0 ] || ok=0
[ "$rc2" -ne 0 ] || ok=0
[ -z "$st_after" ] || ok=0
[ "$rc3" -eq 0 ] || ok=0
echo "scenarios read as declared (control 0, scratch tree non-zero with an empty git status, removed 0): $([ $ok = 1 ] && echo yes || echo NO)  (exit codes $rc1 $rc2 $rc3)"
echo "coverage: 3 of 3 scenarios, one invocation each, on clones of the two repositories as they were when this ran; the real hook was not run here, its argument list is copied from scripts/pre-push"
[ $ok = 1 ] && exit 0 || exit 1
