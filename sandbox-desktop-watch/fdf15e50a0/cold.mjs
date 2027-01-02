// Opens the sandbox browser on a Gateway whose cached mounts are empty.
import { log, page, btn, open, shows, done } from "./ui.mjs";
const p = await page("pane"); await open(p); await btn(p).waitFor({ timeout: 40000 }); await p.waitForFunction(() => [...document.querySelectorAll('button[aria-label="Sandbox browser"]')].some(b => !b.disabled), null, { timeout: 40000 }); await btn(p).click(); await shows(p, "pane", `cold-${process.argv[2]}`, 3000); await done();
