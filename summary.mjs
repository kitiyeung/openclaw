// Median, range and p95 (nearest rank) of the runs in results.jsonl.
import fs from "node:fs";
const dir = process.argv[2];
const read = (f) => fs.readFileSync(`${dir}/${f}`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const runs = read("results.jsonl").filter((r) => r.case === (process.env.CASE ?? "reset"));
const stat = (v) => {
  const s = v.toSorted((a, b) => a - b);
  const at = (q) => s[Math.max(0, Math.ceil(q * s.length) - 1)];
  return { samples: s.length, median: Math.round(s.length % 2 ? at(0.5) : (s[s.length / 2 - 1] + s[s.length / 2]) / 2), p95: Math.round(at(0.95)), range: `${Math.round(s[0])}-${Math.round(s.at(-1))}` };
};
const table = [];
for (const arm of ["baseline", "candidate"]) {
  const mine = runs.filter((r) => r.arm === arm);
  const sum = (t) => t.reads.reduce((n, r) => n + (r.ms ?? 0), 0);
  const loaded = (t) => t.reads.reduce((n, r) => n + r.loaded, 0);
  for (const [label, pick] of [["cold (message 1)", (r) => r.turns.slice(0, 1)], ["warm (message 2)", (r) => r.turns.slice(1, 2)], ["warm (messages 3+)", (r) => r.turns.slice(2)]]) {
    const turns = mine.flatMap(pick);
    table.push({ arm, label, metric: "SQLite reads", ...stat(turns.map((t) => t.reads.filter((r) => r.read === "sqlite").length)) }, { arm, label, metric: "lookup x100 ms", ...stat(turns.map((t) => t.reads.reduce((n, r) => n + (r.lookup ?? 0), 0) * 100)) });
    table.push({ arm, label, metric: "entries loaded", ...stat(turns.map(loaded)) }, { arm, label, metric: "SQLite read ms", ...stat(turns.map(sum)) }, { arm, label, metric: "message to model ms", ...stat(turns.map((t) => t.toModelMs)) });
  }
  table.push({ arm, label: "all", metric: "load x100", ...stat(mine.map((r) => r.load * 100)) });
}
console.table(table);
const requests = read("requests.jsonl").filter((r) => r.name === (process.env.CASE ?? "reset")).map((r) => JSON.stringify(r.requests));
console.log("runs", requests.length, "different request lists", new Set(requests).size);
