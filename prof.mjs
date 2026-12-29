import fs from "node:fs";
for (const f of fs.readdirSync(process.argv[2])) {
  const p = JSON.parse(fs.readFileSync(`${process.argv[2]}/${f}`)); const by = new Map(p.nodes.map((n) => [n.id, n])); const parent = new Map();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const incl = {}; let total = 0;
  p.samples.forEach((s, i) => { const d = p.timeDeltas[i] / 1000; let n = by.get(s); if (/idle|program/.test(n.callFrame.functionName)) return; total += d; const seen = new Set(); for (; n; n = by.get(parent.get(n.id))) { const k = n.callFrame.functionName; if (!seen.has(k)) { seen.add(k); incl[k] = (incl[k] ?? 0) + d; } } });
  const top = Object.entries(incl).sort((a, b) => b[1] - a[1]).filter(([k]) => /ranscript|ession|parse|decompress|zstd|iterate|Payload|bounded/i.test(k)).filter(([k]) => /^SessionManagerCore$/.test(k));
  console.log(f, Math.round(total), top.map(([k, v]) => `${k}=${Math.round(v)}`).join(" "));
}
