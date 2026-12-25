import { createRequire } from "node:module";
import { exec } from "node:child_process";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [,, CASE, port="19801"]=process.argv; const S=`/tmp/oc-up/shots/${CASE}-`;
const t0=Date.now(), log=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1).padStart(6)+"s",...a);
const sh=c=>new Promise(r=>exec(c,{encoding:"utf8",shell:"/bin/bash"},(e,o,x)=>r((o+x).trim())));
const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:2}); const ids={};
const watch=(p,n)=>p.on("websocket",ws=>{ if(ws.url().includes("desktop/observe")){log(n,"observer open");ws.on("close",()=>log(n,"observer closed"));}
  else { ws.on("framesent",f=>{const s=String(f.payload);const m=s.match(/"method":"(desktop\.observe|environments\.(?:session\.)?status)"/);if(m){const j=JSON.parse(s);log(n,">>",m[1],JSON.stringify(j.params));ids[j.id]=m[1];}});
    ws.on("framereceived",f=>{try{const j=JSON.parse(String(f.payload));if(ids[j.id]){const q=j.payload;log(n,"<<",ids[j.id],j.ok?JSON.stringify(ids[j.id]==="desktop.observe"?{ticket:"issued",control:q.control}:q.id?{id:q.id,desktop:q.desktop??false}:{attachment:q.attachment&&"yes",sandboxBrowser:q.sandboxBrowser?.environment?.id??"none"}):"ERROR "+j.error.message);}}catch{}}); }});
const text=q=>q.evaluate(()=>document.body.innerText.replace(/\s+/g," ").slice(-260));
const canvas=q=>q.locator(".desktop-stage canvas").first();
const settle=async(q,n)=>{await canvas(q).waitFor({timeout:12000}).catch(()=>{});await q.waitForTimeout(2500);await q.screenshot({path:S+n+".png"});log("shot",n);};
const pick=(q,name)=>q.locator('[role=group][aria-label="Desktop sources"]').getByRole("button",{name}).click();
const p=await ctx.newPage(); watch(p,"pane");
const open=async()=>{await p.goto(`http://127.0.0.1:${port}/chat?session=agent%3Aproof%3Amain#token=<token>`);await p.waitForTimeout(4000);if(!(await p.locator(".desktop-stage, openclaw-desktop-panel").count()))await p.keyboard.press("Control+Alt+Shift+D");};
try {
 if(CASE==="both"){ await open(); await settle(p,"host-first"); await pick(p,"Sandbox browser"); await settle(p,"sandbox-chosen");
  await p.getByRole("button",{name:"Take control"}).first().click(); await p.getByRole("button",{name:"Back to viewing"}).first().waitFor(); await p.waitForTimeout(5000); const c=await canvas(p).boundingBox(); await p.mouse.click(c.x+c.width*.16,c.y+c.height*.36); await p.keyboard.type("typed from the pane",{delay:40}); await p.keyboard.press("Enter"); await p.waitForTimeout(1200); await p.screenshot({path:S+"control.png"});
  await pick(p,"This computer"); await settle(p,"back-to-host"); }
 if(CASE==="popout"){
  const q=await ctx.newPage(); watch(q,"pop-out"); await q.setViewportSize({width:1280,height:860}); await q.goto(`http://127.0.0.1:${port}/focus/desktop/session/agent%3Aproof%3Amain#token=<token>`); await settle(q,"popout"); await pick(q,"Sandbox browser"); await settle(q,"popout-sandbox"); }
 if(CASE==="open"||CASE==="stable"){ await open(); await settle(p,"pane"); log("pane:",await text(p)); }
 if(CASE==="lookup"){ await sh("kill -STOP $(pgrep -x dockerd)"); log("Docker daemon paused"); await open(); await p.waitForTimeout(6000); await settle(p,"pane"); await sh("kill -CONT $(pgrep -x dockerd)"); }
 if(CASE==="later"){ const n=await sh("docker ps --format '{{.Names}}' | grep -i browser"); await sh("docker stop -t 1 "+n); log("browser container stopped"); await open(); await settle(p,"stopped"); log("sources:",await p.locator('[role=group][aria-label="Desktop sources"]').count());
  await sh("docker start "+n); log("browser container started"); await p.waitForTimeout(4000); await p.keyboard.press("Control+Alt+Shift+D"); await p.waitForTimeout(800); await p.keyboard.press("Control+Alt+Shift+D"); await settle(p,"reopened"); log("sources:",await p.locator('[role=group][aria-label="Desktop sources"]').count()); }
 if(CASE==="viewer"){ const n=await sh("docker ps --format '{{.Names}}' | grep -i sbx-browser"); const port=(await sh("docker port "+n+" 6080/tcp")).split(":").pop(); await sh(`pkill -f "docker-proxy.*-host-port ${port} "`); log("published noVNC port closed on the Docker host; browser container:",await sh("docker inspect -f '{{.State.Status}}' "+n)); await open(); await canvas(p).waitFor(); await p.waitForTimeout(1500); await pick(p,"Sandbox browser"); await p.waitForTimeout(3000); log("pane:",await text(p)); await p.screenshot({path:S+"pane.png"}); await pick(p,"This computer"); await settle(p,"host"); }
 if(CASE==="restart"){ const n=await sh("docker ps --format '{{.Names}}' | grep -i sbx-browser"); await open(); await canvas(p).waitFor(); await pick(p,"Sandbox browser"); await p.waitForTimeout(2500); await p.getByRole("button",{name:"Take control"}).first().click(); await p.getByRole("button",{name:"Back to viewing"}).first().waitFor(); await p.waitForTimeout(3000);
  await sh("docker restart -t 1 "+n); log("browser container restarted while the operator had control"); await p.waitForTimeout(3000); await p.getByRole("button",{name:"Reconnect"}).first().click(); await settle(p,"reconnected"); log("Take control offered:",await p.getByRole("button",{name:"Take control"}).count()); }
 if(CASE==="reset"){ await open(); await settle(p,"pane"); log("sessions.reset"); await sh(`. /tmp/oc-up/env.sh; node /opt/openclaw-warm/openclaw.mjs gateway call sessions.reset --admin --json --params '{"key":"agent:proof:main"}'`); await p.waitForTimeout(3000); log("pane:",await text(p)); await p.screenshot({path:S+"closed.png"}); }
} catch(e){log("FAIL",e.message.split("\n").slice(0,3).join(" "));await p.screenshot({path:S+"fail.png"});await sh("kill -CONT $(pgrep -x dockerd)");}
await b.close();
