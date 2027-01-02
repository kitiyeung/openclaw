// An open sandbox view ends when the conversation is reset and when the operator's device is removed.
import { log, sh, page, btn, open, shows, text, done } from "./ui.mjs";
const p = await page("pane"); await open(p); await btn(p).waitFor(); await btn(p).click(); await p.waitForTimeout(1500); await shows(p, "pane");
log("sessions.reset:", (await sh(`node $OC gateway call sessions.reset --admin --json --params '{"key":"agent:agent-a:main"}'`)).match(/"ok": \w+/)?.[0]); await p.waitForTimeout(3000); log("pane text:", await text(p)); await p.screenshot({ path: `${process.env.R}/shots/97-after-reset.png` });
await p.getByRole("button", { name: "Reconnect" }).first().click(); await p.waitForTimeout(1500); await shows(p, "pane");
const ids = JSON.parse(await sh("node $OC devices list --json 2>/dev/null")).paired.filter(d => /control-ui|webchat/i.test(d.clientId || "")).map(d => d.deviceId);
await p.route("**/*", r => r.abort()); log(`devices remove, ${ids.length} Control UI devices`); for (const d of ids) await sh(`node $OC devices remove ${d} --json`); await p.waitForTimeout(3000); log("pane text:", await text(p)); await p.screenshot({ path: `${process.env.R}/shots/98-after-device-removed.png` });
await done();
