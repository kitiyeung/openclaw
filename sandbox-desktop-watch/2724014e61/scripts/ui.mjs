// Shared helpers of the Desktop proof scripts: a browser page on the throwaway Gateway, its Desktop calls and its viewer streams.
import { createRequire } from "node:module"; import { exec } from "node:child_process";
export const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
export const B = "http://127.0.0.1:19801", T = "#token=" + process.env.OPENCLAW_GATEWAY_TOKEN, R = process.env.R;
const t0 = Date.now(); export const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + "s", ...a);
export const sh = c => new Promise(r => exec(`. ${R}/lib.sh; OC=$HEAD/openclaw.mjs; ${c}`, { encoding: "utf8", shell: "/bin/bash" }, (e, o, x) => r((o + x).trim())));
export const browser = await chromium.launch();
export const page = async (n, width = 1280, height = 860) => {
  const p = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, bypassCSP: true })).newPage(); const ids = {}; let k = 0;
  await p.addInitScript(() => { const W = WebSocket; window.WebSocket = new Proxy(W, { construct(C, a) { const w = new C(...a); if (String(a[0]).includes("/desktop/observe")) w.addEventListener("close", e => console.log("VIEW close", e.code, e.reason)); return w; } }); });
  p.on("console", m => { if (m.text().startsWith("VIEW")) log(n, "viewer closed:", m.text().slice(11)); });
  p.on("websocket", ws => {
    if (ws.url().includes("desktop/observe")) { const id = ++k; log(n, `viewer ${id}: ticket redeemed`); ws.once("framereceived", () => log(n, `viewer ${id}: first frame`)); return; }
    ws.on("framesent", f => { try { const j = JSON.parse(String(f.payload)); if (/^(desktop\.observe|environments\.(session\.)?status)$/.test(j.method)) { ids[j.id] = j.method; log(n, ">>", j.method, JSON.stringify(j.params)); } } catch {} });
    ws.on("framereceived", f => { try { const j = JSON.parse(String(f.payload)), m = ids[j.id]; if (!m) return; const q = j.payload;
      log(n, "<<", m, j.ok ? JSON.stringify(m === "desktop.observe" ? { transport: q.transport, control: q.control, ticket: "<redacted>" } : q.id ? { id: q.id, desktop: q.desktop ?? false } : { sandboxBrowser: q.sandboxBrowser?.environment?.id ?? null }) : "REFUSED " + j.error.message); } catch {} }); });
  return p; };
export const canvas = p => p.locator(".desktop-stage canvas").first();
export const btn = p => p.locator('button[aria-label="Sandbox browser"]:visible').first();
export const take = p => p.getByRole("button", { name: "Take control" }).first();
export const text = async p => (await p.locator("openclaw-desktop-panel").first().innerText()).replace(/\s+/g, " ");
export const open = async (p, agent = "agent-a") => { await p.goto(`${B}/chat?session=agent%3A${agent}%3Amain${T}`); await p.waitForTimeout(3000); if (!(await p.locator(".desktop-stage, openclaw-desktop-panel").count())) await p.keyboard.press("Control+Alt+Shift+D"); };
export const shows = async (p, n, pic, wait = 2000) => { await Promise.race([canvas(p).waitFor({ timeout: 15000 }), p.getByRole("button", { name: "Reconnect" }).first().waitFor({ timeout: 15000 })]).catch(() => {}); await p.waitForTimeout(wait);
  const on = await canvas(p).count() && await canvas(p).isVisible(), b = await btn(p).count();
  log(n, "shows:", on ? `${b && await btn(p).getAttribute("aria-pressed") === "true" ? "the sandbox browser" : "Host Desktop"}${await p.getByRole("button", { name: /^(Back to viewing|Switch to view only)$/ }).count() ? ", in control" : ", view-only"}; Sandbox browser button ${b && await btn(p).isEnabled() ? "offered" : "not offered"}` : await text(p));
  if (pic) await p.screenshot({ path: `${R}/shots/${pic}.png` }); };
export const typeInPage = async (p, words) => { const c = await canvas(p).boundingBox(); await p.mouse.click(c.x + c.width * .12, c.y + c.height * .33); await p.keyboard.type(words, { delay: 40 }); await p.keyboard.press("Enter"); await p.waitForTimeout(1200); };
// View-only: the pointer moves, the wheel turns and keys are pressed over the picture, with no click, because a click on the picture is OpenClaw's own "Take control".
export const typeViewOnly = async (p, words) => { const c = await canvas(p).boundingBox(); await p.evaluate(() => document.activeElement?.blur()); await p.mouse.move(c.x + c.width * .12, c.y + c.height * .33); await p.mouse.wheel(0, 200); await p.keyboard.type(words, { delay: 40 }); await p.waitForTimeout(1200); };
export const done = async () => { await browser.close(); process.exit(0); };
