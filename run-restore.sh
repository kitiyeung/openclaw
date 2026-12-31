#!/bin/bash
# usage: run-restore.sh <checkout with bench.patch and a build> <work dir> [cases]
# One run at a time: on a full machine the memory index is late, and OpenClaw then sends its "Project Memory (removed)" note in another turn.
set -u; HERE=$(dirname "$(realpath "$0")"); mkdir -p "$2"
one() { SEND=$4 timeout 280 node "$HERE/bench.mjs" "$REPO" "$OUT" "$1" "$2" "$3" 2>>"$OUT/errors.log" | grep '^{' >> "$OUT/results.jsonl"; grep -aE 'MAINTAIN|ENGINE|MOVED|maintain failed|lane task error' "$OUT/run-$3/gateway.log" | sed 's/\x1b\[[0-9;]*m//g' > "$OUT/log-$1-$2.txt"; echo "done $1 $2"; }
REPO=$1; OUT=$2; port=19810
for c in ${3:-rewrite rewrite-unreadable rewrite-moved}; do
  ( for arm in baseline candidate; do one $c $arm $port agent; done )
done
if [ -z "${3:-}" ]; then for arm in baseline candidate; do one compact-reply $arm 19810 chat; done; fi
echo ALL
