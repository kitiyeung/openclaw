// Reads before each reply in a long chat, through a real Gateway and a scripted model.
// Usage: node bench.mjs <OpenClaw checkout with a build> <work dir> <case> <arm> <port>
//   case: reset | none | order     arm: baseline | previous | candidate
// Prepare once: git apply bench.patch && pnpm openclaw --version
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [repo, work, name, arm, portText] = process.argv.slice(2);
const port = Number(portText);
const TURNS = name === "reset" ? 5 : 3;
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
    add({ type: "message", message: { role: "toolResult", toolCallId: `c${i}`, toolName: "read", isError: false, timestamp: at, content: [{ type: "text", text: "ok " + "word ".repeat(name === "none" ? 4 : 400) }] } });
    add(answer(`answer ${i}`));
  };
  // "none" stays far below the limits of 10,000 entries and 16 MiB, so no automatic compaction starts.
  const old = name === "none" ? 700 : 6000;
  for (let i = 0; i < old; i++) turn(i);
  if (name === "reset") add({ type: "reset", reason: "reset" });
  if (name !== "order") {
    for (let i = old; i < old + 140; i++) turn(i);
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
Object.assign(env, { HOME: path.join(run, "home"), OPENCLAW_STATE_DIR: state, OPENCLAW_CONFIG_PATH: path.join(state, "openclaw.json"), OPENCLAW_GATEWAY_TOKEN: "throwaway-token" });
if (arm === "baseline") env.BENCH_BASELINE = "1";
if (arm === "previous") env.BENCH_PREVIOUS_HEAD = "1";
const config = {
  gateway: { mode: "local", port, auth: { mode: "token", token: "throwaway-token" } },
  models: { mode: "merge", providers: { stub: { baseUrl: `http://127.0.0.1:${port + 1}/v1`, apiKey: "stub", api: "openai-completions", models: [{ id: "stub", name: "stub", input: ["text"], contextWindow: 1_000_000 }] } } },
  agents: { defaults: { workspace: path.join(run, "ws"), model: { primary: "stub/stub" } } },
};
const cli = path.join(repo, "openclaw.mjs");
const base = path.join(work, `base-${name}`);
fs.rmSync(run, { recursive: true, force: true });
fs.mkdirSync(env.HOME, { recursive: true });
fs.mkdirSync(path.join(run, "ws"));
if (!fs.existsSync(base)) {
  // The import into SQLite is done once for each case; every run starts from a copy.
  fs.mkdirSync(state, { recursive: true });
  fs.writeFileSync(env.OPENCLAW_CONFIG_PATH, JSON.stringify(config));
  seed(state);
  const doctor = spawnSync(process.execPath, [cli, "doctor", "--fix", "--non-interactive"], { env, encoding: "utf8" });
  if (doctor.status !== 0) throw new Error(doctor.stdout + doctor.stderr);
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
const profile = process.env.PROFILE_DIR ? ["--cpu-prof", `--cpu-prof-dir=${process.env.PROFILE_DIR}`] : [];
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
  }
});
try {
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
  const load = os.loadavg()[0];
  const turns = [];
  for (let i = 0; i < TURNS; i++) {
    const from = Date.now();
    const seen = asked.length;
    const { runId } = await client.request("chat.send", { sessionKey: "agent:main:long", message: `turn ${i}`, deliver: false, idempotencyKey: `t${i}-${from}` }, { timeoutMs: 60_000 });
    const done = await client.request("agent.wait", { runId, timeoutMs: 60_000 }, { timeoutMs: 65_000 });
    const to = Date.now();
    await sleep(1_000);
    const request = asked[seen];
    const text = JSON.stringify(request?.messages);
    turns.push({
      status: done.status,
      toModelMs: request && request.at - from,
      messages: request?.messages.length,
      ...(name === "order" ? { keptByLast: text.includes("KEPT-BY-LAST answer"), keptByBoth: text.includes("KEPT-BY-BOTH answer"), summary: /summary (last|first)/.exec(text)?.[0] } : {}),
      reads: reads.filter((r) => r.at >= from && r.at <= to).map(({ at: _, ...r }) => r),
    });
  }
  const strip = (m) => JSON.stringify(m).replaceAll(run, "RUN").replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?Z?|\d\d:\d\d(:\d\d)?/g, "T");
  fs.appendFileSync(path.join(work, "requests.jsonl"), JSON.stringify({ name, arm, requests: asked.map((a) => a.messages.map(strip)) }) + "\n");
  console.log(JSON.stringify({ case: name, arm, load: +load.toFixed(2), turns }));
} finally {
  try { process.kill(gateway.pid, "SIGTERM"); } catch {}
  await Promise.race([new Promise((r) => gateway.on("exit", r)), sleep(15_000)]);
  try { process.kill(-gateway.pid, "SIGKILL"); } catch {}
  stub.close();
}
process.exit(0);
