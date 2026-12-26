// Opens a fresh Desktop view of the sandbox browser n times and counts the streams that show frames. node opens.mjs <agent> <n>
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [,, agent, n] = process.argv; const b = await chromium.launch(); let ok = 0; const ms = [];
for (let i = 0; i < +n; i++) {
  const p = await (await b.newContext({viewport:{width:1280,height:860}})).newPage(); let t0;
  const shown = new Promise(r => p.on("websocket", ws => { if (ws.url().includes("desktop/observe")) { t0 = Date.now(); ws.once("framereceived", () => r(Date.now() - t0)); } }));
  await p.goto(`http://127.0.0.1:19801/chat?session=agent%3A${agent}%3Amain#token=throwaway-gw-token`); await p.waitForTimeout(1500);
  if (!(await p.locator(".desktop-stage, openclaw-desktop-panel").count())) await p.keyboard.press("Control+Alt+Shift+D");
  const r = await Promise.race([shown, p.waitForTimeout(8000).then(() => null)]); if (r !== null) { ok++; ms.push(r); } await p.context().close();
}
console.log(`  ${ok} of ${n} views opened; ticket to first frame ${Math.min(...ms)} to ${Math.max(...ms)} ms`); await b.close();
