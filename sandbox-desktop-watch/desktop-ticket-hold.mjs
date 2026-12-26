// Opens Desktop in one chat, holds the viewer connection back until a line arrives on stdin, then opens the ticket from the same page. node ticket.mjs <agent> <picture>
import { createRequire } from "node:module"; import net from "node:net";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const silent = net.createServer(s => s.on("error", () => {})).listen(19804, "127.0.0.1");
const b = await chromium.launch(); const p = await (await b.newContext({viewport:{width:1280,height:860},deviceScaleFactor:2,bypassCSP:true})).newPage();
await p.addInitScript(() => { const Real = window.WebSocket; window.WebSocket = new Proxy(Real, { construct(t, [url, ...rest]) {
  if (String(url).includes("/desktop/observe") && !window.heldUrl) { window.heldUrl = String(url); window.Real = Real; return new t("ws://127.0.0.1:19804/", ...rest); } return new t(url, ...rest); } }); });
await p.goto(`http://127.0.0.1:19801/chat?session=agent%3A${process.argv[2]}%3Amain#token=throwaway-gw-token`); await p.waitForTimeout(3500);
if (!(await p.locator(".desktop-stage, openclaw-desktop-panel").count())) await p.keyboard.press("Control+Alt+Shift+D");
await p.waitForFunction(() => window.heldUrl, null, {timeout:20000}); console.log("got a ticket");
await new Promise(r => process.stdin.once("data", r));
const r = await p.evaluate(() => new Promise(done => { const w = new window.Real(window.heldUrl); let n = 0; w.onmessage = () => n++; w.onclose = e => done({n, closed: e.code}); setTimeout(() => done({n, closed: false}), 3000); }));
console.log(r.n ? "  the ticket opens a stream from the browser" : `  the upgrade is refused, no stream (${r.closed})`);
if (!r.n) { silent.close(); await p.evaluate(() => { window.heldUrl = "used"; }); await p.locator(".desktop-stage, openclaw-desktop-panel").first().waitFor();
  const rec = p.getByRole("button",{name:"Reconnect"}).first(); await rec.waitFor({timeout:30000}); await rec.click(); await p.waitForTimeout(3000);
  console.log("  Reconnect: "+(await p.locator(".desktop-status-surface").first().innerText()).replace(/\s+/g," ")); await p.screenshot({path:process.argv[3]}); }
await b.close(); process.exit(0);
