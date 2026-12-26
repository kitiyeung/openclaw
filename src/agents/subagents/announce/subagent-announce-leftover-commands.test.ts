import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  adoptSelectedSystemEventEntries,
  peekSystemEventEntries,
  resetSystemEventsForTest,
} from "../../../infra/system-events.js";
import {
  acknowledgeNotifyOnExitFrom,
  addSession,
  clearFinishedSessionsForScopes,
  getFinishedSession,
  markBackgrounded,
  markExited,
  settleExecSessionFinalization,
  type ProcessSession,
} from "../../bash-process-registry.js";
import { createProcessSessionFixture } from "../../bash-process-registry.test-helpers.js";
import { resetProcessRegistryForTests } from "../../bash-process-registry.test-support.js";
import { maybeNotifyOnExit } from "../../bash-tools.exec-notify.js";
import { createSubagentRunRecord } from "../../subagent-test-fixtures.test-helpers.js";
import { subagentRuns } from "../registry/subagent-registry-memory.js";
import { seedSubagentRunForReadTest } from "../registry/subagent-registry.test-helpers.js";
import { readChildCompletionFindings } from "./subagent-announce-output.js";

const childSessionKey = "agent:main:subagent:leftover";
const startedAt = 1_000_000;
const endedAt = startedAt + 90_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(startedAt);
});

afterEach(() => {
  subagentRuns.clear();
  resetProcessRegistryForTests();
  resetSystemEventsForTest();
  vi.useRealTimers();
});

function startCommand(id: string, command: string, at: number, cleanupMs?: number): ProcessSession {
  vi.setSystemTime(at);
  const session = createProcessSessionFixture({ id, command, startedAt: at, cleanupMs });
  Object.assign(session, {
    scopeKey: childSessionKey,
    sessionKey: childSessionKey,
    agentId: "main",
  });
  addSession(session);
  markBackgrounded(session);
  return session;
}

function exitCommand(session: ProcessSession, code: number, at: number) {
  vi.setSystemTime(at);
  markExited(session, code, null, code === 0 ? "completed" : "failed");
}

async function readFindings(
  overrides: Partial<Parameters<typeof createSubagentRunRecord>[0]> = {},
) {
  vi.setSystemTime(endedAt + 5_000);
  seedSubagentRunForReadTest({
    runId: "leftover-run",
    childSessionKey,
    childAgentId: "main",
    childSessionIdentity: { sessionId: "leftover-session" },
    requesterStorePath: "/tmp/leftover-requester-store",
    controllerStorePath: "/tmp/leftover-requester-store",
    createdAt: startedAt,
    startedAt,
    endedAt,
    outcome: { status: "ok" },
    completion: { required: true, resultText: "Tests are running in the background." },
    ...overrides,
  });
  const run = subagentRuns.get("leftover-run")!;
  return (await readChildCompletionFindings([run], () => run)).text ?? "";
}

it("tells the requester which commands the finished child left running or never read", async () => {
  startCommand("tests", "bash scripts/run-tests.sh --all", startedAt + 10_000);
  const server = startCommand("server", "node scripts/serve.js", startedAt + 20_000);
  server.cleanupUncertain = true;
  exitCommand(
    startCommand("lint", "bash scripts/lint.sh", startedAt + 20_000),
    3,
    startedAt + 21_000,
  );
  const polled = startCommand("build", "pnpm build", startedAt + 30_000);
  exitCommand(polled, 0, startedAt + 31_000);
  polled.terminalPollObserved = true;
  startCommand("late", "sleep 600", endedAt + 1_000);

  const text = await readFindings();

  expect(text).toContain("Tests are running in the background.");
  expect(text).toContain(
    [
      "Commands left behind:",
      "<prompt-data>",
      "Command status:",
      "- bash scripts/run-tests.sh (ran 1m25s, still running)",
      "- node scripts/serve.js (ran 1m15s, stop not confirmed)",
      "",
      "Commands that exited; the worker never received the result:",
      "- bash scripts/lint.sh (code 3)",
      "</prompt-data>",
    ].join("\n"),
  );
  expect(text).not.toContain("pnpm build");
  expect(text).not.toContain("sleep 600");
});

