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
      async maintain({ runtimeContext }) {
        if (calls++ !== Number(process.env.BENCH_REWRITE_AT ?? 0) || !runtimeContext?.rewriteTranscriptEntries) return { changed: false, bytesFreed: 0, rewrittenEntries: 0 };
        const message = {
          role: "assistant", api: "openclaw-transcript", provider: "openclaw", model: "automation-result", stopReason: "stop", timestamp: 1,
          usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
          excludeFromContext: true, openclawModelPlacement: "pending", content: [{ type: "text", text: "SHORTER RESULT" }],
        };
        const result = await runtimeContext.rewriteTranscriptEntries({ replacements: [{ entryId: "result", message }] });
        process.stderr.write(`ENGINE ${JSON.stringify(result)}\n`);
        return result;
      },
    }));
  },
};
