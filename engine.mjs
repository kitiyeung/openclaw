// A small context engine. Its foreground maintenance rewrites the stored background result once.
let calls = 0;
export default {
  id: "bench-engine",
  name: "bench-engine",
  register(api) {
    api.registerContextEngine("bench-engine", () => ({
      info: {
        id: "bench-engine",
        name: "bench-engine",
        version: "1.0.0",
        acceptedHostParams: ["sessionKey", "runtimeContext"],
        transcriptSemantics: { currentTurnFence: "before-current-turn-entry-v1", turnAdvancementIdempotency: "atomic-idempotent-v1" },
      },
      async commitTurn() {
        return { status: "committed" };
      },
      async ingest() {
        return { ingested: true };
      },
      async assemble({ messages }) {
        return { messages, estimatedTokens: 1_000 };
      },
      async compact() {
        return { ok: true, compacted: false };
      },
      async maintain({ runtimeContext, sessionTarget }) {
        process.stderr.write(`MAINTAIN ${JSON.stringify({ call: calls, canRewrite: !!runtimeContext?.rewriteTranscriptEntries })}\n`);
        if (calls++ !== Number(process.env.BENCH_REWRITE_AT ?? 0) || !runtimeContext?.rewriteTranscriptEntries) return { changed: false, bytesFreed: 0, rewrittenEntries: 0 };
        if (process.env.BENCH_MOVE_TO) {
          // Another writer: a second session on the same saved chat selects an earlier entry and saves that.
          const { SessionManager } = await import(process.env.BENCH_SDK);
          const other = await SessionManager.openAsync(sessionTarget ?? runtimeContext.sessionTarget);
          await other.branchAsync(process.env.BENCH_MOVE_TO);
          await other.appendLeafControlAsync({ targetId: process.env.BENCH_MOVE_TO, appendParentId: process.env.BENCH_MOVE_TO });
          process.stderr.write(`x MOVED the saved chat to ${process.env.BENCH_MOVE_TO}\n`);
        }
        const message = {
          role: "assistant", api: "openclaw-transcript", provider: "openclaw", model: "automation-result", stopReason: "stop", timestamp: 1,
          usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
          excludeFromContext: true, openclawModelPlacement: "pending", content: [{ type: "text", text: "SHORTER RESULT" }],
        };
        const rewrite = runtimeContext.rewriteTranscriptEntries({ replacements: [{ entryId: "result", message }] });
        const result = await rewrite.catch(async (error) => {
          if (process.env.BENCH_MOVE_TO) {
            // What is saved right after the refusal.
            const { SessionManager } = await import(process.env.BENCH_SDK);
            const saved = await SessionManager.openAsync(sessionTarget ?? runtimeContext.sessionTarget);
            const rewritten = saved.getEntries().filter((entry) => JSON.stringify(entry).includes("SHORTER RESULT")).length;
            process.stderr.write(`x MOVED chat after the refusal: saved leaf ${saved.getLeafId()}, rewritten entries ${rewritten}\n`);
          }
          throw error;
        });
        process.stderr.write(`ENGINE ${JSON.stringify(result)}\n`);
        return result;
      },
    }));
  },
};