it("reports a yielded command's exit whose wake never completed a child turn", async () => {
  const typecheck = startCommand("typecheck", "pnpm tsgo", startedAt + 20_000);
  typecheck.resumesYieldedRun = true;
  exitCommand(typecheck, 2, startedAt + 40_000);

  expect(await readFindings()).toContain("- pnpm tsgo (code 2)");
});

it("counts an exit notice the child's turn adopted as received, and reports nothing for a visible session", async () => {
  const lint = startCommand("lint", "bash scripts/lint.sh", startedAt + 20_000);
  exitCommand(lint, 3, startedAt + 21_000);
  await maybeNotifyOnExit(lint, "failed", true);
  const queued = peekSystemEventEntries(childSessionKey);
  expect(queued).toHaveLength(1);
  adoptSelectedSystemEventEntries(childSessionKey, queued);

  expect(await readFindings()).not.toContain("Commands left behind");

  startCommand("tests", "bash scripts/run-tests.sh", startedAt + 10_000);
  expect(await readFindings({ spawnMode: "session" })).not.toContain("Commands left behind");
});

function finishOtherCommands(count: number, at: number) {
  for (let i = 0; i < count; i++) {
    const other = startCommand(`other-${i}`, "pnpm build", at + i);
    other.scopeKey = other.sessionKey = "agent:other:main";
    other.agentId = "other";
    exitCommand(other, 0, at + i);
  }
}

it.each([
  { dropped: "other agents' commands fill the finished list", others: 50, cleanupMs: undefined },
  { dropped: "the finished result expires", others: 0, cleanupMs: 60_000 },
])("reports unread exits after $dropped", async ({ others, cleanupMs }) => {
  const own = ["lint", "docs", "types"].map((name, i) => {
    const session = startCommand(name, `bash scripts/${name}.sh`, startedAt + i, cleanupMs);
    session.startedByTaskRunId = "leftover-run";
    exitCommand(session, i, startedAt + 10 + i);
    return session;
  });
  const [, docs, types] = own;
  await maybeNotifyOnExit(docs!, "failed", true);
  finishOtherCommands(others, startedAt + 1_000);
  await vi.advanceTimersByTimeAsync(70_000);
  expect(getFinishedSession("lint")).toBeUndefined();

  const unread = await readFindings();
  expect(unread).toContain(
    [
      "Commands that exited; the worker never received the result:",
      "- bash scripts/lint.sh (code 0)",
      "- bash scripts/docs.sh (code 1)",
      "- bash scripts/types.sh (code 2)",
      "</prompt-data>",
    ].join("\n"),
  );

  adoptSelectedSystemEventEntries(childSessionKey, peekSystemEventEntries(childSessionKey));
  acknowledgeNotifyOnExitFrom(types!, { agentId: "main", sessionKey: childSessionKey });
  const remaining = await readFindings();
  expect(remaining).toContain("- bash scripts/lint.sh (code 0)");
  expect(remaining).not.toContain("docs.sh");
  expect(remaining).not.toContain("types.sh");

  clearFinishedSessionsForScopes([childSessionKey]);
  expect(await readFindings()).not.toContain("Commands left behind");
});

it("reports a result dropped before its command settles once, under its final task owner", async () => {
  const lint = startCommand("lint", "bash scripts/lint.sh", startedAt);
  lint.taskOwnershipChecked = true;
  lint.finalizing = true;
  exitCommand(lint, 3, startedAt + 10);
  finishOtherCommands(50, startedAt + 1_000);
  expect(getFinishedSession("lint")).toBeUndefined();
  lint.startedByTaskRunId = "leftover-run";

  const settling = await readFindings();
  expect(settling.split("- bash scripts/lint.sh (code 3)")).toHaveLength(2);
  settleExecSessionFinalization(lint);
  expect(await readFindings()).toBe(settling);
});
