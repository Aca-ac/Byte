import { describe, expect, it, vi } from "vitest";
import { runAgent } from "../src/services/agent";
import { createApp } from "../src/app";
import type { AgentInput, MaterialAsset } from "@bod/shared";

const imageAsset: MaterialAsset = {
  id: "asset-rain-window",
  type: "image",
  label: "雨窗图",
  description: "雨天窗面特写",
  tags: ["雨", "氛围"],
  strength: 0.8,
};

function gapInput(overrides: Partial<AgentInput> = {}): AgentInput {
  return {
    objective: "为情绪结尾选择可用素材",
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    scene: {
      id: "scene-emotion-4",
      requiredAssetTypes: ["image"],
      visualNeed: "低密度字幕下的台灯或雨窗空镜",
    },
    candidateMaterials: [imageAsset],
    ...overrides,
  };
}

const candidatesObservation = {
  name: "list_candidate_materials" as const,
  candidates: [
    { id: "asset-rain-window", type: "image" as const, label: "雨窗图", description: "雨天窗面特写", strength: 0.8, tags: ["雨"] },
  ],
  requiredAssetTypes: ["image"],
  allowVideoGeneration: false,
  maxPaidCalls: 0,
};

describe("bounded experimental agent", () => {
  it("keeps the experimental route disabled by default", async () => {
    const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    try {
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/agent/run",
            payload: { objective: "查找" },
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("feeds validated observations back into the next model decision", async () => {
    const decide = vi
      .fn()
      .mockResolvedValueOnce({
        type: "tool",
        name: "search_knowledge_cases",
        arguments: { query: "hook" },
        reason: "查找开头案例",
        evidence: [],
      })
      .mockResolvedValueOnce({
        type: "finish",
        answer: "使用开头案例",
        reason: "已找到",
        evidence: [],
      });
    const execute = vi
      .fn()
      .mockResolvedValue({ name: "search_knowledge_cases", matches: [] });
    const result = await runAgent({ objective: "查找开头" }, { decide, execute });
    expect(result.status).toBe("completed");
    expect(decide.mock.calls[1][0].observations[0]).toMatchObject({
      observationId: "obs-1",
      result: { name: "search_knowledge_cases", matches: [] },
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("blocks paid tools without authorization and falls back without executing", async () => {
    const execute = vi.fn();
    const result = await runAgent(
      gapInput(),
      {
        decide: async () => ({
          type: "tool",
          name: "call_seedance",
          arguments: { prompt: "场景" },
          reason: "尝试付费生成",
          evidence: [],
        }),
        execute,
      },
    );
    expect(result.status).toBe("fallback");
    expect(result.fallbackReason).toBe("unauthorized-paid-tool");
    expect(execute).not.toHaveBeenCalled();
  });

  it("falls back on invalid tool arguments without executing", async () => {
    const execute = vi.fn();
    const result = await runAgent(
      gapInput(),
      {
        decide: async () => ({
          type: "tool",
          name: "get_video_metadata",
          arguments: { uploadedFileName: "../../secret" },
          reason: "探测路径",
          evidence: [],
        }),
        execute,
      },
    );
    expect(result.status).toBe("fallback");
    expect(result.fallbackReason).toBe("unparseable-decision");
    expect(execute).not.toHaveBeenCalled();
  });

  it("stops a model that repeatedly requests tools", async () => {
    const execute = vi
      .fn()
      .mockResolvedValue({ name: "search_knowledge_cases", matches: [] });
    const result = await runAgent(
      { objective: "查找" },
      {
        decide: async () => ({
          type: "tool",
          name: "search_knowledge_cases",
          arguments: { query: "hook" },
          reason: "继续检索",
          evidence: [],
        }),
        execute,
      },
    );
    expect(result.status).toBe("fallback");
    expect(result.fallbackReason).toBe("budget-exhausted");
    expect(execute).toHaveBeenCalledTimes(4);
  });

  it("verifies evidence references against real observations", async () => {
    const decide = vi
      .fn()
      .mockResolvedValueOnce({
        type: "tool",
        name: "list_candidate_materials",
        arguments: {},
        reason: "查看候选素材",
        evidence: [],
      })
      .mockResolvedValueOnce({
        type: "finish",
        answer: "复用雨窗图",
        reason: "候选中有雨窗图",
        evidence: [
          { observationId: "obs-1", field: "candidates.0.id", value: "asset-rain-window" },
        ],
        gapDecision: { type: "reuse", assetId: "asset-rain-window" },
      });
    const execute = vi.fn().mockResolvedValue(candidatesObservation);
    const result = await runAgent(gapInput(), { decide, execute });
    expect(result.status).toBe("completed");
    expect(result.gapDecision).toEqual({ type: "reuse", assetId: "asset-rain-window" });
  });

  it("falls back when evidence points at a missing observation or wrong value", async () => {
    const missing = vi.fn().mockResolvedValueOnce({
      type: "tool",
      name: "list_candidate_materials",
      arguments: {},
      reason: "查看候选",
      evidence: [],
    }).mockResolvedValueOnce({
      type: "finish",
      answer: "复用",
      reason: "候选",
      evidence: [{ observationId: "obs-9", field: "candidates.0.id", value: "x" }],
    });
    const execute = vi.fn().mockResolvedValue(candidatesObservation);
    const missingResult = await runAgent(gapInput(), { decide: missing, execute });
    expect(missingResult.status).toBe("fallback");
    expect(missingResult.fallbackReason).toContain("evidence-mismatch");

    const wrongValue = vi.fn().mockResolvedValueOnce({
      type: "tool",
      name: "list_candidate_materials",
      arguments: {},
      reason: "查看候选",
      evidence: [],
    }).mockResolvedValueOnce({
      type: "finish",
      answer: "复用",
      reason: "候选",
      evidence: [{ observationId: "obs-1", field: "candidates.0.id", value: "invented" }],
    });
    const wrongResult = await runAgent(gapInput(), { decide: wrongValue, execute });
    expect(wrongResult.status).toBe("fallback");
    expect(wrongResult.fallbackReason).toContain("evidence-mismatch");
  });

  it("rejects gap decisions unsupported by the trusted candidate set or authorization", async () => {
    const hallucinated = async () => ({
      type: "finish",
      answer: "复用不存在的素材",
      reason: "猜测",
      evidence: [],
      gapDecision: { type: "reuse", assetId: "asset-invented" },
    });
    const hallucinatedResult = await runAgent(gapInput(), {
      decide: hallucinated,
      execute: vi.fn(),
    });
    expect(hallucinatedResult.status).toBe("fallback");
    expect(hallucinatedResult.fallbackReason).toContain("invalid-decision");

    const unauthorizedPaid = async () => ({
      type: "finish",
      answer: "付费生成",
      reason: "缺素材",
      evidence: [],
      gapDecision: { type: "paid-generation" },
    });
    const unauthorizedResult = await runAgent(gapInput(), {
      decide: unauthorizedPaid,
      execute: vi.fn(),
    });
    expect(unauthorizedResult.status).toBe("fallback");
    expect(unauthorizedResult.fallbackReason).toContain("invalid-decision");
  });

  it("produces a paid-forbidden deterministic fallback decision", async () => {
    const result = await runAgent(gapInput(), {
      decide: async () => ({ type: "tool", name: "search_knowledge_cases", arguments: { query: "x" }, reason: "x", evidence: [] }),
      execute: vi.fn().mockResolvedValue({ name: "search_knowledge_cases", matches: [] }),
      fallback: async (reason) => ({
        answer: `回退：${reason}`,
        gapDecision: { type: "reuse", assetId: "asset-rain-window" },
      }),
    });
    expect(result.status).toBe("fallback");
    expect(result.fallbackReason).toBe("budget-exhausted");
    expect(result.gapDecision).toEqual({ type: "reuse", assetId: "asset-rain-window" });
  });
});
