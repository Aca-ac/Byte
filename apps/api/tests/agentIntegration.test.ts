import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  AgentResultSchema,
  AgentTraceSchema,
  type AgentTool,
} from "@bod/shared";
import { createApp } from "../src/app";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
  setDeepSeekConfig,
} from "../src/config/runtimeConfigStore";
import { getVideoJob, resetVideoJobStore } from "../src/services/videoJobStore";

describe("configured agent HTTP integration", () => {
  it.each<AgentTool>([
    { name: "search_knowledge_cases", arguments: { query: "开头" } },
    {
      name: "call_seedance",
      arguments: { prompt: "雨后的城市街道", durationSeconds: 5 },
    },
  ])(
    "executes $name and returns its observation to the model",
    async (tool) => {
      const directory = await mkdtemp(join(tmpdir(), "bod-agent-config-"));
      vi.stubEnv("RUNTIME_CONFIG_DATA_DIR", directory);
      vi.stubEnv("EXPERIMENTAL_AGENT_ENABLED", "true");
      resetRuntimeConfig();
      resetVideoJobStore();
      const requests: {
        model: string;
        messages: { role: string; content: string }[];
      }[] = [];
      const provider = createServer(async (request, response) => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(Buffer.from(chunk));
        requests.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        const decision =
          requests.length === 1
            ? { type: "tool", ...tool, reason: "执行工具", evidence: [] }
            : {
                type: "finish",
                answer: "已根据工具结果完成决策",
                reason: "完成",
                evidence: [],
              };
        response.setHeader("content-type", "application/json");
        response.end(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(decision) } }],
          }),
        );
      });
      await new Promise<void>((resolve) =>
        provider.listen(0, "127.0.0.1", resolve),
      );
      const address = provider.address();
      if (!address || typeof address === "string")
        throw new Error("Missing provider port");
      setDeepSeekConfig({
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: "stub",
        model: "agent-integration-model",
      });
      const createTask = vi.fn(async () => {
        const now = new Date().toISOString();
        return {
          taskId: "agent-integration-task",
          status: "queued" as const,
          createdAt: now,
          updatedAt: now,
        };
      });
      const app = createApp({
        aiProvider: "mock",
        seedanceProvider: {
          name: "agent-integration-seedance",
          createTask,
          pollTask: async () => {
            const now = new Date().toISOString();
            return {
              taskId: "agent-integration-task",
              status: "queued" as const,
              createdAt: now,
              updatedAt: now,
            };
          },
        },
      });
      try {
        const base = await app.listen({ host: "127.0.0.1", port: 0 });
        const response = await fetch(`${base}/api/agent/run`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-user-id": "alice" },
          body: JSON.stringify({
            objective: "根据工具结果完成决策",
            allowVideoGeneration: tool.name === "call_seedance",
            maxPaidCalls: tool.name === "call_seedance" ? 1 : 0,
          }),
          signal: AbortSignal.timeout(5000),
        });
        expect(response.status).toBe(200);
        const result = AgentResultSchema.parse(await response.json());
        expect(result.status).toBe("completed");
        expect(result.trace).toHaveLength(1);
        expect(result.trace[0].decision).toEqual(tool);
        expect(requests).toHaveLength(2);
        expect(
          requests.every((entry) => entry.model === "agent-integration-model"),
        ).toBe(true);
        const nextContext = JSON.parse(requests[1].messages[1].content);
        expect(
          nextContext.observations.map((entry: unknown) =>
            AgentTraceSchema.parse(entry),
          ),
        ).toEqual(result.trace);
        if (result.trace[0].result.name === "search_knowledge_cases") {
          expect(result.trace[0].result.matches.length).toBeGreaterThan(0);
          expect(createTask).not.toHaveBeenCalled();
        } else if (result.trace[0].result.name === "call_seedance") {
          expect(createTask).toHaveBeenCalledTimes(1);
          expect(createTask).toHaveBeenCalledWith(
            expect.objectContaining(tool.arguments),
          );
          const jobId = result.trace[0].result.jobId;
          expect(getVideoJob(jobId, "alice")?.seedanceTaskId).toBe(
            "agent-integration-task",
          );
          expect(getVideoJob(jobId, "bob")).toBeUndefined();
          expect(nextContext.allowVideoGeneration).toBe(true);
        }
      } finally {
        await app.close();
        provider.closeAllConnections();
        await new Promise<void>((resolve) => provider.close(() => resolve()));
        resetVideoJobStore();
        resetRuntimeConfig();
        await flushRuntimeConfigStore();
        vi.unstubAllEnvs();
        await rm(directory, { recursive: true, force: true });
      }
    },
  );

  it("returns a structured, evidence-backed gap decision through the HTTP loop", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bod-agent-gap-"));
    vi.stubEnv("RUNTIME_CONFIG_DATA_DIR", directory);
    vi.stubEnv("EXPERIMENTAL_AGENT_ENABLED", "true");
    resetRuntimeConfig();
    const requests: { model: string; messages: { role: string; content: string }[] }[] =
      [];
    const provider = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      requests.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      const decision =
        requests.length === 1
          ? {
              type: "tool",
              name: "list_candidate_materials",
              arguments: {},
              reason: "查看候选素材",
              evidence: [],
            }
          : {
              type: "finish",
              answer: "复用雨窗图",
              reason: "候选中有符合所需类型的雨窗图",
              evidence: [
                {
                  observationId: "obs-1",
                  field: "candidates.0.id",
                  value: "asset-rain-window",
                },
              ],
              gapDecision: { type: "reuse", assetId: "asset-rain-window" },
            };
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(decision) } }],
        }),
      );
    });
    await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
    const address = provider.address();
    if (!address || typeof address === "string") throw new Error("Missing port");
    setDeepSeekConfig({
      baseUrl: `http://127.0.0.1:${address.port}`,
      apiKey: "stub",
      model: "agent-gap-model",
    });
    const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    try {
      const base = await app.listen({ host: "127.0.0.1", port: 0 });
      const response = await fetch(`${base}/api/agent/run`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-user-id": "alice" },
        body: JSON.stringify({
          objective: "为情绪结尾选择可用素材",
          allowVideoGeneration: false,
          maxPaidCalls: 0,
          scene: {
            id: "scene-emotion-4",
            requiredAssetTypes: ["image"],
            visualNeed: "低密度字幕下的台灯或雨窗空镜",
          },
          candidateMaterials: [
            {
              id: "asset-rain-window",
              type: "image",
              label: "雨窗图",
              description: "雨天窗面特写",
              tags: ["雨"],
              strength: 0.8,
            },
          ],
        }),
        signal: AbortSignal.timeout(5000),
      });
      expect(response.status).toBe(200);
      const result = AgentResultSchema.parse(await response.json());
      expect(result.status).toBe("completed");
      expect(result.gapDecision).toEqual({
        type: "reuse",
        assetId: "asset-rain-window",
      });
      expect(result.trace).toHaveLength(1);
      expect(result.trace[0].result).toMatchObject({
        name: "list_candidate_materials",
        candidates: [{ id: "asset-rain-window", type: "image" }],
        requiredAssetTypes: ["image"],
      });
    } finally {
      await app.close();
      provider.closeAllConnections();
      await new Promise<void>((resolve) => provider.close(() => resolve()));
      resetRuntimeConfig();
      await flushRuntimeConfigStore();
      vi.unstubAllEnvs();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
