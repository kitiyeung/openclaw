#!/usr/bin/env bash
# run.sh <label> <openclaw entry js> <port> : a Gateway inside a small respawning service, a fake gog, and a plugin with
# a Gateway method that never answers, so a normal restart request waits for it and runs into the shutdown deadline.
# MODE=kill sends SIGKILL to the Gateway instead of asking for a restart.
set -u; label=$1 entry=$2 port=$3 gp=$(($3+1)); D=$(mktemp -d); mkdir -p "$D/state" "$D/ws" "$D/bin" "$D/plug" "$D/hooks/transforms"
cat > "$D/bin/gog" <<N
#!/bin/bash
case "\$*" in
 *"schema gmail watch serve"*) echo '{"schema_version":1,"command":{"type":"command","name":"serve","flags":[{"name":"token","type":"string"},{"name":"hook-token","type":"string"},{"name":"token-env","type":"string"},{"name":"hook-token-env","type":"string"}]}}';;
 *"watch start"*) echo registered;;
 *"watch serve"*) exec -a gog-fake node "$D/gog.mjs" "\$@";;
esac
N
chmod +x "$D/bin/"*
cat > "$D/gog.mjs" <<'N'
import http from "node:http"; import {spawn} from "node:child_process";
const a=process.argv, v=f=>a[a.indexOf(f)+1];
spawn("/bin/bash",["-c","trap '' TERM; while :; do sleep 1; done"],{stdio:"inherit"});
const s=http.createServer(async(q,r)=>{ let hook="-"; if(q.url==="/deliver"){ try{ const x=await fetch(v("--hook-url"),{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+process.env.OPENCLAW_GOG_WATCH_HOOK_TOKEN},body:JSON.stringify({watcher:process.pid})}); hook=x.status }catch(e){ hook=String(e.cause?.code??e) } } r.end(JSON.stringify({watcher:process.pid,hook})) });
s.on("error",e=>{console.error("listen: address already in use "+e.code);process.exit(1)});
s.listen(+v("--port"),"127.0.0.1",()=>console.log("watch: listening on "+v("--port")));
N
cat > "$D/plug/openclaw.plugin.json" <<N
{"id":"slow-method","name":"slow-method","activation":{"onStartup":true},"configSchema":{"type":"object","additionalProperties":false,"properties":{}}}
N
echo '{"name":"slow-method","version":"1.0.0","type":"module","openclaw":{"extensions":["./index.js"]}}' > "$D/plug/package.json"
cat > "$D/plug/index.js" <<'N'
export default { id:"slow-method", name:"slow-method", register(api){ api.registerGatewayMethod("slow.wait",()=>new Promise(()=>{}),{scope:"operator.write"}); } };
N
cat > "$D/hooks/transforms/receipt.mjs" <<'N'
import fs from "node:fs";
export default (c)=>{ fs.appendFileSync(process.env.D+"/receipts.log",`Gateway ${process.pid} received a hook from watcher ${c.payload.watcher}\n`); return null; };
N
cat > "$D/cfg.json" <<N
{"gateway":{"mode":"local","port":$port,"auth":{"mode":"token","token":"throwaway"}},"agents":{"defaults":{"workspace":"$D/ws"}},
"plugins":{"load":{"paths":["$D/plug"]},"entries":{"slow-method":{"enabled":true}}},
"hooks":{"enabled":true,"token":"hook-throwaway","path":"/hooks","mappings":[{"match":{"path":"gmail"},"action":"wake","textTemplate":"synthetic","transform":{"module":"receipt.mjs"}}],
"gmail":{"account":"proof@example.com","topic":"projects/p/topics/t","subscription":"s","pushToken":"push-throwaway","hookUrl":"http://127.0.0.1:$port/hooks/gmail","serve":{"bind":"127.0.0.1","port":$gp,"path":"/"},"tailscale":{"mode":"off"}}}}
N
export PATH=$D/bin:/opt/node24/bin:$PATH OPENCLAW_STATE_DIR=$D/state OPENCLAW_CONFIG_PATH=$D/cfg.json OPENCLAW_GATEWAY_TOKEN=throwaway OPENCLAW_SKIP_CHANNELS=1
unset $(env | grep -o '^CLAUDE_CODE_REMOTE[A-Z_]*') HTTPS_PROXY HTTP_PROXY https_proxy http_proxy
L=$D/gw.log; : > "$L"
OPENCLAW_SYSTEMD_UNIT=proof-gateway.service D=$D bash -c 'n=0; while [ ! -e "$D/end" ] && [ $n -lt 3 ]; do n=$((n+1)); echo "== service: Gateway start $n" >> "$D/gw.log"; node "$0" gateway run --port "$1" >> "$D/gw.log" 2>&1 & echo $! > "$D/pid"; wait $!; echo "== service: Gateway $n ended, exit status $?" >> "$D/gw.log"; sleep 1; done' "$entry" "$port" & svc=$!
say(){ echo "[$label] $*"; }
waitlog(){ for i in $(seq 1 $((${3:-60}*4))); do [ "$(grep -acE "$1" "$L")" -ge "$2" ] && return 0; sleep 0.25; done; say "timeout waiting for: $1"; return 1; }
own(){ curl -s -m 5 http://127.0.0.1:$gp/deliver; }
say "$(node "$entry" --version)"
waitlog "watch: listening on" 1 90; curl -s --retry 20 --retry-delay 1 --retry-connrefused http://127.0.0.1:$port/health >/dev/null
g1=$(cat "$D/pid"); say "Gateway 1 pid $g1; watcher answers: $(own)"
if [ "${MODE:-deadline}" = kill ]; then slow=; kill -9 $g1; say "SIGKILL sent to Gateway 1"; else
node "$entry" gateway call slow.wait --timeout 300000 --token throwaway --url ws://127.0.0.1:$port >/dev/null 2>&1 & slow=$!
sleep 5; say "restart requested $(date -u +%T)"; node "$entry" gateway call gateway.restart.request --params '{"reason":"proof","skipDeferral":true}' --token throwaway --url ws://127.0.0.1:$port --json 2>&1 | grep -m1 status
fi
waitlog "Gateway 1 ended" 1 110; sleep 3; w=$(own); say "3 s after Gateway 1 ended, port $gp answers: ${w:-nothing}"
waitlog "== service: Gateway start 2" 1 10; waitlog "watch: listening on" 2 ${AFTER:-60} || true
sleep 2; say "Gateway 2 pid $(cat "$D/pid"); watcher answers: $(own)"
echo "--- receipts"; cat "$D/receipts.log"; echo "--- log"; sed 's/\x1b\[[0-9;]*m//g' "$L" | grep -aE "== service|shutdown budget at shutdown|deadline|gmail-watcher\]" | cut -c1-260
touch "$D/end"; kill -9 $(cat "$D/pid"); wait $svc 2>/dev/null; kill -9 $slow 2>/dev/null; pkill -9 -f "$D/gog.mjs"; sleep 1; echo "--- dir $D"
