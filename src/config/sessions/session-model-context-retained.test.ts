import { expectDefined } from "@openclaw/normalization-core";
import { describe, expect, it } from "vitest";
import {
  assistantText,
  withSessionState,
} from "../../agents/sessions/session-manager-fixtures.test-support.js";
import { SessionManager } from "../../agents/sessions/session-manager.js";

describe.each(["compaction", "reset"] as const)("retained context after a %s", (boundary) => {
  it("matches the full context without the archived rows, also through a completed turn", async () => {
    await withSessionState(`retained-${boundary}`, async ({ scope }) => {
      const manager = await SessionManager.openAsync(scope);
      const user = (content: string) =>
        manager.appendMessageAsync({ role: "user", content, timestamp: 1 });
      const archivedIds = [
        await user("Archived question"),
        await manager.appendMessageAsync(assistantText("Archived answer")),
      ];
      await manager.appendCustomEntryAsync("test.marker", { kept: true });
      const keptId = expectDefined(await user("Kept question"), "kept entry");
      if (boundary === "compaction") {
        await manager.appendCompactionAsync("Summary", keptId, 100);
      } else {
        await manager.appendResetBoundaryAsync("new", keptId);
      }
      await user("New question");
      const anchored = expectDefined(
        await manager.appendMessageWithTranscriptAnchorAsync(assistantText("New answer")),
        "anchor",
      );
      await manager.appendCustomEntryAsync("test.after-turn", {});

      for (const through of [undefined, anchored.anchor]) {
        const full = await SessionManager.openModelContextAsync(scope, { through });
        const retained = await SessionManager.openModelContextAsync(scope, {
          through,
          forkRead: "retained",
        });
        expect(retained.buildSessionContext()).toEqual(full.buildSessionContext());
        const ids = (view: SessionManager) => view.getEntries().map((entry) => entry.id);
        expect(ids(full)).toEqual(expect.arrayContaining(archivedIds));
        expect(ids(retained).filter((id) => archivedIds.includes(id))).toEqual([]);
        expect(JSON.stringify(retained.getEntries())).toContain("test.marker");
      }
    });
  });
});

it("reads the full history when no reply follows the boundary", async () => {
  await withSessionState("retained-no-reply", async ({ scope }) => {
    const manager = await SessionManager.openAsync(scope);
    await manager.appendMessageAsync({ role: "user", content: "Archived question", timestamp: 1 });
    await manager.appendMessageAsync(assistantText("Archived answer"));
    await manager.appendResetBoundaryAsync("new");
    const full = await SessionManager.openModelContextAsync(scope);
    const retained = await SessionManager.openModelContextAsync(scope, { forkRead: "retained" });
    expect(retained.getEntries()).toEqual(full.getEntries());
  });
});
