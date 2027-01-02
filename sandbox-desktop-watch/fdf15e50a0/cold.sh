# The Gateway runs in a container with the Docker socket; Docker needs 7 seconds to identify that container. bash cold.sh <tree>
. $(dirname $0)/lib.sh; OC=$1/openclaw.mjs; fresh; rm -f $R/slow; BASE=$(dirname $R)
gw(){ docker stop -t 40 openclaw-gateway >/dev/null 2>&1; docker rm -f openclaw-gateway >/dev/null 2>&1; docker run -d --name openclaw-gateway --network host -v $BASE:$BASE -v /opt/node24:/opt/node24:ro -v /var/run/docker.sock:/var/run/docker.sock -v /usr/bin/docker:/opt/docker-cli:ro -v $R/slowbin/docker:/usr/bin/docker:ro -e PATH=/opt/node24/bin:/usr/bin:/bin -e SLOW_FLAG=$R/slow -e OPENCLAW_STATE_DIR -e OPENCLAW_CONFIG_PATH -e OPENCLAW_GATEWAY_TOKEN -e OPENCLAW_GATEWAY_PORT -e OPENCLAW_DISABLE_BONJOUR -e OPENCLAW_TIMEOUTS="$1" -w ${OC%/*} debian:trixie-slim node $OC gateway run >/dev/null
  for i in $(seq 90); do curl -sf http://127.0.0.1:19801/health >/dev/null && break; sleep 1; done; say "Gateway is up in a container, timeouts ${1:-default}: $(node $OC --version)"; }
look(){ timeout 80 node cold.mjs "$1" 2>&1 | grep -vE '"host"|viewer'; }
gw ""; turn agent-a; touch $R/slow
gw ""; look default; gw '{"sandbox.mount-inspect":30000}'; look longer
docker logs openclaw-gateway > $R/cold-gw.log 2>&1; docker rm -f openclaw-gateway >/dev/null; rm -f $R/slow
