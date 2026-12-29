// CPU profiles of one run: for each thread the busy time, and the inclusive time of the functions that match.
// Usage: node top.mjs <profile dir> [regular expression]
import fs from "node:fs";
const [dir, pattern = "ActiveContext|activeContext|SessionManagerCore$|JSON|parse|decompress|decode"] = process.argv.slice(2);
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".cpuprofile"))) {
  const p = JSON.parse(fs.readFileSync(`${dir}/${file}`));
  const by = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map(p.nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])));
  const incl = new Map(); let busy = 0;
  p.samples.forEach((id, i) => {
    let n = by.get(id);
    if (/^\((idle|program|root)\)$/.test(n.callFrame.functionName)) return;
    const ms = p.timeDeltas[i] / 1000; busy += ms;
    const seen = new Set();
    for (; n; n = by.get(parent.get(n.id))) { const k = n.callFrame.functionName || "(anonymous)"; if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + ms); } }
  });
  const top = [...incl].filter(([k, v]) => v >= 5 && new RegExp(pattern).test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14);
  if (top.length) console.log(file, `busy=${Math.round(busy)}ms`, top.map(([k, v]) => `${k}=${Math.round(v)}`).join(" "));
}
