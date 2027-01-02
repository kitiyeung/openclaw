// The policy changes while the Gateway checks a redeemed ticket: Docker is paused, the ticket is redeemed, the setting is changed, Docker runs again. node midcheck.mjs <setting> <value>
import { log, sh, page, btn, open, shows, text, done } from "./ui.mjs"; const [, , key, value] = process.argv;
const p = await page("pane"); await p.addInitScript(() => { const W = WebSocket; window.W0 = W; const send = W.prototype.send; W.prototype.send = function (d) { if (window.held && typeof d === "string" && d.includes('"desktop.release"')) return; return send.call(this, d); }; window.WebSocket = new Proxy(W, { construct(C, a) { if (window.arm && String(a[0]).includes("/desktop/observe") && !window.held) { window.held = String(a[0]); return new C("ws://127.0.0.1:19804/"); } return new C(...a); } }); });
(await import("node:net")).default.createServer(s => s.on("error", () => {})).listen(19804, "127.0.0.1");
await open(p); await btn(p).waitFor(); await p.evaluate(() => { window.arm = true; }); await btn(p).click(); await p.waitForFunction(() => window.held); log("sandbox ticket issued");
await sh("pkill -STOP -x dockerd"); log("Docker daemon paused");
const result = p.evaluate(() => new Promise(d => { const w = new window.W0(window.held); w.onmessage = () => setTimeout(() => d("the stream is open"), 1500); w.onclose = e => d(`closed, ${e.code}`); })); log("ticket redeemed, its check waits for Docker");
if (key) log(await sh(`set_ ${key} '${value}' --strict-json`)); await p.waitForTimeout(600); await sh("pkill -CONT -x dockerd"); log("Docker daemon runs again"); log("result:", await result);
await sh("pkill -CONT -x dockerd"); await done();
