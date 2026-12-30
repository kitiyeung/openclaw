import path from "node:path";
import { expect, it } from "vitest";
import { CURRENT_SESSION_VERSION, SessionManager } from "../../agents/sessions/session-manager.js";
import { withOpenClawTestState } from "../../test-utils/openclaw-test-state.js";
import { captureRuntimeConfigAsyncReader } from "../io.runtime.js";
import { upsertSessionEntryCore } from "./session-accessor.js";
import { withTranscriptWriteSequence } from "./session-accessor.sqlite-transcript-write.js";
import { waitForSessionTranscriptProjection as waitProjection } from "./session-transcript-reconcile.js";

const N = Number(process.env.FUZZ_N ?? 200);
const SEED = 9;
it("fuzz", { timeout: 600_000 }, async () => {
  let s = SEED * 7919 + 13;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff);
  const pick = (n: number) => Math.floor(rnd() * n);
  const stats = { total: 0, omitted: 0, outOfOrder: 0, truncated: 0 };
  const bad: unknown[] = [];
  await withOpenClawTestState({ label: "fuzz" }, async (state) => {
    await captureRuntimeConfigAsyncReader()();
    for (let round = 0; round < N; round++) {
      const scope = {
        agentId: "main", sessionId: `f${round}`, sessionKey: `agent:main:f${round}`,
        storePath: path.join(state.sessionsDir("main"), "sessions.json"),
      };
      await upsertSessionEntryCore(scope, { sessionId: scope.sessionId, updatedAt: 1 });
      const ts = "2026-08-30T00:00:00.000Z";
      const chat: any[] = []; // storage order
      const path_: string[] = []; // active path ids
      let parent: string | null = null;
      const len = 6 + pick(14);
      for (let i = 0; i < len; i++) {
        const id = `e${i}`;
        const r = rnd();
        const base = { id, parentId: parent, timestamp: ts, appendMode: "side" };
        let e: any;
        if (r < 0.3) e = { ...base, type: "message", message: { role: "user", content: `u${i}`, timestamp: i } };
        else if (r < 0.55) e = { ...base, type: "message", message: { role: "assistant", content: [{ type: "text", text: `a${i}` }], timestamp: i, api: "x", provider: rnd() < 0.2 ? "openclaw" : "p", model: "m", stopReason: "stop", usage: {} } };
        else if (r < 0.6) e = { ...base, type: "message", message: { role: "assistant", provider: "openclaw", model: "automation-result", content: [{ type: "text", text: `bg${i}` }], timestamp: i, excludeFromContext: true, openclawModelPlacement: "pending", usage: {} } };
        else if (r < 0.67) e = { ...base, type: "model_change", provider: "p", modelId: `m${i}` };
        else if (r < 0.71) e = { ...base, type: "thinking_level_change", thinkingLevel: "low" };
        else if (r < 0.79) e = { ...base, type: "custom", customType: rnd() < 0.4 ? "openclaw.system-prompt" : rnd() < 0.5 ? "openclaw.cache-ttl" : "plugin", data: { timestamp: i } };
        else if (r < 0.81 && path_.length) e = { ...base, type: "label", targetId: path_[pick(path_.length)], label: `l${i}` };
        else if (r < 0.82) e = { ...base, type: "session_info", name: `n${i}` };
        else if (r < 0.85) e = { ...base, type: "custom_message", customType: "x", content: `cm${i}`, display: true };
        else if (r < 0.88) e = { ...base, type: "branch_summary", fromId: parent ?? "root", summary: `bs${i}` };
        else if (path_.length) e = { ...base, type: rnd() < 0.6 ? "compaction" : "reset", ...(rnd() < 0.8 ? { firstKeptEntryId: rnd() < 0.1 ? id : path_[Math.max(0, path_.length - 1 - pick(4))] } : {}) };
        else e = { ...base, type: "message", message: { role: "user", content: `u${i}`, timestamp: i } };
        if (e.type === "compaction") Object.assign(e, { summary: `s${i}`, tokensBefore: 1, firstKeptEntryId: e.firstKeptEntryId ?? id });
        if (e.type === "reset") e.reason = "new";
        chat.push(e); path_.push(id); parent = id;
        // side row, or a leaf control whose id becomes the physical parent of the next row
        const q = rnd();
        if (q < 0.08) chat.push({ type: "message", id: `side${i}`, parentId: id, timestamp: ts, appendMode: "side", message: { role: "user", content: "side", timestamp: 1 } });
        else if (q < 0.18) {
          const lid = `leaf${i}`;
          chat.push({ type: "leaf", id: lid, parentId: id, targetId: id, appendParentId: id, timestamp: ts, appendMode: "side" });
          if (rnd() < 0.5) parent = lid;
        } else if (q < 0.25 && path_.length > 3) {
          // go back: rows after the target leave the active path
          const back = path_.length - 1 - pick(3);
          const target = path_[back]!;
          path_.length = back + 1;
          chat.push({ type: "leaf", id: `back${i}`, parentId: id, targetId: target, appendParentId: target, timestamp: ts, appendMode: "side" });
          parent = target;
        }
      }
      const shuffle = rnd() < 0.5;
      if (shuffle) for (let k = 0; k < 1 + pick(4); k++) {
        const a = pick(chat.length); const [row] = chat.splice(a, 1);
        chat.splice(Math.min(chat.length, Math.max(0, a + pick(5) - 2)), 0, row);
      }
      const end = path_.at(-1)!;
      const events = [{ type: "session", version: CURRENT_SESSION_VERSION, id: scope.sessionId, timestamp: ts }, ...chat,
        { type: "leaf", id: "end", parentId: end, targetId: end, appendParentId: end, timestamp: ts, appendMode: "side" }];
      try {
        await withTranscriptWriteSequence(scope, (writer) => writer.replaceEvents(events as never));
        await waitProjection(scope);
      } catch (error) { continue; }
      const byBytes = rnd() < 0.4;
      for (let maxEvents = 2; maxEvents <= path_.length + 1; maxEvents++) {
        const limits = byBytes ? { maxBytes: 300 + 170 * maxEvents, maxEvents: 100 } : { maxBytes: 65_536, maxEvents };
        let whole: SessionManager, read: SessionManager;
        try { whole = await SessionManager.openAsync(scope, "/tmp", limits); } catch { continue; }
        stats.total++;
        try {
          read = await SessionManager.openAsync(scope, "/tmp", { ...limits, omitReplacedMessages: true } as never);
          const w = whole.getBranch(), g = read.getBranch();
          const kept = new Set(g.map((e) => e.id));
          const loadedG = new Set(read.getEntries().map((e) => e.id)); { const lw = new Set(whole.getEntries().map((e) => e.id)); expect(read.getEntries().filter((e) => !lw.has(e.id)).map((e) => e.id)).toEqual([]); }
          const missing = whole.getEntries().filter((e) => !loadedG.has(e.id));
          expect(w.filter((e) => !kept.has(e.id) && loadedG.has(e.id))).toEqual([]);
          if ((whole as any).boundedHistoryTruncated) stats.truncated++;
          if (missing.length) stats.omitted++;
          if (shuffle) stats.outOfOrder++;
          const inW = new Set(w.map((e) => e.id)), loadedW = new Set(whole.getEntries().map((e) => e.id));
          const extra = g.filter((e) => !inW.has(e.id));
          if (extra.length) (stats as any).extra = ((stats as any).extra ?? 0) + 1;
          if (!extra.every((e) => loadedW.has(e.id) && (e.type !== "message" || (e.message as any).excludeFromContext))) throw Object.assign(new Error("extra"), { kind: "extra", actual: [read.getEntries().map((e) => e.id), g.map((e) => e.id), limits], expected: [whole.getEntries().map((e) => e.id), w.map((e) => e.id)] });
          expect(g.filter((e) => inW.has(e.id)).map((e) => e.id)).toEqual(w.filter((e) => kept.has(e.id)).map((e) => e.id));
          if (g.some((e) => e.type === "label")) (stats as any).labels = ((stats as any).labels ?? 0) + 1;
          for (const e of missing) { const k = `${e.type}`; (stats as any)[k] = ((stats as any)[k] ?? 0) + 1; }
          expect(missing.filter((e) => e.type !== "message" )).toEqual([]);
          if (byBytes && missing.length) (stats as any).bytesOmitted = ((stats as any).bytesOmitted ?? 0) + 1;
          if ((read as any).replacedMessagesOmitted && !missing.length) (stats as any).markedOnly = ((stats as any).markedOnly ?? 0) + 1;
          if (!(read as any).replacedMessagesOmitted && missing.length > 0) throw Object.assign(new Error("flag"), { kind: "flag", actual: [read.getEntries().map((e) => e.id), g.map((e) => e.id), limits], expected: [whole.getEntries().map((e) => e.id), w.map((e) => e.id)] });
          const real = (l: any[]) => l.findLast((e) => e.type === "message" && e.message.role === "assistant" && e.message.provider !== "openclaw")?.id;
          const bnd = w.findLast((e) => e.type === "compaction" || e.type === "reset")?.type;
          if (missing.length && bnd === "compaction") {
            (stats as any).compactionOmitted = ((stats as any).compactionOmitted ?? 0) + 1;
            if (real(w)) (stats as any).replyChecked = ((stats as any).replyChecked ?? 0) + 1;
            const m = (x: SessionManager) => JSON.stringify([x.buildSessionContext().model, x.buildSessionContext().thinkingLevel]);
            if (real(w) !== real(g) || m(read) !== m(whole)) throw Object.assign(new Error("reply"), { kind: "reply", actual: [real(g), m(read)], expected: [real(w), m(whole)] });
          }
          const strip = (m: SessionManager) => JSON.stringify({ ...m.buildSessionContext(), model: undefined, thinkingLevel: undefined });
          const cr = strip(read), cw = strip(whole);
          if (cr !== cw) throw Object.assign(new Error("context"), { kind: "context", actual: JSON.parse(cr), expected: JSON.parse(cw) });
          const pr = read.getHistoryGuardPressure(limits as never), pw = whole.getHistoryGuardPressure(limits as never);
          if (JSON.stringify(pr) !== JSON.stringify(pw)) throw Object.assign(new Error("pressure"), { kind: "pressure", actual: pr, expected: pw });
          expect(read.getLeafId()).toBe(whole.getLeafId());
        } catch (error) {
          bad.push({ kind: (error as any).kind, diff: JSON.stringify([(error as any).actual, (error as any).expected]).slice(0, 1500), round, maxEvents, shuffle, error: String((error as Error).message).slice(0, 900), rows: chat.map((e) => `${e.message?.excludeFromContext ? "BG" : ""}${e.id}<${e.parentId}:${e.type}${e.firstKeptEntryId ? `>${e.firstKeptEntryId}` : ""}`).join(" ") });
        }
      }
    }
  });
  console.log("FUZZ", JSON.stringify(stats), "bad", bad.length);
  const kinds: Record<string, number> = {};
  for (const b of bad as any[]) kinds[b.kind ?? b.error.slice(0, 60)] = (kinds[b.kind ?? b.error.slice(0, 60)] ?? 0) + 1;
  console.log("KINDS", JSON.stringify(kinds));
  const seen = new Set();
  for (const b of (bad as any[]).filter((b) => !seen.has(b.kind + b.shuffle) && seen.add(b.kind + b.shuffle))) console.log("BAD", JSON.stringify(b, null, 1));
  expect(bad.length).toBe(0);
});
