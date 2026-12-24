import { createRequire } from "node:module";
import { exec } from "node:child_process";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const t0=Date.now(), log=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1).padStart(6)+"s",...a);
const sh=c=>new Promise(r=>exec(`. /tmp/oc-up/env.sh; ${c}`,{encoding:"utf8",shell:"/bin/bash"},(e,o,x)=>r((o+x).trim())));
const turn=f=>sh(`bash /tmp/oc-up/turn.sh "OPEN-PAGE http://172.17.0.1:19803/${f}.html"`);
const S="/tmp/oc-up/shots/", CASE=process.argv[2];
const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:2});
const watch=(p,n)=>p.on("websocket",ws=>{ if(ws.url().includes("desktop/observe")){log(n,"observer open");ws.on("close",()=>log(n,"observer closed"));}
  else { ws.on("framesent",f=>{const s=String(f.payload);const m=s.match(/"method":"(desktop\.observe|environments\.session\.status)"/);if(m){const j=JSON.parse(s);log(n,">>",m[1],JSON.stringify(j.params));ids[j.id]=m[1];}});
    ws.on("framereceived",f=>{const s=String(f.payload);try{const j=JSON.parse(s);if(ids[j.id]){log(n,"<<",ids[j.id],j.ok?JSON.stringify({attachment:j.payload.attachment&&"yes",worker:j.payload.environment?.status,sandbox:j.payload.sandboxBrowser?.environment?.status,reply:j.payload.attachment===undefined?Object.keys(j.payload).join(","):undefined}):"ERROR "+j.error.message);}}catch{}}); }}); 
const ids={}; const p=await ctx.newPage(); watch(p,"pane");
const obs=q=>q.locator(".desktop-stage canvas").first();
const at=async(q,x,y)=>{const c=await obs(q).boundingBox();return [c.x+c.width*x/1280,c.y+c.height*y/800];};
const open=async()=>{await p.goto("http://127.0.0.1:19801/chat?session=agent%3Aproof%3Amain#token=throwaway-gw-token");await p.waitForTimeout(6000);if(!(await p.locator(".desktop-stage, [class*=desktop-panel]").count()))await p.keyboard.press("Control+Alt+Shift+D");await p.waitForTimeout(6000);};
const popup=async()=>{const [q]=await Promise.all([ctx.waitForEvent("page",{timeout:8000}),p.locator("a.desktop-open-window").first().click()]);watch(q,"pop-out");await q.setViewportSize({width:1280,height:860});return q;};
const text=q=>q.evaluate(()=>document.body.innerText.replace(/\s+/g," ").slice(-330));
try {
if (CASE==="control") {
  await open(); log("turn long page", await turn("long")); await p.waitForTimeout(1500); await p.screenshot({path:S+"c-view.png"});
  await p.getByRole("button",{name:"Take control"}).first().click(); await p.waitForTimeout(4000);
  let [x,y]=await at(p,150,200); await p.mouse.click(x,y); await p.keyboard.type("typed in the pane",{delay:60}); await p.keyboard.press("Enter"); await p.waitForTimeout(1200); await p.screenshot({path:S+"c-typed.png"});
  [x,y]=await at(p,400,500); await p.mouse.move(x,y); for(let i=0;i<5;i++){await p.mouse.wheel(0,120);await p.waitForTimeout(150);} await p.waitForTimeout(1200); await p.screenshot({path:S+"c-wheel.png"});
  log("restart browser container"); await sh("docker restart -t 1 $(docker ps -qf name=sbx-browser)"); await p.waitForTimeout(3000); log("pane:",await text(p)); await p.screenshot({path:S+"c-restart.png"});
}
if (CASE==="popout") {
  await open(); const q=await popup(); await q.waitForTimeout(5000); log("pop-out:",await text(q)); log(q.url().replace(/#.*/,""));
  log("docker stop"); await sh("docker stop -t 1 $(docker ps -qf name=sbx-browser)"); await q.reload(); await q.waitForTimeout(6000); log("pop-out:",await text(q)); await q.screenshot({path:S+"p-stopped.png"});
  log("docker start"); await sh("docker start $(docker ps -aqf name=sbx-browser)"); await q.waitForTimeout(3000); await q.getByRole("button",{name:/reconnect|retry/i}).first().click(); await q.waitForTimeout(5000); log("pop-out:",await text(q)); await q.screenshot({path:S+"p-reconnected.png"});
}
if (CASE==="bridge") {
  await open(); log("pane:",await text(p)); await p.screenshot({path:S+"b-pane.png"});
  const q=await popup(); await q.waitForTimeout(6000); log("pop-out:",await text(q)); await q.screenshot({path:S+"b-popout.png"});
}
if (CASE==="worker") {
  const paused=process.argv[3]==="paused"; 
  sh(`node openclaw.mjs gateway call environments.session.create --admin --timeout 100000 --json --params '{"sessionKey":"agent:proof:main","agentId":"proof","profileId":"proof","idempotencyKey":"proof-${Date.now()}"}'`).then(o=>log("create ended:",o.match(/(Worker host[^"]*)/)?.[1]??o.slice(-200)));
  await p.waitForTimeout(6000); await open(); log("pane:",await text(p)); await p.screenshot({path:S+"w-starting.png"});
  await p.waitForTimeout(75000); log("pane:",await text(p)); await p.screenshot({path:S+"w-failed.png"});
}
} catch(e) { log("FAIL",e.message.split("\n").slice(0,3).join(" ")); await p.screenshot({path:S+"fail.png"}); }
await b.close();
