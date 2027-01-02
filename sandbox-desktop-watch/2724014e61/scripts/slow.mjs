// Docker answers nothing for 15 seconds while Desktop opens. node slow.mjs
import { log, sh, page, btn, open, shows, done } from "./ui.mjs";
await sh("pkill -STOP -x dockerd"); log("Docker daemon paused"); const p = await page("pane"); await open(p); setTimeout(() => sh("pkill -CONT -x dockerd").then(() => log("Docker daemon runs again")), 12500);
await p.waitForTimeout(6000); await btn(p).click({ timeout: 15000 }).catch(() => log("no Sandbox browser button")); await p.waitForTimeout(6000); await shows(p, "pane"); await done();
