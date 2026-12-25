# rig for desktop-old-settings.txt: R holds env.sh (state directory and token), gw.sh (gateway run), turn.sh (one agent turn) and the stub model
OC="node openclaw.mjs"
say(){ echo "$(date -u +%H:%M:%S) $*"; }
box(){ docker ps --no-trunc --format '{{.ID}} {{.Status}}' --filter name=sbx-browser | cut -c1-12,65-; }
up(){ (setsid nohup bash $R/gw.sh >> $R/gw.log 2>&1 &); for i in $(seq 60); do curl -sf http://127.0.0.1:19801/health >/dev/null && break; sleep 1; done; say "Gateway is up: $($OC --version)"; }
down(){ local p=$(cat $R/gw.pid); kill -TERM $p; for i in $(seq 40); do [ -d /proc/$p ] || break; sleep 1; done; say "Gateway stopped"; }
turn(){ bash $R/turn.sh "OPEN-PAGE http://172.17.0.1:19803/order.html?$RANDOM" > $R/turn.out 2>&1; say "agent turn opened a page (exit $?); browser container: $(box)"; }
set_(){ $OC config set "$1" "$2" > /dev/null 2>&1; say "config set $1 $2 (exit $?)"; sleep 4; }
look(){ say "open Desktop on the sandbox browser"; node $R/look.mjs $1 $R/shots; }
pane(){ say "open the Desktop pane in the chat"; node $R/look.mjs $1 $R/shots pane; }
## case 1
B=agents.defaults.sandbox.browser
up; turn; look 1-current
set_ $B.autoStartTimeoutMs 15000; turn; look 2-old-settings; pane 2-old-settings-pane
say "Gateway log: $(grep -h 'sandbox browser lookup failed\|recently used' $R/gw.log | tail -3)"
## case 2
say "the documented command with the Gateway still running: $($OC sandbox recreate --browser --agent proof --force 2>&1 | grep -v '^$' | tail -2 | tr '\n' ' ' | cut -c1-300)"
down; $OC sandbox recreate --browser --agent proof --force 2>&1 | grep -v '^$' | sed 's/^/  /'
up; look 3-after-recreate; turn; look 4-new-browser
## case 3
B=agents.defaults.sandbox.browser
set_ $B.noVncEnabled false; say "agent idle for 5 min 20 s"; sleep 320; turn
set_ $B.noVncEnabled true; turn; look 5-viewer-turned-on-later
say "agent idle for 5 min 20 s"; sleep 320; turn; look 6-after-idle
