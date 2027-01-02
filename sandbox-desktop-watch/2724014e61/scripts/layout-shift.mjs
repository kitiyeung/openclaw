// Records every layout-shift entry of the Desktop pane and its pop-out on a real Gateway.
import { createRequire } from "node:module";
import { exec } from "node:child_process";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [, , build, only = "", port = "19801"] = process.argv;
const OUT = `${process.env.R}/layout`, token = process.env.OPENCLAW_GATEWAY_TOKEN, base = `http://127.0.0.1:${port}`;
const sh = (c) => new Promise((r) => exec(c, { shell: "/bin/bash" }, (e, o, x) => r((o + x).trim())));
const record = () => {
  window.__shifts = [];
  if (!PerformanceObserver.supportedEntryTypes.includes("layout-shift")) throw new Error("layout-shift unsupported");
  const name = (n) => { if (!n) return "(removed)"; const e = n.nodeType === 1 ? n : n.parentElement; return (e?.tagName ?? "").toLowerCase() + (typeof e?.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : ""); };
  const rect = (r) => [r.x, r.y, r.width, r.height].map(Math.round);
  new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__shifts.push({ at: Math.round(e.startTime), value: +e.value.toFixed(5), recentInput: e.hadRecentInput, desktop: e.sources.some((s) => (s.node?.nodeType === 1 ? s.node : s.node?.parentElement)?.closest?.("openclaw-desktop-panel")), sources: e.sources.map((s) => ({ node: name(s.node), from: rect(s.previousRect), to: rect(s.currentRect) })) }); }).observe({ type: "layout-shift", buffered: true });
};
const b = await chromium.launch();
const results = [];
const canvas = (p) => p.locator(".desktop-stage canvas").first();
const choice = (p) => p.locator('button[aria-label="Sandbox browser"]:visible, [role=group][aria-label="Desktop sources"] button:has-text("Sandbox browser")').first();
const rects = (p) => p.evaluate(() => Object.fromEntries([["controls", ".desktop-connection-rail, .desktop-touch-toolbar"], ["take control", ".desktop-rail__control, .desktop-touch-action--control"], ["viewer", ".desktop-stage canvas"]].map(([k, s]) => { const r = document.querySelector("openclaw-desktop-panel")?.querySelector(s)?.getBoundingClientRect(); return [k, r && [r.x, r.y, r.width, r.height].map(Math.round)]; })));
const pane = `${base}/chat?session=agent%3Aagent-a%3Amain`, popout = `${base}/focus/desktop/session/agent%3Aagent-a%3Amain`;
for (const width of [400, 820, 1280]) for (const surface of ["pane", "pop-out", "chat only"]) for (const kind of ["load", "navigation", "late lookup"]) {
  if (surface === "chat only" && kind === "late lookup") continue; // the same chat with no Desktop pane, for comparison
  const id = `${surface} ${width} ${kind}`; if (only && !id.includes(only)) continue;
  const ctx = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(record);
  const p = await ctx.newPage(); let asked, answered; const ids = new Set();
  p.on("websocket", (ws) => { ws.on("framesent", (f) => { const s = String(f.payload); if (s.includes('"includeSandboxBrowser":true')) { asked = Date.now(); answered = undefined; ids.add(JSON.parse(s).id); } }); ws.on("framereceived", (f) => { try { const j = JSON.parse(String(f.payload)); if (ids.has(j.id)) answered = Date.now(); } catch {} }); });
  const until = async (f, ms) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await p.waitForTimeout(25); return f(); };
  const row = { surface, width, kind };
  try {
    const url = surface === "pop-out" ? popout : pane;
    if (surface === "pane") { // leave the pane open first, as an operator does
      await p.goto(`${pane}#token=${token}`); await p.waitForTimeout(3500);
      if (!(await p.locator(".desktop-stage:visible").count())) await p.keyboard.press("Control+Alt+Shift+D");
      await canvas(p).waitFor({ timeout: 15000 }); await p.waitForTimeout(1500);
    }
    if (kind === "late lookup") await sh("kill -STOP $(pgrep -x dockerd)");
    if (kind === "navigation") {
      if (surface === "chat only") { await p.goto(`${pane}#token=${token}`); await p.waitForTimeout(3000); }
      await p.goto(`${base}/usage#token=${token}`); await p.waitForTimeout(3000);
      asked = answered = undefined; await p.evaluate(() => { window.__shifts.length = 0; });
      if (surface !== "pop-out") await p.evaluate(() => { history.back(); }); else await p.evaluate((u) => { location.href = u; }, `${url}#token=${token}`);
    } else { asked = answered = undefined; if (surface === "pane") await p.goto("about:blank"); await p.goto(`${url}#token=${token}`); }
    if (surface === "chat only") { await p.waitForTimeout(6000); const all = await p.evaluate(() => window.__shifts), free = all.filter((e) => !e.recentInput); Object.assign(row, { entries: all.length, desktopShift: 0, pageShift: +free.reduce((s, e) => s + e.value, 0).toFixed(5), shifts: all }); throw null; }
    await p.locator(".desktop-stage").first().waitFor({ timeout: 4000 }).catch(async () => { row.reopened = true; await p.keyboard.press("Control+Alt+Shift+D"); });
    await canvas(p).waitFor({ timeout: 15000 });
    const seen = Date.now();
    if (kind === "late lookup") {
      await until(() => asked, 8000); await p.waitForTimeout(Math.max(0, asked + 2500 - Date.now()));
      row.hostShownBeforeAnswer = !answered; row.choiceShownBefore = await choice(p).count(); row.before = await rects(p); await p.screenshot({ path: `${OUT}/${id.replaceAll(" ", "-")}-1-waiting.png` });
      row.entriesBeforeAnswer = await p.evaluate(() => window.__shifts.length);
      await sh("kill -CONT $(pgrep -x dockerd)");
    }
    await until(() => answered, 8000); row.lookupMs = answered - asked;
    await choice(p).waitFor({ timeout: 5000 }); await p.waitForTimeout(2500);
    row.after = await rects(p);
    if (kind === "late lookup") row.answeredAfterHostMs = answered - seen;
    const all = await p.evaluate(() => window.__shifts);
    const free = all.filter((e) => !e.recentInput);
    Object.assign(row, { entries: all.length, desktopAll: +all.filter((e) => e.desktop).reduce((s, e) => s + e.value, 0).toFixed(5), desktopShift: +free.filter((e) => e.desktop).reduce((s, e) => s + e.value, 0).toFixed(5), pageShift: +free.reduce((s, e) => s + e.value, 0).toFixed(5), shifts: all });
    if (kind === "late lookup") row.afterAnswer = +all.slice(row.entriesBeforeAnswer).reduce((s, e) => s + e.value, 0).toFixed(5);
    await p.screenshot({ path: `${OUT}/${id.replaceAll(" ", "-")}-2-found.png` });
    // Detector check: a row put above the controls by hand must be reported.
    const n = all.length; await p.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "height:44px;flex:none"; document.querySelector("openclaw-desktop-panel .desktop-content").prepend(d); }); await p.waitForTimeout(400);
    row.detectorCheck = +(await p.evaluate((k) => window.__shifts.slice(k).reduce((s, e) => s + e.value, 0), n)).toFixed(5);
  } catch (e) { if (e) { row.error = e.message.split("\n").slice(0, 2).join(" "); await p.screenshot({ path: `${OUT}/${id.replaceAll(" ", "-")}-fail.png` }).catch(() => {}); } }
  await sh("kill -CONT $(pgrep -x dockerd)"); await ctx.close(); results.push(row);
  console.log(`${surface.padEnd(8)}${String(width).padStart(5)} ${kind.padEnd(12)} ${row.error ? "ERROR " + row.error : `Desktop ${row.desktopShift}${row.desktopAll ? ` (${row.desktopAll} with input)` : ""}  page ${row.pageShift}  entries ${row.entries}${row.lookupMs === undefined ? "" : `  lookup ${row.lookupMs} ms`}${row.before ? `  after the answer ${row.afterAnswer}  controls ${row.before["take control"]} -> ${row.after["take control"]}  viewer ${row.before.viewer} -> ${row.after.viewer}` : ""}${row.detectorCheck === undefined ? "" : `  detector check ${row.detectorCheck}`}`}${row.reopened ? " (pane opened by shortcut)" : ""}`);
}
writeFileSync(`${OUT}/trace.json`, JSON.stringify(results, null, 1)); await b.close();
