// Reads before each reply in a long chat, through a real Gateway and a scripted model.
// Usage: node bench.mjs <OpenClaw checkout with a build> <work dir> <case> <arm> <port>
//   case: reset | none | order | reply | label | rewrite | compact | compact-reply | pending | fork     arm: baseline | previous | candidate
// Prepare once: git apply bench.patch && pnpm openclaw --version
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const [repo, work, name, arm, portText] = process.argv.slice(2);
const port = Number(portText);
const TURNS = name === "fork" || name === "reset" || name.startsWith("compact") ? 5 : 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function seed(dir) {
  const out = path.join(dir, "agents/main/sessions");
  fs.mkdirSync(out, { recursive: true });
  const id = "11111111-1111-4111-8111-111111111111";
  const now = Date.now();
  const at = now - 60_000;
  const timestamp = new Date(at).toISOString();
  const rows = [{ type: "session", version: 3, id, timestamp, cwd: dir }];
  let parentId = null;
  let n = 0;
  const add = (e, eid = `e${n++}`) => {
    rows.push({ ...e, id: eid, parentId, timestamp });
    parentId = eid;
  };
  const user = (content) => ({ type: "message", message: { role: "user", content, timestamp: at } });
  const usage = { input: 10, output: 2, cacheRead: 0, cacheWrite: 0, totalTokens: 12, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  const reply = { role: "assistant", api: "openai-completions", provider: "stub", model: "stub", usage, timestamp: at };
  const answer = (text) => ({ type: "message", message: { ...reply, stopReason: "stop", content: [{ type: "text", text }] } });
  const turn = (i) => {
    add(user(`question ${i}`));
    add({ type: "message", message: { ...reply, stopReason: "toolUse", content: [{ type: "toolCall", id: `c${i}`, name: "read", arguments: { path: "a" } }] } });
    add({ type: "message", message: { role: "toolResult", toolCallId: `c${i}`, toolName: "read", isError: false, timestamp: at, content: [{ type: "text", text: "ok " + "word ".repeat(name === "none" ? 4 : name === "pending" ? 1_400 : 400) }] } });
    add(answer(`answer ${i}`));
  };
  // "none" stays far below the limits of 10,000 entries and 16 MiB, so no automatic compaction starts.
  const old = name === "none" ? 700 : name === "pending" ? 1_900 : 6000;
  if (name === "pending") {
    // Everything but this stored result fits the limits: the first message is filled up to 16 MiB less 200 KB.
    add({ type: "message", message: { ...reply, api: "openclaw-transcript", provider: "openclaw", model: "automation-result", stopReason: "stop", excludeFromContext: true, openclawModelPlacement: "pending", content: [{ type: "text", text: "STORED RESULT " + "word ".repeat(80_000) }] } }, "result");
    add(user("FILLER"), "filler");
  }
  for (let i = 0; i < old; i++) turn(i);
  if (name === "reset" || name === "label") add({ type: "reset", reason: "reset" });
  if (name.startsWith("rewrite") || name === "branch-unreadable") {
    // A stored background result, an ordinary archived message, then the first message the compaction keeps.
    add({ type: "message", message: { ...reply, api: "openclaw-transcript", provider: "openclaw", model: "automation-result", stopReason: "stop", excludeFromContext: true, openclawModelPlacement: "pending", content: [{ type: "text", text: "STORED RESULT" }] } }, "result");
    add(user("ARCHIVED BETWEEN"), "between");
    add(user("FIRST KEPT question"), "kept");
    add(answer("FIRST KEPT answer"));
    add({ type: "compaction", summary: "summary of the old work", firstKeptEntryId: "kept", tokensBefore: 100 });
    for (let i = old; i < old + 10; i++) turn(i);
    // A question that got no answer: the next message branches to the entry before it.
    if (name === "branch-unreadable") add(user("UNANSWERED question"), "unanswered");
    if (name.endsWith("-unreadable")) {
      // The active branch ends at a record of a type that this version does not know.
      add({ type: "future-metadata" }, "unreadable");
      rows.push({ type: "leaf", id: "end", parentId: "unreadable", targetId: "unreadable", appendParentId: "unreadable", timestamp });
    }
  } else if (name === "pending") {
    add(user("FIRST KEPT question"), "kept");
    add(answer("FIRST KEPT answer"));
    add({ type: "compaction", summary: "summary of the old work", firstKeptEntryId: "kept", tokensBefore: 100 });
    const size = rows.filter((row) => row.id !== "result").reduce((sum, row) => sum + Buffer.byteLength(JSON.stringify(row)) + 1, 0);
    rows.find((row) => row.id === "filler").message.content += "x".repeat(16 * 1024 * 1024 - 200_000 - size);
  } else if (name === "compact-reply") {
    // The last model reply is just before the first kept message, and nothing answered that message.
    add(user("FIRST KEPT question"), "kept");
    add({ type: "compaction", summary: "summary of the old work", firstKeptEntryId: "kept", tokensBefore: 100 });
  } else if (name === "fork") {
    // The parent of the fork: kept messages, a compaction, two newer turns, then the question that the fork leaves out.
    add(user("FIRST KEPT question"), "kept");
    add(answer("FIRST KEPT answer"));
    add({ type: "compaction", summary: "summary of the old work", firstKeptEntryId: "kept", tokensBefore: 100 });
    for (let i = old; i < old + 2; i++) turn(i);
    add(user("FORK POINT"), "forkpoint");
    const file = path.join(dir, "parent.jsonl");
    fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    const seeded = spawnSync(process.execPath, ["--import", pathToFileURL(path.join(repo, "scripts/tsx.mjs")).href, path.join(import.meta.dirname, "fork-seed.mts"), repo, file, id], { env, encoding: "utf8" });
    if (seeded.status !== 0) throw new Error(seeded.stdout + seeded.stderr);
    fs.rmSync(file);
    return;
  } else if (name === "compact") {
    // Kept messages, the compaction that keeps them, then newer turns.
    add(user("FIRST KEPT question"), "kept");
    add(answer("FIRST KEPT answer"));
    add({ type: "compaction", summary: "summary of the old work", firstKeptEntryId: "kept", tokensBefore: 100 });
    for (let i = old; i < old + 140; i++) turn(i);
  } else if (name === "reply") {
    // A saved model snapshot, an archived message, then a kept question. The file holds the reply before both.
    add({ type: "custom", customType: "model-snapshot", data: { timestamp: at, provider: "stub", modelApi: "openai-completions", modelId: "stub" } }, "snapshot");
    const side = (e, id, parent) => ({ ...e, id, parentId: parent, timestamp, appendMode: "side" });
    rows.push(side(answer("KEPT reply"), "reply", "kept"), side(user("ARCHIVED"), "archived", "snapshot"), side(user("KEPT question"), "kept", "archived"));
    rows.push(side({ type: "compaction", summary: "summary of the old work", firstKeptEntryId: "kept", tokensBefore: 100 }, "summary", "reply"));
    rows.push({ type: "leaf", id: "leaf", parentId: "summary", targetId: "summary", appendParentId: "summary", timestamp });
  } else if (name !== "order") {
    for (let i = old; i < old + 140; i++) turn(i);
    if (name === "label") {
      // The last question got no answer, and a label after it points at a message from before the reset.
      add(user("INTERRUPTED question"), "interrupted");
      add({ type: "label", targetId: `e${4 * old - 2}`, label: "seen" });
    }
  } else {
    // Two compactions. In chat order "last" follows "first"; in the file "last" is stored before "first".
    add(user("KEPT-BY-LAST question"), "kept");
    add(answer("KEPT-BY-LAST answer"), "kept-answer");
    add(user("KEPT-BY-BOTH question"), "both");
    add(answer("KEPT-BY-BOTH answer"), "both-answer");
    const compaction = (eid, parent, firstKeptEntryId) => rows.push({ type: "compaction", id: eid, parentId: parent, timestamp, summary: `summary ${eid}`, firstKeptEntryId, tokensBefore: 100, appendMode: "side" });
    compaction("last", "first", "kept");
    compaction("first", "both-answer", "both");
    rows.push({ type: "leaf", id: "leaf", parentId: "last", targetId: "last", appendParentId: "last", timestamp });
  }
  const file = path.join(out, `${id}.jsonl`);
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  fs.writeFileSync(path.join(out, "sessions.json"), JSON.stringify({ "agent:main:long": { sessionId: id, updatedAt: now, sessionFile: file } }));
}

const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|OPENCLAW|BENCH)|_PROXY$|_proxy$|TOKEN$/.test(k)));
const run = path.join(work, `run-${port}`);
const state = path.join(run, "state");
if (process.env.REWRITE_AT) env.BENCH_REWRITE_AT = process.env.REWRITE_AT;
Object.assign(env, { HOME: path.join(run, "home"), OPENCLAW_STATE_DIR: state, OPENCLAW_CONFIG_PATH: path.join(state, "openclaw.json"), OPENCLAW_GATEWAY_TOKEN: "throwaway-token" });
if (arm === "baseline") env.BENCH_BASELINE = "1";
if (arm === "previous") env[{ reply: "BENCH_ANY_ORDER", label: "BENCH_ANY_LABEL" }[name] ?? "BENCH_PREVIOUS_HEAD"] = "1";
const config = {
  gateway: { mode: "local", port, auth: { mode: "token", token: "throwaway-token" } },
  models: { mode: "merge", providers: { stub: { baseUrl: `http://127.0.0.1:${port + 1}/v1`, apiKey: "stub", api: "openai-completions", models: [{ id: "stub", name: "stub", input: ["text"], contextWindow: 1_000_000 }] } } },
  agents: { defaults: { workspace: path.join(run, "ws"), model: { primary: "stub/stub" } } },
};
if (name === "fork") config.session = { transcriptStorage: "v2" };
if (name.startsWith("rewrite")) {
  // A context engine whose foreground maintenance rewrites the stored result once.
  const plugin = path.join(run, "plugin");
  config.plugins = { load: { paths: [plugin] }, slots: { contextEngine: "bench-engine" }, entries: { "bench-engine": { enabled: true } } };
  env.BENCH_PLUGIN = plugin;
  if (name === "rewrite-moved") Object.assign(env, { BENCH_MOVE_TO: "e24005", BENCH_SDK: pathToFileURL(path.join(repo, "dist/plugin-sdk/agent-sessions.js")).href });
}
const cli = path.join(repo, "openclaw.mjs");
const base = path.join(work, `base-${name}`);
fs.rmSync(run, { recursive: true, force: true });
fs.mkdirSync(env.HOME, { recursive: true });
fs.mkdirSync(path.join(run, "ws"));
if (env.BENCH_PLUGIN) {
  fs.mkdirSync(env.BENCH_PLUGIN);
  fs.writeFileSync(path.join(env.BENCH_PLUGIN, "openclaw.plugin.json"), JSON.stringify({ id: "bench-engine", name: "bench-engine", version: "1.0.0", kind: "context-engine", configSchema: { type: "object", additionalProperties: false } }));
  fs.writeFileSync(path.join(env.BENCH_PLUGIN, "package.json"), JSON.stringify({ name: "bench-engine", version: "1.0.0", type: "module", openclaw: { extensions: ["./index.js"] } }));
  fs.copyFileSync(path.join(import.meta.dirname, "engine.mjs"), path.join(env.BENCH_PLUGIN, "index.js"));
}
const connect = async () => {
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false)) break;
    if (i > 240) throw new Error("the Gateway did not start");
    await sleep(500);
  }
  await sleep(8_000);
  const { GatewayClient, startGatewayClientWhenEventLoopReady } = await import(pathToFileURL(path.join(repo, "dist/plugin-sdk/gateway-runtime.js")));
  let ready;
  const hello = new Promise((r) => (ready = r));
  const client = new GatewayClient({ url: `ws://127.0.0.1:${port}`, token: "throwaway-token", clientName: "gateway-client", mode: "backend", role: "operator", scopes: ["operator.admin", "operator.read", "operator.write"], onHelloOk: ready });
  await startGatewayClientWhenEventLoopReady(client, { clientOptions: {} });
  await hello;
  return client;
};
const readFork = () => {
  // What the fork stores itself, what it shares with the parent, and how long its active branch is.
  const db = new DatabaseSync(path.join(state, "agents/main/agent/openclaw-agent.sqlite"), { readOnly: true });
  const one = (sql) => db.prepare(sql).get();
  const { session_id: fork } = one("SELECT DISTINCT session_id FROM transcript_v2_ranges");
  const result = { shared: one(`SELECT sum(end_seq - first_seq) AS n FROM transcript_v2_ranges WHERE session_id = '${fork}'`).n, own: one(`SELECT count(*) AS n FROM transcript_events WHERE session_id = '${fork}'`).n, active: one(`SELECT active_event_count AS n FROM session_transcript_index_state WHERE session_id = '${fork}'`).n };
  db.close();
  return result;
};
if (!fs.existsSync(base)) {
  // The import into SQLite is done once for each case; every run starts from a copy.
  fs.mkdirSync(state, { recursive: true });
  fs.writeFileSync(env.OPENCLAW_CONFIG_PATH, JSON.stringify(config));
  seed(state);
  const doctor = spawnSync(process.execPath, [cli, "doctor", "--fix", "--non-interactive"], { env, encoding: "utf8" });
  if (doctor.status !== 0) throw new Error(doctor.stdout + doctor.stderr);
  if (name === "fork") {
    // The fork itself is made by a Gateway, once. The runs then start a new Gateway on a copy.
    const first = spawn(process.execPath, [cli, "gateway", "run", "--port", String(port)], { env, stdio: "ignore", detached: true });
    try {
      const client = await connect();
      const forked = await client.request("sessions.fork", { sessionKey: "agent:main:long", entryId: "forkpoint" }, { timeoutMs: 60_000 });
      fs.writeFileSync(path.join(state, "fork-key"), forked.sessionKey);
      await sleep(3_000);
    } finally {
      first.kill("SIGTERM");
      await Promise.race([new Promise((r) => first.on("exit", r)), sleep(15_000)]);
      try { process.kill(-first.pid, "SIGKILL"); } catch {}
    }
  }
  fs.cpSync(state, base, { recursive: true });
} else {
  fs.cpSync(base, state, { recursive: true });
}
fs.writeFileSync(env.OPENCLAW_CONFIG_PATH, JSON.stringify(config));

