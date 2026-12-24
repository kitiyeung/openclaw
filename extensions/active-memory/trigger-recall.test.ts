import type { OpenClawConfig } from "openclaw/plugin-sdk/config-contracts";
import { describe, expect, it, vi } from "vitest";
import { resolveTriggerRecall } from "./trigger-recall.js";

const manager = vi.hoisted(() => ({
  search: vi.fn(async () => []),
  listTriggerCandidates: vi.fn(),
}));

vi.mock("openclaw/plugin-sdk/memory-host-search", () => ({
  getActiveMemoryProvider: vi.fn(),
  getActiveMemorySearchManager: vi.fn(async () => ({ manager })),
}));

describe("trigger recall lookup", () => {
  it("starts the search only after the candidate read, so one search worker serves both", async () => {
    let finishCandidates: (rows: never[]) => void = () => {};
    manager.listTriggerCandidates.mockReturnValue(
      new Promise<never[]>((resolve) => {
        finishCandidates = resolve;
      }),
    );
    const lookup = resolveTriggerRecall({
      cfg: {} as OpenClawConfig,
      agentId: "main",
      source: { kind: "legacy" },
      query: "green vegetables",
      message: "green vegetables",
    });
    await vi.waitFor(() => expect(manager.listTriggerCandidates).toHaveBeenCalledOnce());
    expect(manager.search).not.toHaveBeenCalled();
    finishCandidates([]);
    await expect(lookup).resolves.toEqual({ hasStrongHit: false, injectedCount: 0 });
    expect(manager.search).toHaveBeenCalledOnce();
  });
});
