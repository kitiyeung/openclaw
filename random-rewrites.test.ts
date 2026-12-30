import path from "node:path";
import { expect, it } from "vitest";
import { CURRENT_SESSION_VERSION, SessionManager } from "../../agents/sessions/session-manager.js";
import { rewriteTranscriptEntriesInSessionManager } from "../../agents/embedded-agent-runner/transcript-rewrite.js";
import { withOpenClawTestState } from "../../test-utils/openclaw-test-state.js";
import { captureRuntimeConfigAsyncReader } from "../io.runtime.js";
import { upsertSessionEntryCore } from "./session-accessor.js";
import { withTranscriptWriteSequence } from "./session-accessor.sqlite-transcript-write.js";
import { waitForSessionTranscriptProjection as waitProjection } from "./session-transcript-reconcile.js";

const N = Number(process.env.FUZZ_N ?? 220);
const SEED = Number(process.env.FUZZ_SEED ?? 3);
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
      if (shuffle) continue;
      const maxEvents = 2 + pick(path_.length);
      const text = (m: any) => typeof m.content === "string" ? m.content : m.content?.[0]?.text;
      const choice = path_.map(() => [rnd(), rnd()]); const mode = rnd();
      let runs = 0;
      const run = async (omit: boolean) => {
        const n = runs++;
        const sc = { ...scope, sessionId: `${scope.sessionId}${omit}${n}`, sessionKey: `${scope.sessionKey}${omit}${n}` };
        await upsertSessionEntryCore(sc, { sessionId: sc.sessionId, updatedAt: 1 });
        await withTranscriptWriteSequence(sc, (w) => w.replaceEvents([{ ...events[0], id: sc.sessionId }, ...JSON.parse(JSON.stringify(events.slice(1)))] as never));
        await waitProjection(sc);
        const full = (await SessionManager.openAsync(sc, "/tmp")).getBranch();
        const view = await SessionManager.openAsync(sc, "/tmp", { maxBytes: 65_536, maxEvents, ...(omit ? { omitReplacedMessages: true } : {}) } as never);
        return { sc, full, view };
      };
      try {
        const a = await run(false), b = await run(true);
        const msgs = b.full.map((e, k) => [e, k] as const).filter(([e]) => e.type === "message") as any[];
        const inView = new Set(a.view.getBranch().map((e) => e.id));
        const at = msgs.filter(([, k]) => choice[k % choice.length]![0] < 0.4 && a.full[k]);
        const back = rnd() < 0.5; const bv = b.view.getBranch().filter((e) => e.type === "message"); const bi = bv.length ? b.full.findIndex((e) => e.id === bv[pick(bv.length)]!.id) : -1;
        const go = async (r: any, edit: boolean) => {
          if (back && bi >= 0) { await r.view.branchAsync(r.full[bi].id); if (r === b) r.whole = !(r.view as any).boundedContextIncomplete && (a.view as any).boundedContextIncomplete; if (r === b) (stats as any).back = ((stats as any).back ?? 0) + 1; }
          const reps = at.map(([, k]) => { const e = r.full[k]; const same = choice[k % choice.length]![1] < mode; return { entryId: e.id, message: same ? e.message : { ...e.message, content: typeof e.message.content === "string" ? `R${e.message.content}` : [{ type: "text", text: `R${text(e.message)}` }] } }; });
          if (edit) for (const [, k] of at) { const live: any = r.view.getEntry(r.full[k].id); if (live) live.message.content = "edited"; }
          const before = r.view.getEntries().length;
          const res = await rewriteTranscriptEntriesInSessionManager({ sessionManager: r.view, replacements: reps });
          void before;
          const after = (await SessionManager.openAsync(r.sc, "/tmp")).getBranch().map((e: any) => e.type === "message" ? text(e.message) : e.type);
          return { changed: res.changed, after, live: r.view.buildSessionContext().messages.map(text) };
        };
        if (!at.length) continue;
        const ra = await go(a, false), rb = await go(b, false);
        stats.total++; if (ra.changed) stats.omitted++; if ((b.full.length)) stats.truncated += at.some(([, k]) => !inView.has(a.full[k]!.id)) ? 1 : 0;
        if (back && rb.live.length > ra.live.length && JSON.stringify(rb.live.slice(-ra.live.length || rb.live.length)) === JSON.stringify(ra.live)) { (stats as any).more = ((stats as any).more ?? 0) + 1; rb.live = ra.live; }
        if ((b as any).whole) (stats as any).wholeLoaded = ((stats as any).wholeLoaded ?? 0) + 1;
        else if (JSON.stringify(ra) !== JSON.stringify(rb)) bad.push({ kind: "differs", shuffle, round, maxEvents, at: at.map(([e]: any) => text(e.message)).join(), a: JSON.stringify(ra), b: JSON.stringify(rb), rows: chat.map((e) => `${e.id}<${e.parentId}:${e.type}${e.firstKeptEntryId ? `>${e.firstKeptEntryId}` : ""}`).join(" ") });
        // Edits in memory, then a rewrite with the stored text: the same result as without the change.
        const flips = path_.map(() => rnd() < 0.5);
        const shown = new Set((await run(true)).view.getEntries().map((e) => e.id));
        const edited = async (omit: boolean) => {
          const c = await run(omit);
          const reps = c.full.filter((e) => e.type === "message").map((e: any) => ({ entryId: e.id, message: JSON.parse(JSON.stringify(e.message)) }));
          c.full.forEach((e: any, k: number) => { const live: any = flips[k % flips.length] && shown.has(e.id) && e.type === "message" ? c.view.getEntry(e.id) : undefined; if (live) live.message.content = "edited"; });
          const omitted = Boolean((c.view as any).replacedMessagesOmitted);
          await rewriteTranscriptEntriesInSessionManager({ sessionManager: c.view, replacements: reps });
          return { omitted, after: (await SessionManager.openAsync(c.sc, "/tmp")).getBranch().map((e: any) => e.type === "message" ? text(e.message) : e.type).join() };
        };
        const cw = await edited(false), co = await edited(true);
        if (co.omitted) { (stats as any).editedOmitted = ((stats as any).editedOmitted ?? 0) + 1;
          if (cw.after !== co.after) bad.push({ kind: "edited", shuffle, a: cw.after, b: co.after }); }
      } catch (error) { bad.push({ kind: `throw`, shuffle, error: String((error as Error).stack).slice(0, 900) }); }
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