const asked = [];
const stub = http.createServer(async (req, res) => {
  const at = Date.now();
  const chunks = [];
  for await (const c of req) chunks.push(c);
  asked.push({ at, messages: JSON.parse(Buffer.concat(chunks)).messages });
  res.writeHead(200, { "content-type": "text/event-stream" });
  const chunk = (delta, finish_reason) => res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 1, model: "stub", choices: [{ index: 0, delta, finish_reason }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })}\n\n`);
  chunk({ role: "assistant", content: "the answer" }, null);
  chunk({}, "stop");
  res.end("data: [DONE]\n\n");
});
await new Promise((r) => stub.listen(port + 1, "127.0.0.1", r));

const reads = [];
const maintained = [];
const warnings = [];
const profileDir = process.env.PROFILE_DIR;
const profile = profileDir ? ["--cpu-prof", `--cpu-prof-dir=${profileDir}`, "--import", pathToFileURL(path.join(import.meta.dirname, "worker-profile.mjs")).href] : [];
if (profileDir) {
  fs.mkdirSync(profileDir, { recursive: true });
  env.BENCH_WORKER_PROFILE_DIR = profileDir;
}
const gateway = spawn(process.execPath, [...profile, cli, "gateway", "run", "--port", String(port)], { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
const log = fs.createWriteStream(path.join(run, "gateway.log"));
gateway.stdout.pipe(log);
let rest = "";
gateway.stderr.on("data", (d) => {
  log.write(d);
  const lines = (rest + d).split("\n");
  rest = lines.pop();
  for (const line of lines) {
    const m = /BENCH (\{.*\})/.exec(line);
    if (m) reads.push(JSON.parse(m[1]));
    const e = /ENGINE (\{.*\})/.exec(line);
    if (e) maintained.push(JSON.parse(e[1]));
    if (/maintain failed|failed before reply|MOVED/.test(line)) warnings.push(line.replace(/\x1b\[\d+m/g, "").replace(/^\S+ /, ""));
  }
});
try {
  const client = await connect();
  const sessionKey = name === "fork" ? fs.readFileSync(path.join(state, "fork-key"), "utf8") : "agent:main:long";
  const fork = name === "fork" ? readFork() : undefined;
  const load = os.loadavg()[0];
  const turns = [];
  for (let i = 0; i < TURNS; i++) {
    const from = Date.now();
    const seen = asked.length;
    const { runId } = process.env.SEND === "agent"
      ? await client.request("agent", { sessionKey, message: `turn ${i}`, deliver: false, idempotencyKey: `t${i}-${from}` }, { timeoutMs: 60_000 })
      : await client.request("chat.send", { sessionKey, message: `turn ${i}`, deliver: false, idempotencyKey: `t${i}-${from}` }, { timeoutMs: 60_000 });
    const done = await client.request("agent.wait", { runId, timeoutMs: 60_000 }, { timeoutMs: 65_000 }).catch((e) => ({ status: `no answer: ${e.message}` }));
    const to = Date.now();
    await sleep(Number(process.env.PAUSE ?? 1_000));
    // A new fork also asks the model for a title. Only the request of the reply holds the summary.
    const request = name === "fork" ? asked.slice(seen).find((a) => JSON.stringify(a.messages).includes("summary of the old work")) : asked[seen];
    const text = JSON.stringify(request?.messages) ?? "";
    turns.push({
      status: done.status,
      toModelMs: request && request.at - from,
      messages: request?.messages.length ?? 0,
      ...(name.startsWith("rewrite") || name.startsWith("branch") || name === "pending" || name === "fork" || name.startsWith("compact") ? { followUp: text.includes(`turn ${i}`), keptMessage: text.includes(name === "compact-reply" ? "FIRST KEPT question" : "FIRST KEPT answer"), summary: text.includes("summary of the old work"), ...(name === "pending" ? { result: text.includes("STORED RESULT") } : {}) } : {}),
      ...(name === "label" ? { interrupted: text.split("INTERRUPTED question").length - 1, repaired: /\w+ orphaned user message[^"\\]*/.exec(fs.readFileSync(path.join(run, "gateway.log"), "utf8"))?.[0] } : {}),
      ...(name === "order" ? { keptByLast: text.includes("KEPT-BY-LAST answer"), keptByBoth: text.includes("KEPT-BY-BOTH answer"), summary: /summary (last|first)/.exec(text)?.[0] } : {}),
      reads: reads.filter((r) => r.at >= from && r.at <= to).map(({ at: _, ...r }) => r),
    });
    if (done.status !== "ok") break;
  }
  const strip = (m) => JSON.stringify(m).replaceAll(run, "RUN").replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?Z?|\d\d:\d\d(:\d\d)?/g, "T");
  fs.appendFileSync(path.join(work, "requests.jsonl"), JSON.stringify({ name, arm, requests: asked.map((a) => a.messages.map(strip)) }) + "\n");
  let stored;
  if (name.startsWith("rewrite") || name.startsWith("branch")) {
    // Open the saved chat again and list what its active branch holds at the edge of the kept part.
    const { SessionManager } = await import(pathToFileURL(path.join(repo, "dist/plugin-sdk/agent-sessions.js")));
    Object.assign(process.env, { OPENCLAW_STATE_DIR: state, OPENCLAW_CONFIG_PATH: env.OPENCLAW_CONFIG_PATH });
    const { sessions } = await client.request("sessions.list", {});
    const { sessionId } = sessions.find((s) => s.key === "agent:main:long");
    const target = { agentId: "main", sessionId, sessionKey: "agent:main:long", storePath: path.join(state, "agents/main/sessions/sessions.json") };
    const branch = (await SessionManager.openAsync(target, run)).getBranch();
    const text = (e) => (typeof e.message.content === "string" ? e.message.content : e.message.content.map((c) => c.text ?? c.type).join(" "));
    const texts = branch.filter((e) => e.type === "message").map(text);
    const edge = texts.findIndex((t) => t.startsWith("FIRST KEPT question"));
    stored = { branchMessages: texts.length, edge: texts.slice(edge - 3, edge + 2).map((t) => t.slice(0, 40)), sent: texts.filter((t) => /turn \d$/.test(t)).map((t) => t.slice(-6)), end: texts.slice(-8).map((t) => t.slice(-24)) };
  }
  let modelSnapshots;
  if (name === "reply") {
    const db = new DatabaseSync(path.join(state, "agents/main/agent/openclaw-agent.sqlite"), { readOnly: true });
    modelSnapshots = db.prepare("SELECT count(*) AS n FROM transcript_event_identities i JOIN transcript_events e USING (session_id, seq) WHERE i.event_type = 'custom' AND e.event_json LIKE '%\"model-snapshot\"%'").get().n;
    db.close();
  }
  console.log(JSON.stringify({ case: name, arm, load: +load.toFixed(2), ...(fork ? { fork } : {}), turns, ...(name === "reply" ? { modelSnapshots } : {}), ...(stored ? { maintained, warnings, stored } : {}) }));
} finally {
  if (profileDir) {
    fs.writeFileSync(path.join(profileDir, "stop"), "");
    await sleep(3_000);
  }
  try { process.kill(gateway.pid, "SIGTERM"); } catch {}
  await Promise.race([new Promise((r) => gateway.on("exit", r)), sleep(15_000)]);
  try { process.kill(-gateway.pid, "SIGKILL"); } catch {}
  stub.close();
}
process.exit(0);
