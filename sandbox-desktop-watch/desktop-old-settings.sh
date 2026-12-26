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
## case 4: agents.defaults.sandbox.scope is shared and agents.entries.other.sandbox.scope is agent; turn-other.sh is turn.sh for the agent other
boxes(){ docker ps --format '    {{.Names}}  {{.Status}}' --filter name=sbx-browser; }
B=agents.defaults.sandbox.browser
up; turn
bash $R/turn-other.sh "OPEN-PAGE http://172.17.0.1:19803/order.html?$RANDOM" > $R/turn.out 2>&1; say "a second agent, with its own sandbox, opened a page (exit $?)"
say "browsers that run:"; boxes
set_ $B.autoStartTimeoutMs 15000; look 7-shared-old-settings | tee $R/look.out
cmd=$(grep -o '`openclaw sandbox recreate[^`]*`' $R/look.out | tr -d '`')
down; say "run the command from the message: $cmd"; node openclaw.mjs ${cmd#openclaw } --force 2>&1 | grep -v '^$' | sed 's/^/  /'
say "browsers that still run:"; boxes
up; turn; look 8-shared-new-browser

# part 5
D=$(pgrep -x dockerd)
up; turn
kill -STOP $D; say "the Docker daemon stops answering; Host Desktop is off"; pane 9-docker-silent
kill -CONT $D; say "the Docker daemon answers again"; pane 10-docker-back
say "Gateway log: $(grep -h 'sandbox browser lookup failed' $R/gw.log | tail -1)"
down

# part 6
B=agents.defaults.sandbox.browser
docker ps -aq --filter name=openclaw-sbx | xargs -r docker rm -f >/dev/null
up; turn
set_ $B.autoStartTimeoutMs 14000; turn; pane 11-old-settings-pane
say "do what the message says: agent idle for 5 min 20 s"; sleep 320; turn; pane 12-new-browser
down

# part 7
B=agents.defaults.sandbox.browser
other(){ bash $R/turn-other.sh "OPEN-PAGE http://172.17.0.1:19803/order.html?$RANDOM" > $R/turn.out 2>&1; say "the second agent, which shares the sandbox, opened a page (exit $?); browser container: $(box)"; }
docker ps -aq --filter name=openclaw-sbx | xargs -r docker rm -f >/dev/null
up; turn; other
set_ $B.autoStartTimeoutMs 15000; turn; pane 13-shared-old-settings
say "only the first agent is idle, for 5 min 20 s"; sleep 160; other; sleep 160; turn; pane 14-shared-still-old
say "now both agents are idle for 5 min 20 s"; sleep 320; turn; pane 15-shared-new-browser
mkdir -p /tmp/oc-up /etc/docker; (setsid nohup python3 $R/authz.py >/dev/null 2>&1 &); sleep 2
echo '{"authorization-plugins":["example-policy"]}' > /etc/docker/daemon.json; pkill -HUP -x dockerd; sleep 3; touch /tmp/oc-up/deny
say "Docker's authorization plugin denies container inspection"; docker inspect $(docker ps -q | head -1) 2>&1 >/dev/null | tail -1
pane 16-docker-policy
say "Gateway log: $(grep -h 'sandbox browser lookup failed' $R/gw.log | tail -1)"
rm -f /tmp/oc-up/deny; pane 17-policy-allows-again
down; echo '{}' > /etc/docker/daemon.json; pkill -HUP -x dockerd; pkill -f rig/authz.py

# part 8
boxes(){ docker ps --format '    {{.Names}}  {{.Status}}' --filter name=sbx-browser; }
docker ps -aq --filter name=openclaw-sbx | xargs -r docker rm -f >/dev/null
up
bash $R/turn-other.sh "OPEN-PAGE http://172.17.0.1:19803/order.html?$RANDOM" > $R/turn.out 2>&1; say "the second agent, with a workspace of its own, starts the shared browser (exit $?); browser container: $(box)"
say "look from the first agent's chat, before its first turn"; pane 18-started-by-the-other-agent
turn; pane 19-both-agents
n=$(docker ps --format '{{.Names}}' --filter name=sbx-browser); img=$(docker inspect -f '{{.Config.Image}}' $n)
docker inspect -f '{{range $k,$v := .Config.Labels}}{{$k}}={{$v}}{{"\n"}}{{end}}' $n | grep openclaw > $R/labels
mapfile -t b < <(docker inspect -f '{{range .HostConfig.Binds}}{{println .}}{{end}}' $n | grep .)
v=(); for x in "${b[@]}"; do v+=(-v "$x"); done
docker rm -f $n >/dev/null; docker run -d --name $n --label-file $R/labels "${v[@]}" --entrypoint sleep $img 3600 >/dev/null
say "a container with the same name, labels and mounts, but no viewer port, takes its place:"; boxes
pane 20-no-viewer | tee $R/look.out
cmd=$(grep -o '`docker rm[^`]*`' $R/look.out | tr -d '`'); down; say "run the command from the message: $cmd"; $cmd | sed 's/^/  /'
up; turn; pane 21-new-browser; down
