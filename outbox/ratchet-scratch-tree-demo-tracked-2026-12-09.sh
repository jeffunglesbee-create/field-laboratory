#!/bin/bash
# The 2026-12-08 scratch-tree demo (outbox/ratchet-scratch-tree-demo-2026-12-08.sh), run again with `--tracked` (jubilant-bassoon scripts/check-absence-collapse.mjs; Task 5 of
# docs/CC-CMD-2026-12-07-ratchet-before-push.md, "Decision 2026-12-09"). A COPY, not an edit: the 2026-12-08 script and its output stay as the evidence of what the walk did.
# Everything happens in throwaway clones under /tmp/rg3; the real working trees are never touched. The clones are of the repositories' COMMITTED HEADs, so the client must have committed `--tracked` first.
#   CLIENT=<jubilant-bassoon checkout> RELAY=<field-relay-nba checkout> [SCRATCH_NAME=<directory name>] [TRACKED=0] bash outbox/ratchet-scratch-tree-demo-tracked-2026-12-09.sh
# Three differences from the 2026-12-08 script, and only these:
#   1. the invocation carries `--tracked` (TRACKED=0 leaves it off, which is the 2026-12-08 invocation, and is the check made to fail on purpose: see 3);
#   2. scenario 2 is DECLARED to exit 0 (the ignored scratch tree is not read), with the relay's `git status` still empty, the scratch directory not named in the output, and the coverage line
#      `--tracked: read N tracked files of M under ../field-relay-nba` printed in the scenario's own output (Rule 91); the 2026-12-08 script declared non-zero;
#   3. with TRACKED=0 the same declarations are asserted against the walk, scenario 2 is refused, and the script must report NO and exit 1 (Rule 90: an assertion is trusted once it has failed on purpose).
# Exit code: 0 only if the three scenarios read as declared: (1) clean clones: exit 0; (2) a scratch tree in the relay's src/: exit 0, empty git status, not named, coverage line printed; (3) the tree removed: exit 0.
set -u
CLIENT=${CLIENT:-/home/user/jubilant-bassoon}
RELAY=${RELAY:-/home/user/field-relay-nba}
SCRATCH_NAME=${SCRATCH_NAME:-.mutant-tree-demo}
TRACKED=${TRACKED:-1}
FLAG=
[ "$TRACKED" = 1 ] && FLAG=--tracked
rm -rf /tmp/rg3; mkdir -p /tmp/rg3; cd /tmp/rg3 || exit 9
git clone -q "$CLIENT" jubilant-bassoon || exit 9
git clone -q "$RELAY" field-relay-nba || exit 9
cd jubilant-bassoon || exit 9
rc1=9; rc2=9; rc3=9
run() {   # run <tag>: the hook's invocation, its output kept in /tmp/rg3/out-<tag>.txt, the lines that carry the verdict and the coverage printed
  node scripts/check-absence-collapse.mjs . ../field-relay-nba \
    $FLAG --require=src/legacy/field.js --require=field-relay-nba/src/index.js \
    --baseline=docs/absence-collapse-baseline.json \
    --baseline=../field-relay-nba/docs/absence-collapse-baseline.json > "/tmp/rg3/out-$1.txt" 2>&1
  RC=$?
  grep -E 'ratchet OK|RATCHET|--tracked: read' "/tmp/rg3/out-$1.txt" | cut -c1-230
  echo "exit code: $RC"
}
echo "client $(git rev-parse --short HEAD), relay $(git -C ../field-relay-nba rev-parse --short HEAD); the invocation is scripts/pre-push's, $([ "$TRACKED" = 1 ] && echo 'with --tracked' || echo 'WITHOUT --tracked (the check made to fail on purpose)')"
echo
echo "== 1. control: clean clones"
run 1; rc1=$RC
echo
echo "== 2. a mutation scratch tree in the relay's src/ (a copy of src/index.js in src/$SCRATCH_NAME/; the relay's .gitignore line 13 ignores .mutant-*)"
st_before=$(git -C ../field-relay-nba status --short | tr '\n' ' ')
mkdir ../field-relay-nba/src/$SCRATCH_NAME && cp ../field-relay-nba/src/index.js ../field-relay-nba/src/$SCRATCH_NAME/index.js
st_after=$(git -C ../field-relay-nba status --short | tr '\n' ' ')
echo "   git status in the relay clone before: [$st_before]  after creating it: [$st_after]"
run 2; rc2=$RC
echo
echo "== 3. the scratch tree removed, nothing else changed"
rm -rf ../field-relay-nba/src/$SCRATCH_NAME
run 3; rc3=$RC
echo
ok=1
[ "$rc1" -eq 0 ] || ok=0
[ "$rc2" -eq 0 ] || ok=0
[ -z "$st_after" ] || ok=0
grep -q -- '--tracked: read [0-9]* tracked files of [0-9]* under \.\./field-relay-nba' /tmp/rg3/out-2.txt || ok=0
grep -q -F -- "$SCRATCH_NAME" /tmp/rg3/out-2.txt && ok=0
[ "$rc3" -eq 0 ] || ok=0
echo "scenarios read as declared (control 0, scratch tree 0 with an empty git status, the tree not named and the coverage line printed, removed 0): $([ $ok = 1 ] && echo yes || echo NO)  (exit codes $rc1 $rc2 $rc3)"
echo "coverage: 3 of 3 scenarios, one invocation each, on clones of the two repositories as they were when this ran; the real hook was not run here, its argument list is copied from scripts/pre-push"
[ $ok = 1 ] && exit 0 || exit 1
