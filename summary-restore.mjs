// usage: node summary-restore.mjs <work dir of run-restore.sh>
import fs from "node:fs";
for (const dir of ["head", "previous"]) {
  for (const line of fs.readFileSync(`${process.argv[2]}/${dir}/results.jsonl`, "utf8").trim().split("\n")) {
    const d = JSON.parse(line);
    console.log(`== ${d.case}, ${d.arm === "baseline" ? "change switched off" : dir === "head" ? "this head" : "previous head"}`);
    d.turns.forEach((t, i) => console.log(`message ${i + 1}: ${t.status}; request holds summary ${t.summary}, kept message ${t.keptMessage}, new message ${t.followUp}; to model ${t.toModelMs ?? "-"} ms; entries loaded per read ${t.reads.map((r) => r.loaded).join(", ")}`));
    if (d.maintained) console.log(`rewrite: ${JSON.stringify(d.maintained)}`);
    for (const w of d.warnings ?? []) console.log(`log: ${w}`);
    if (d.stored) console.log(`opened again: ${d.stored.branchMessages} messages; at the edge ${JSON.stringify(d.stored.edge)}; at the end ${JSON.stringify(d.stored.end)}`);
  }
}
const requests = fs.readFileSync(`${process.argv[2]}/head/requests.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
for (const name of new Set(requests.map((r) => r.name))) {
  const seen = new Set(requests.filter((r) => r.name === name).map((r) => JSON.stringify(r.requests)));
  console.log(`requests to the model, ${name}: ${seen.size === 1 ? "the same with and without the change" : "DIFFERENT"}`);
}
