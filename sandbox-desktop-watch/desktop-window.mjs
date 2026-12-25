import { createRequire } from "node:module";
import { exec } from "node:child_process";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [,, CASE]=process.argv; const S=`/tmp/oc-up/shots/${CASE}-`, B="http://127.0.0.1:19801", T="#token=throwaway-gw-token";
const t0=Date.now(), log=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1).padStart(6)+"s",...a);
const sh=c=>new Promise(r=>exec(c,{encoding:"utf8",shell:"/bin/bash"},(e,o,x)=>r((o+x).trim())));
const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:2}); const ids={};
const watch=(p,n)=>p.on("websocket",ws=>{ if(ws.url().includes("desktop/observe"))return;
  ws.on("framesent",f=>{const s=String(f.payload);const m=s.match(/"method":"(desktop\.observe|environments\.(?:session\.)?status)"/);if(m){const j=JSON.parse(s);log(n,">>",m[1],JSON.stringify(j.params));ids[j.id]=m[1];}});
  ws.on("framereceived",f=>{try{const j=JSON.parse(String(f.payload));if(ids[j.id]){const q=j.payload;log(n,"<<",ids[j.id],j.ok?JSON.stringify(ids[j.id]==="desktop.observe"?{ticket:"issued",control:q.control}:q.id?{id:q.id,desktop:q.desktop??false}:{attachment:q.attachment&&"yes",sandboxBrowser:q.sandboxBrowser?.environment?.id??"none"}):"ERROR "+j.error.message);}}catch{}});});
const canvas=q=>q.locator(".desktop-stage canvas").first(), btn=q=>q.locator('button[aria-label="Sandbox browser"]:visible').first();
const state=async(q,n)=>{await canvas(q).waitFor({timeout:12000}).catch(()=>{});await q.waitForTimeout(2500);log(n,"| choice:",await btn(q).count()?`offered, sandbox shown=${await btn(q).getAttribute("aria-pressed")}`:"none");await q.screenshot({path:S+n.replace(/\W+/g,"-")+".png"});};
const openPane=async p=>{await p.goto(`${B}/chat?session=agent%3Aproof%3Amain${T}`);await p.waitForTimeout(3500);if(!(await p.locator(".desktop-stage, openclaw-desktop-panel").count()))await p.keyboard.press("Control+Alt+Shift+D");await canvas(p).waitFor({timeout:15000});await btn(p).waitFor();};
const href=p=>p.locator('a[href*="/focus/desktop"]').first().getAttribute("href");
const win=async(h,n,w=1280,hh=860)=>{const q=await ctx.newPage();watch(q,n);await q.setViewportSize({width:w,height:hh});await q.goto(B+h+T);return q;};
const SANDBOX="/focus/desktop/source/sandbox%3Aagent%3Aproof%3Amain";
const reason=q=>q.evaluate(()=>document.querySelector("openclaw-desktop-panel").innerText.replace(/\s+/g," ").slice(0,400));
try {
 if(CASE==="window"){ const p=await ctx.newPage(); await openPane(p); log("pane on Host Desktop, new-window link:",await href(p));
  await btn(p).click(); await state(p,"pane, sandbox chosen"); const h=await href(p); log("new-window link:",h);
  for(const [w,hh] of [[1280,860],[400,800]]){ const q=await win(h,`window ${w}`,w,hh); await state(q,`window ${w} opened`); await btn(q).click(); await state(q,`window ${w} after the choice`); await btn(q).click(); await state(q,`window ${w} after the choice again`); await q.close(); }
  await btn(p).click(); await state(p,"pane, back on Host Desktop"); const k=await href(p); log("new-window link:",k); const q=await win(k,"window from host"); await state(q,"window from host opened"); await btn(q).click(); await state(q,"window from host after the choice"); }
 if(CASE==="denied"){ await sh("chmod 000 /var/run/docker.sock"); log("Gateway's access to the Docker socket removed; browser container:",await sh("docker ps --format '{{.Status}}' --filter name=sbx-browser"));
  const q=await win(SANDBOX,"window"); await q.waitForTimeout(4000); log("window text:",await reason(q)); await state(q,"window, access refused"); await btn(q).click(); await state(q,"window after the choice");
  const p=await ctx.newPage(); watch(p,"pane"); const s=Date.now(); await p.goto(`${B}/chat?session=agent%3Aproof%3Amain${T}`); await p.waitForTimeout(3500); if(!(await p.locator(".desktop-stage, openclaw-desktop-panel").count()))await p.keyboard.press("Control+Alt+Shift+D"); await state(p,"pane, access refused"); 
  await sh("chmod 660 /var/run/docker.sock"); log("access restored"); await btn(q).click(); await state(q,"window, sandbox again"); }
 if(CASE==="remote"||CASE==="container-paused"){ const n=await sh("docker ps --format '{{.Names}}' --filter name=sbx-browser"); if(CASE==="remote")log("Gateway's DOCKER_HOST is a TCP endpoint; browser container:",await sh("docker ps --format '{{.Status}}' --filter name=sbx-browser")); else {await sh("docker pause "+n); log("browser container:",await sh("docker ps --format '{{.Status}}' --filter name=sbx-browser"));}
  const q=await win(SANDBOX,"window"); await q.waitForTimeout(4000); log("window text:",await reason(q)); await q.screenshot({path:S+"window-reason.png"}); await btn(q).click(); await state(q,"window after the choice");
  const p=await ctx.newPage(); watch(p,"pane"); await p.goto(`${B}/chat?session=agent%3Aproof%3Amain${T}`); await p.waitForTimeout(3500); if(!(await p.locator(".desktop-stage, openclaw-desktop-panel").count()))await p.keyboard.press("Control+Alt+Shift+D"); await state(p,"pane");
  if(CASE!=="remote"){await sh("docker unpause "+n); log("browser container resumed"); await btn(q).click(); await state(q,"window, sandbox again");} }
 if(CASE==="policy"){ await sh("touch /tmp/oc-up/deny"); log("Docker's authorization plugin denies container inspection:",await sh("docker inspect $(docker ps -q --filter name=sbx-browser) 2>&1 | tail -1"));
  const q=await win(SANDBOX,"window"); await q.waitForTimeout(3000); log("window text:",await reason(q)); await q.screenshot({path:S+"window-reason.png"}); await btn(q).click(); await state(q,"window after the choice");
  await sh("rm -f /tmp/oc-up/deny"); log("policy removed"); await btn(q).click(); await state(q,"window, sandbox again"); }
 if(CASE==="paused"){ await sh("kill -STOP $(pgrep -x dockerd)"); log("Docker daemon paused"); const q=await win(SANDBOX,"window"); await q.waitForTimeout(9000); log("window text:",await reason(q)); await sh("kill -CONT $(pgrep -x dockerd)"); await q.getByRole("button",{name:"Reconnect"}).first().click(); await state(q,"window reconnected"); }
} catch(e){log("FAIL",e.message.split("\n").slice(0,3).join(" "));for(const q of ctx.pages())await q.screenshot({path:S+"fail.png"});}
await sh("chmod 660 /var/run/docker.sock; kill -CONT $(pgrep -x dockerd)"); await b.close();
