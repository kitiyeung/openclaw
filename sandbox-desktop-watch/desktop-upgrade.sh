#!/usr/bin/env bash
# R holds env.sh, config.json, the stub model and look.mjs; STABLE is `npm install openclaw@2026.12.21`; HEAD is a checkout with `pnpm build`
. $R/env.sh; STABLE=$R/../stable/node_modules/openclaw HEAD=$R/../openclaw
say(){ echo "$(date -u +%H:%M:%S) $*"; }
box(){ docker -H unix:///var/run/docker.sock ps --format '{{.ID}} {{.Names}}, {{.Status}}' --filter name=sbx-browser; }
up(){ OC=$1/openclaw.mjs; (cd $1; exec setsid env DOCKER_HOST=unix:///var/run/docker.sock node $OC gateway run > $R/gw.log 2>&1) & for i in $(seq 90); do curl -sf http://127.0.0.1:19801/health >/dev/null && break; sleep 1; done; GWPID=$(pgrep -f "$OC gateway run|openclaw-gateway" | head -1); say "Gateway is up: $(node $OC --version)"; }
down(){ local p; for p in $(pgrep -f "openclaw.mjs gateway run|openclaw-gateway"); do kill -TERM $p 2>/dev/null; done; for i in $(seq 40); do pgrep -f "openclaw.mjs gateway run|openclaw-gateway" >/dev/null || break; sleep 1; done; say "Gateway stopped"; }
turn(){ node $OC agent --agent $1 --session-key agent:$1:main --message "OPEN-PAGE http://172.18.0.1:19803/order.html?$RANDOM" --json > $R/turn.out 2>&1; say "$1 is asked to open a page (exit $?): $(grep -A5 '"toolSummary"' $R/turn.out | tr -d ' \n' | grep -o '"calls":[0-9]*,"tools":[^]]*\],"failures":[0-9]*'); browser: $(box)"; }
pane(){ say "open the Desktop pane in the chat of $1"; node $R/look.mjs $1 $2 $R/shots $3; }

D2=unix://$R/../d2/docker.sock; ids(){ docker -H $1 ps --no-trunc --format '{{.ID}} {{.Names}}, {{.Status}}' | sed 's/^/    /'; }
docker context use default >/dev/null 2>&1; docker ps -aq --filter name=openclaw-sbx | xargs -r docker rm -f >/dev/null; rm -rf $R/state; cp $R/config.json $R/config.live.json
echo "== 1. Upgrade from the stable release while a shared browser keeps running"
up $STABLE; turn agent-a; say "agent-b, with a workspace of its own, chats too"; turn agent-b; n=openclaw-sbx-browser-shared
echo "  label openclaw.agentWorkspaceDir: \"$(docker inspect -f '{{index .Config.Labels "openclaw.agentWorkspaceDir"}}' $n)\" (the stable release writes none)"
echo "  mounts: $(docker inspect -f '{{range .Mounts}}{{.Source}} -> {{.Destination}} {{end}}' $n | sed "s#$R#\$R#g")"
down; say "the browser keeps running: $(box)"
up $HEAD; pane agent-b 67b-upgraded-browser-before-a-turn; turn agent-b; pane agent-b 68-upgraded-browser-from-the-other-agent; pane agent-a 69-upgraded-browser-from-its-own-agent
say "the same container: $(box)"
echo; echo "== 2. The settings are still checked on that older browser"
node $OC config set agents.defaults.sandbox.browser.autoStartTimeoutMs 15000 >/dev/null 2>&1; say "config set agents.defaults.sandbox.browser.autoStartTimeoutMs 15000 (exit $?)"; sleep 4
pane agent-b 70-upgraded-browser-old-settings
node $OC config unset agents.defaults.sandbox.browser.autoStartTimeoutMs >/dev/null 2>&1; say "the setting is removed again (exit $?)"; sleep 4
pane agent-b 71-upgraded-browser-again
echo; echo "== 3. A browser without its viewer, while the operator's shell uses another Docker daemon"
img=$(docker inspect -f '{{.Config.Image}}' $n); docker inspect -f '{{range $k,$v := .Config.Labels}}{{$k}}={{$v}}{{"\n"}}{{end}}' $n | grep openclaw > $R/labels
mapfile -t b < <(docker inspect -f '{{range .HostConfig.Binds}}{{println .}}{{end}}' $n | grep .); v=(); for x in "${b[@]}"; do v+=(-v "$x"); done
docker rm -f $n >/dev/null; docker run -d --network openclaw-sandbox-browser --name $n --label-file $R/labels "${v[@]}" --entrypoint sleep $img 3600 >/dev/null
docker -H $D2 ps -aq | xargs -r docker -H $D2 rm -f >/dev/null; docker -H $D2 run -d --network none --name $n --entrypoint sleep openclaw-sandbox:trixie-slim 3600 >/dev/null
docker context create second --docker host=$D2 >/dev/null 2>&1; docker context use second >/dev/null 2>&1; unset DOCKER_HOST
say "the operator's shell: docker context show -> $(docker context show). A container with the same name runs on both daemons."
echo "  the Gateway's daemon:"; ids unix:///var/run/docker.sock; echo "  the second daemon:"; ids $D2
pane agent-b 72-browser-without-viewer | tee $R/look.out; node $R/look.mjs agent-b 73-browser-without-viewer-400px $R/shots 400 >/dev/null
echo "  the command of the earlier head, \`docker rm --force $n\`, would reach in this shell: $(docker ps --no-trunc -q --filter name=$n)"
cmd=$(grep -o '`docker [^`]*`' $R/look.out | head -1 | tr -d '`'); down; say "run the command from the pane: $cmd"; bash -c "$cmd" | sed 's/^/    /'
echo "  the Gateway's daemon:"; ids unix:///var/run/docker.sock; echo "  the second daemon:"; ids $D2
up $HEAD; turn agent-b; pane agent-b 74-new-browser; pane agent-a 75-new-browser-from-the-other-agent; down
touch $R/proof.done
