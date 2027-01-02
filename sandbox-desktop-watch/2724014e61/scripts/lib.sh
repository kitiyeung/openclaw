. $(dirname ${BASH_SOURCE[0]})/env.sh
say(){ echo "$(date -u +%H:%M:%S) $*"; }
box(){ docker ps --format '{{.ID}} {{.Names}}, {{.Status}}' --filter name=sbx-browser; }
up(){ OC=$1/openclaw.mjs; (cd $1; exec setsid node $OC gateway run > $R/gw.log 2>&1) & for i in $(seq 90); do curl -sf http://127.0.0.1:19801/health >/dev/null && break; sleep 1; done; say "Gateway is up: $(node $OC --version)"; }
down(){ local p; for p in $(pgrep -f "openclaw.mjs gateway run|openclaw-gateway"); do kill -TERM $p 2>/dev/null; done; for i in $(seq 40); do pgrep -f "openclaw.mjs gateway run|openclaw-gateway" >/dev/null || break; sleep 1; done; say "Gateway stopped"; }
turn(){ node $OC agent --agent $1 --session-key agent:$1:main --message "OPEN-PAGE http://<docker-bridge-address>:19803/order.html?$RANDOM" --json > $R/turn.out 2>&1; say "$1 is asked to open a page (exit $?): $(grep -A5 '"toolSummary"' $R/turn.out | tr -d ' \n' | grep -o '"calls":[0-9]*,"tools":[^]]*\],"failures":[0-9]*'); browser: $(box)"; }
set_(){ node $OC config set "$@" >/dev/null 2>&1; say "config set $* (exit $?)"; }
fresh(){ docker ps -aq --filter name=openclaw-sbx | xargs -r docker rm -f >/dev/null; rm -rf $R/state; cp $R/config.json $R/config.live.json; }
facts(){ docker inspect -f '{{.Id}} started {{.State.StartedAt}} config {{index .Config.Labels "openclaw.configHash"}} workspace-label "{{index .Config.Labels "openclaw.agentWorkspaceDir"}}"' openclaw-sbx-browser-shared; }
