#!/bin/bash
# usage: run-head.sh <checkout with bench.patch and a build> <work dir>
# Every main case on one head, one run at a time: "reset" five starts of each side in turn, the other cases one start of each.
set -u -o pipefail; HERE=$(dirname "$(realpath "$0")"); mkdir -p "$2"
one() { timeout 300 node "$HERE/bench.mjs" "$1" "$2" "$3" "$4" 19810 2>>"$2/errors.log" | grep '^{' >> "$2/results.jsonl"; echo "done $3 $4 $?"; }
for i in 1 2 3 4 5; do for arm in baseline candidate; do one "$1" "$2" reset $arm; done; done
for c in compact pending fork order label none; do for arm in baseline candidate; do one "$1" "$2" $c $arm; done; done
for c in reset compact pending fork order label none; do echo "== $c"; CASE=$c node "$HERE/summary.mjs" "$2"; done > "$2/summary.txt"; echo ALL
