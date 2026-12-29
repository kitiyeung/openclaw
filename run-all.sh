#!/bin/bash
# usage: run-all.sh <OpenClaw checkout with a build> <work dir>
set -o pipefail; node -e "process.exit(process.versions.node.startsWith(\"24\")?0:1)" || { echo "needs Node 24"; exit 1; }
# Five runs of each arm in turn (ABAB), one at a time. Then one run of each other case.
set -u; HERE=$(dirname "$(realpath "$0")"); mkdir -p "$2"
one() { timeout 170 node "$HERE/bench.mjs" "$1" "$2" "$3" "$4" 19810 | grep '^{' | tee -a "$2/results.jsonl"; }
for i in 1 2 3 4 5; do for arm in baseline candidate; do one "$1" "$2" reset $arm; done; done
for arm in baseline candidate; do one "$1" "$2" order $arm; done
for arm in baseline previous candidate; do one "$1" "$2" reply $arm; done
for arm in baseline previous candidate; do one "$1" "$2" label $arm; done
for arm in baseline candidate; do one "$1" "$2" none $arm; done
for arm in baseline previous candidate; do one "$1" "$2" rewrite $arm; done
node "$HERE/summary.mjs" "$2"
