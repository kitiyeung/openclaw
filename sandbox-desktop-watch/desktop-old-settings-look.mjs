// Opens Desktop directly on the chat's sandbox browser and prints what the operator reads.
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [,, name, dir]=process.argv;
const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:1280,height:860},deviceScaleFactor:2})).newPage();
await p.goto("http://127.0.0.1:19801/focus/desktop/source/sandbox%3Aagent%3Aproof%3Amain#token=throwaway-gw-token");
const canvas=p.locator(".desktop-stage canvas").first(), rec=p.getByRole("button",{name:"Reconnect"}).first();
await Promise.race([canvas.waitFor({timeout:20000}),rec.waitFor({timeout:20000})]).catch(()=>{});
await p.waitForTimeout(2500);
const live=await canvas.count()&&await canvas.isVisible();
console.log("  Desktop window:",live?"the sandbox browser is shown":(await p.evaluate(()=>{const f=(n)=>[...n.childNodes].map(c=>c.nodeType===3?c.data:c.tagName==="STYLE"?"":(c.shadowRoot?f(c.shadowRoot):"")+f(c)).join(" ");return f(document.body).replace(/\s+/g," ")})).match(/(The running|No running|Docker|The Gateway).{0,520}/)?.[0]??"no text found");
await p.screenshot({path:`${dir}/${name}.png`}); await b.close();
