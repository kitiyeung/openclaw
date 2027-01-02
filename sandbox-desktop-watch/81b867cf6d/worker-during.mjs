// Docker is paused while the page's sandbox lookup runs, a worker starts to attach, then Docker runs again. node worker-during.mjs <picture>
import { log, sh, page, open, text, done } from "./ui.mjs"; const [, , pic] = process.argv;
const p = await page("pane"); let asked; const lookup = new Promise(r => { asked = r; }); p.on("websocket", ws => ws.on("framesent", f => String(f.payload).includes('"includeSandboxBrowser":true') && asked()));
await sh("pkill -STOP -x dockerd"); log("Docker daemon paused"); await open(p); await lookup; log("the sandbox lookup waits for Docker");
sh(`node $OC gateway call environments.session.create --timeout 100000 --json --params '{"sessionKey":"agent:agent-a:main","agentId":"agent-a","profileId":"proof","idempotencyKey":"proof-${Date.now()}"}'`); await p.waitForTimeout(4000); log("a worker is attaching to the conversation");
await sh("pkill -CONT -x dockerd"); log("Docker daemon runs again"); await p.waitForTimeout(4000); log("pane shows:", await text(p)); await p.screenshot({ path: `${process.env.R}/shots/${pic}.png` }); await done();
