. $(dirname $0)/lib.sh; fresh
echo "== 1. Upgrade from 2026.12.27 while a shared browser, started by agent-a, keeps running"
up $STABLE; turn agent-a; turn agent-b; facts | tee $R/f1; down; say "browser: $(box)"; up $HEAD
for k in 1 2 3; do for a in agent-b agent-a; do say "open $k in the chat of $a"; node $R/look.mjs $a 90-upgrade-$a | sed 's/^/  /'; done; done
turn agent-b; turn agent-a; facts | tee $R/f2; cmp $R/f1 $R/f2 && echo "the same container, start time, settings hash and label as before the upgrade"
