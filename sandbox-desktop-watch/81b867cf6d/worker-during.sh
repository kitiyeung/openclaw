# No Host Desktop, a running sandbox browser, and a worker that attaches while Docker is silent. bash worker-during.sh <tree> <picture>
. $(dirname $0)/lib.sh; export OC=$1/openclaw.mjs; fresh
node -e 'const fs=require("fs"),f=process.argv[1],c=JSON.parse(fs.readFileSync(f));delete c.desktop;c.plugins={load:{paths:[process.env.R+"/plugins/slow-worker"]},entries:{"slow-worker":{enabled:true}}};c.cloudWorkers={profiles:{proof:{provider:"slow-worker",readyWorkers:0,settings:{}}}};fs.writeFileSync(f,JSON.stringify(c))' $R/config.live.json
export OPENCLAW_TIMEOUTS='{"sandbox.browser-lookup":20000}'; up $1; turn agent-a; timeout 100 node worker-during.mjs $2; down
