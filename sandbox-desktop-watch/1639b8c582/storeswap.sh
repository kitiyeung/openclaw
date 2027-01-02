# A ticket is held in the page, `session.store` changes to another store with the same conversation key and the same shared browser, then the ticket is redeemed. bash storeswap.sh <OpenClaw tree>
. $(dirname $0)/lib.sh; OC=$1/openclaw.mjs; fresh
FIRST="$R/state/first/{agentId}/sessions.json" OTHER="$R/state/other/{agentId}/sessions.json"
set_ session.store "$FIRST"; up $1
sid(){ node $OC gateway call sessions.list --params '{"agentId":"agent-a"}' --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s.slice(s.indexOf("{")));const e=r.sessions.find(x=>x.key==="agent:agent-a:main");console.log("agent:agent-a:main is conversation",e?e.sessionId.slice(0,8):"none")})'; }
turn agent-a; say "first store: $(sid)"; set_ session.store "$OTHER"; sleep 2; turn agent-a; say "other store: $(sid)"
set_ session.store "$FIRST"; sleep 2; say "first store again: $(sid)"; facts | cut -c1-12
one(){ say "-- while the ticket is held: ${*:-no change}"; timeout 60 node hold.mjs 8 "$1" 0 $2 2>&1 | grep -vE 'environments|"host"|desktop.observe|viewer [0-9]'; }
one "set_ messages.responsePrefix example"
one "set_ session.store '$OTHER'" ${2:-}; say "$(sid)"; facts | cut -c1-12; down
