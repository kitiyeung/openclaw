// Opens the sandbox browser in one agent's chat. node look.mjs <agent> <picture> [width]
import { page, btn, open, shows, done } from "./ui.mjs"; const [, , agent, pic, width = "1280"] = process.argv;
const p = await page(agent, +width); await open(p, agent); await btn(p).waitFor({ timeout: 15000 }); await btn(p).click(); await p.waitForTimeout(1500); await shows(p, agent, pic); await done();
