// Writes the long parent chat of the "fork" case in the V2 storage, with OpenClaw's own writer.
// Usage (from bench.mjs): node --import <checkout>/scripts/tsx.mjs fork-seed.mts <checkout> <rows.jsonl> <session id>
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const [repo, file, sessionId] = process.argv.slice(2);
const load = (name) => import(pathToFileURL(path.join(repo, "src", name)).href);
const { openOpenClawAgentDatabase } = await load("state/openclaw-agent-db.ts");
const { runSqliteImmediateTransactionSync } = await load("infra/sqlite-transaction.ts");
const { writeSessionEntry } = await load("config/sessions/session-accessor.sqlite-entry-store.ts");
const { appendTranscriptEventsInTransaction } = await load("config/sessions/session-accessor.sqlite-transcript-store.ts");
const { withNewTranscriptStorage } = await load("config/sessions/transcript-storage-policy.ts");
const rows = fs.readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
const sessionKey = "agent:main:long";
withNewTranscriptStorage("v2", () => {
  const database = openOpenClawAgentDatabase({ agentId: "main" });
  runSqliteImmediateTransactionSync(database.db, () => {
    writeSessionEntry(database, sessionKey, { sessionId, updatedAt: Date.now() });
    appendTranscriptEventsInTransaction(database, { agentId: "main", sessionId, sessionKey, storePath: database.path }, rows, { transcriptStorage: "v2" });
  });
  database.db.close?.();
});
process.exit(0);
