#!/usr/bin/env bash
# R holds env.sh, config.json, the stub model and look.mjs; STABLE is `npm install openclaw@2026.12.21`; HEAD is a checkout with `pnpm build`
. $R/env.sh; STABLE=$R/../stable/node_modules/openclaw HEAD=$R/../openclaw
say(){ echo "$(date -u +%H:%M:%S) $*"; }
box(){ docker -H unix:///var/run/docker.sock ps --format '{{.ID}} {{.Names}}, {{.Status}}' --filter name=sbx-browser; }
up(){ OC=$1/openclaw.mjs; (cd $1; exec setsid env DOCKER_HOST=unix:///var/run/docker.sock node $OC gateway run > $R/gw.log 2>&1) & for i in $(seq 90); do curl -sf http://127.0.0.1:19801/health >/dev/null && break; sleep 1; done; GWPID=$(pgrep -f "$OC gateway run|openclaw-gateway" | head -1); say "Gateway is up: $(node $OC --version)"; }
down(){ local p; for p in $(pgrep -f "openclaw.mjs gateway run|openclaw-gateway"); do kill -TERM $p 2>/dev/null; done; for i in $(seq 40); do pgrep -f "openclaw.mjs gateway run|openclaw-gateway" >/dev/null || break; sleep 1; done; say "Gateway stopped"; }
turn(){ node $OC agent --agent $1 --session-key agent:$1:main --message "OPEN-PAGE http://172.18.0.1:19803/order.html?$RANDOM" --json > $R/turn.out 2>&1; say "$1 is asked to open a page (exit $?): $(grep -A5 '"toolSummary"' $R/turn.out | tr -d ' \n' | grep -o '"calls":[0-9]*,"tools":[^]]*\],"failures":[0-9]*'); browser: $(box)"; }
pane(){ say "open the Desktop pane in the chat of $1"; node $R/look.mjs $1 $2 $R/shots $3; }
docker context use default >/dev/null 2>&1; docker ps -aq --filter name=openclaw-sbx | xargs -r docker rm -f >/dev/null; rm -rf $R/state; cp $R/config.json $R/config.live.json
ticket(){ rm -f $R/in $R/ticket.out; mkfifo $R/in; node $R/desktop-ticket-hold.mjs $1 $R/shots/$2.png < $R/in > $R/ticket.out & TP=$!; exec 9> $R/in; for i in $(seq 60); do [ -s $R/ticket.out ] && break; sleep 0.5; done; say "Desktop in the chat of $1: $(head -1 $R/ticket.out); its viewer connection is held back"; }
redeem(){ echo go >&9; exec 9>&-; wait $TP; tail -n +2 $R/ticket.out; }
echo "== 4. An unused ticket after a settings change"
up $HEAD; turn agent-b
ticket agent-b; sleep 12; say "12 seconds later, with no change, let the viewer connect"; redeem
ticket agent-b 76-sandbox-browser-turned-off; node $OC config set agents.defaults.sandbox.browser.enabled false >/dev/null 2>&1; say "config set agents.defaults.sandbox.browser.enabled false (exit $?)"; sleep 4; say "the browser still runs: $(box)"; say "let the viewer connect"; redeem
node $OC config set agents.defaults.sandbox.browser.enabled true >/dev/null 2>&1; say "the setting is changed back (exit $?)"; sleep 4
ticket agent-b 77-browser-tool-denied; node $OC config set tools.sandbox.tools '{"deny":["browser"]}' --strict-json >/dev/null 2>&1; say "config set tools.sandbox.tools {\"deny\":[\"browser\"]} (exit $?)"; sleep 4; say "let the viewer connect"; redeem
node $OC config set tools.sandbox.tools '{"alsoAllow":["browser"]}' --strict-json >/dev/null 2>&1; say "the policy is changed back (exit $?)"; sleep 4
pane agent-b 78-browser-again
echo; echo "== 5. Views opened while the agent works"
rm -f $R/turns.done; (for k in 1 2 3 4 5 6; do node $OC agent --agent agent-b --session-key agent:agent-b:main --message "OPEN-PAGE http://172.18.0.1:19803/order.html?$k" --json > /dev/null 2>&1; done; touch $R/turns.done) 9>&- &
node $R/desktop-ticket-opens.mjs agent-b 12; say "agent turns finished: $([ -e $R/turns.done ] && echo yes || echo 'no, still working')"; for i in $(seq 60); do [ -e $R/turns.done ] && break; sleep 1; done; down
