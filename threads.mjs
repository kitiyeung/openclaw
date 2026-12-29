// Time inside the transcript reader on the database threads, from the profiles of worker-profile.mjs.
// Usage: node threads.mjs <profile dir>
import fs from "node:fs";
const dir = process.argv[2];
const kind = new Map(fs.readFileSync(`${dir}/threads.txt`, "utf8").trim().split("\n").map((l) => l.split(" ")));
const files = fs.readdirSync(dir).filter((f) => /^worker-/.test(f) && kind.get(f.split("-")[1]) === "session-transcript.worker.js");
const incl = new Map(), self = new Map(), selfIn = new Map(); let busy = 0;
for (const f of files) {
  const p = JSON.parse(fs.readFileSync(`${dir}/${f}`));
  const by = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map(p.nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])));
  const label = (n) => `${n.callFrame.functionName || "(anonymous)"}`;
  p.samples.forEach((id, i) => {
    let n = by.get(id);
    if (/^\((idle|program|root)\)$/.test(label(n))) return;
    const ms = p.timeDeltas[i] / 1000; busy += ms;
    self.set(label(n), (self.get(label(n)) ?? 0) + ms);
    const seen = new Set();
    for (; n; n = by.get(parent.get(n.id))) { const k = label(n); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + ms); } }
  });
}
const print = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${String(Math.round(v)).padStart(6)} ms  ${k}`).join("\n");
console.log(`${files.length} profile parts, busy ${Math.round(busy)} ms\n--- inclusive\n${print(incl, 45)}\n--- self\n${print(self, 14)}`);
