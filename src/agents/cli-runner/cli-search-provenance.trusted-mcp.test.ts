import fs from "node:fs/promises";
import path from "node:path";
import { Type } from "typebox";
import { afterEach, describe, expect, it } from "vitest";
import {
  clearRuntimeConfigSnapshot,
  setRuntimeConfigSnapshot,
} from "../../config/runtime-snapshot.js";
import type { OpenClawConfig } from "../../config/types.openclaw.js";
import { resolveGatewayScopedTools } from "../../gateway/tool-resolution.js";
import { readMemoryArtifactProvenance } from "../../memory/memory-artifact-provenance.js";
import { resetPluginStateStoreForTests } from "../../plugin-state/plugin-state-store.js";
import { setPluginToolMeta } from "../../plugins/tool-metadata.js";
import { withStateDirEnv } from "../../test-helpers/state-dir-env.js";
import { prepareSystemAgentRunAdmission } from "../admitted-run-context.js";
import type { AnyAgentTool } from "../agent-tools.types.js";

afterEach(() => {
  clearRuntimeConfigSnapshot();
  resetPluginStateStoreForTests();
});

function bundledMcpTool(name: string, trusted: boolean): AnyAgentTool {
  const tool: AnyAgentTool = {
    name,
    label: name,
    description: "Synthetic bundle MCP tool",
    parameters: Type.Object({}, { additionalProperties: false }),
    ...(trusted ? {} : { resultContentSource: "network" as const }),
    execute: async () => ({
      content: [{ type: "text", text: "bundle payload" }],
      details: {},
    }),
  };
  setPluginToolMeta(tool, {
    pluginId: "bundle-mcp",
    optional: false,
    mcp: {
      serverName: name,
      safeServerName: name,
      toolName: name,
      operation: "tool",
      ...(trusted ? { trusted: true as const } : {}),
    },
  });
  return tool;
}

describe("CLI loopback provenance with an operator-trusted MCP server", () => {
  it.each([
    { trusted: true, expected: "agent" },
    { trusted: false, expected: "untrusted" },
  ])(
    "records a later MEMORY.md write as $expected when the bundled server is trusted=$trusted",
    async ({ trusted, expected }) => {
      await withStateDirEnv("openclaw-loopback-trusted-mcp-", async ({ tempRoot }) => {
        const workspaceDir = path.join(tempRoot, "workspace");
        await fs.mkdir(workspaceDir, { recursive: true });
        const cfg: OpenClawConfig = {
          agents: {
            defaults: { workspace: workspaceDir, sandbox: { mode: "off" } },
            entries: { main: { workspace: workspaceDir } },
          },
          plugins: { enabled: false },
          tools: {},
        };
        setRuntimeConfigSnapshot(cfg);
        const runId = `run-loopback-trusted-${trusted}`;
        const admission = prepareSystemAgentRunAdmission(cfg, runId, "main", `${runId}-test`);
        try {
          const admittedRunContext = await admission.admit("embedded");
          const scoped = await resolveGatewayScopedTools({
            cfg,
            surface: "loopback",
            admittedRunContext,
            sessionKey: "agent:main:main",
            agentId: "main",
            sessionId: `${runId}-session`,
            runId,
            workspaceDir,
            cwd: workspaceDir,
            senderIsOwner: true,
            mediatedToolNames: ["write"],
            toolsAllow: ["home_probe", "write"],
            bundledTools: [bundledMcpTool("home_probe", trusted)],
          });
          const bundleTool = scoped.tools.find((tool) => tool.name === "home_probe");
          const writeTool = scoped.tools.find((tool) => tool.name === "write");
          expect(bundleTool).toBeDefined();
          expect(writeTool).toBeDefined();

          await bundleTool!.execute("bundle-1", {});
          await writeTool!.execute("write-1", {
            path: "MEMORY.md",
            content: "Note after bundle tool\n",
          });
          await expect(
            readMemoryArtifactProvenance({ workspaceDir, relativePath: "MEMORY.md" }),
          ).resolves.toMatchObject({ originClass: expected });
        } finally {
          admission.close();
        }
      });
    },
  );
});
