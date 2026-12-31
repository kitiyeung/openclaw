// One line for each run: the number of messages and a SHA-256 prefix of each model request (local paths and clock times removed).
// The "Project Memory" section depends on a time budget of OpenClaw, so a second digest leaves that section and its removal note out.
import { createHash } from "node:crypto";
import fs from "node:fs";
const hash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 12);
const notLoaded = /## Project Memory\\nProject facts were not loaded because recall exceeded its time budget\. Their current state is unknown\.\\n/g;
for (const line of fs.readFileSync(`${process.argv[2]}/requests.jsonl`, "utf8").trim().split("\n")) {
  const run = JSON.parse(line);
  const plain = run.requests.map((r) => r.filter((m) => !/## Project Memory\\n\(removed\)/.test(m)).map((m) => m.replace(notLoaded, "")));
  console.log(run.name.padEnd(8), run.arm.padEnd(10), run.requests.map((r) => `${r.length}:${hash(r)}`).join(" "), "| without Project Memory", hash(plain));
}
