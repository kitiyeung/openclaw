#!/bin/bash
# usage: run-fork.sh <OpenClaw checkout with a build> <work dir>   The "fork" case: five Gateway starts of each arm in turn, one at a time.
set -u -o pipefail; HERE=$(dirname "$(realpath "$0")"); mkdir -p "$2"
for i in 1 2 3 4 5; do for arm in baseline candidate; do
  timeout 300 node "$HERE/bench.mjs" "$1" "$2" fork $arm 19810 2>>"$2/errors.log" | grep '^{' | tee -a "$2/results.jsonl" >/dev/null; echo "done $i $arm $?"
done; done
CASE=fork node "$HERE/summary.mjs" "$2" > "$2/summary.txt"; echo ALL
