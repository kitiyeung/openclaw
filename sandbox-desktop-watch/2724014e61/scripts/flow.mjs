// Host Desktop first, the sandbox browser view-only, input only after Take control, a slow Docker, a browser restart, in the pane and in the pop-out.
import { log, sh, page, btn, take, open, shows, typeViewOnly, typeInPage, canvas, B, T, done } from "./ui.mjs";
for (const n of ["pane", "pop-out"]) { console.log(`-- ${n}`);
  const start = async p => n === "pane" ? open(p) : p.goto(`${B}/focus/desktop/session/agent%3Aagent-a%3Amain${T}`);
  const p = await page(n); await sh("pkill -STOP -x dockerd"); log("Docker daemon paused"); await start(p); await canvas(p).waitFor(); await shows(p, n, `91-${n}-docker-slow`, 500); await sh("pkill -CONT -x dockerd"); log("Docker daemon runs again");
  await btn(p).waitFor(); await p.waitForTimeout(500); await shows(p, n, `92-${n}-host-first`);
  await btn(p).click(); await p.waitForTimeout(1500); await shows(p, n, `93-${n}-view-only`); await typeViewOnly(p, "typed-while-viewing"); await p.screenshot({ path: `${process.env.R}/shots/94-${n}-typed-view-only.png` }); log(n, "typed while view-only");
  await take(p).click(); await p.getByRole("button", { name: /^(Back to viewing|Switch to view only)$/ }).first().waitFor(); await p.waitForTimeout(3000); await typeInPage(p, "typed in control"); await shows(p, n, `95-${n}-in-control`);
  log("restart the browser container:", await sh("docker restart -t 1 openclaw-sbx-browser-shared")); await p.waitForTimeout(3000); await p.getByRole("button", { name: "Reconnect" }).first().click(); await p.waitForTimeout(1500); await shows(p, n, `96-${n}-after-restart`); log("Take control offered:", await take(p).count() > 0);
  await p.context().close(); await sh("turn agent-a"); }
await done();
