import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentDecisionSchema } from "@bod/shared";
import * as httpClient from "../src/providers/httpClient";
import { createAgentDecide } from "../src/services/agentDecide";

vi.mock("../src/providers/httpClient", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../src/providers/httpClient")
  >();
  return { ...actual, requestJson: vi.fn() };
});

describe("agent decision prompt contract", () => {
  afterEach(() => {
    vi.mocked(httpClient.requestJson).mockReset();
  });

  it("includes a tool-call example that matches the shared decision schema", async () => {
    vi.mocked(httpClient.requestJson).mockResolvedValue({
      type: "finish",
      answer: "done",
      reason: "done",
      evidence: [],
    });

    const decide = createAgentDecide({
      objective: "choose a material-gap strategy",
      allowVideoGeneration: false,
      maxPaidCalls: 0,
      candidateMaterials: [],
    });
    await decide({ objective: "choose a material-gap strategy", observations: [] });

    const systemPrompt = vi.mocked(httpClient.requestJson).mock.calls[0][2];
    const toolDecision = readPromptExample(systemPrompt, "工具调用 JSON 示例：");
    expect(AgentDecisionSchema.parse(toolDecision)).toEqual({
      type: "tool",
      name: "list_candidate_materials",
      arguments: {},
      reason: "查看候选素材",
      evidence: [],
    });

    const evidenceDecision = readPromptExample(systemPrompt, "授权观察 JSON 示例：");
    expect(AgentDecisionSchema.parse(evidenceDecision)).toEqual({
      type: "finish",
      answer: "不允许生成",
      reason: "候选素材观察显示生成未获准",
      evidence: [
        {
          observationId: "obs-1",
          field: "allowVideoGeneration",
          value: "false",
        },
        {
          observationId: "obs-1",
          field: "maxPaidCalls",
          value: "0",
        },
      ],
    });
    const assetDecision = readPromptExample(
      systemPrompt,
      "素材证据 JSON 示例：",
    );
    expect(AgentDecisionSchema.parse(assetDecision)).toMatchObject({
      type: "finish",
      evidence: [
        {
          observationId: "obs-1",
          field: "candidates.0.id",
          value: "held-example",
        },
      ],
    });
    const searchDecision = readPromptExample(
      systemPrompt,
      "检索证据 JSON 示例：",
    );
    expect(AgentDecisionSchema.parse(searchDecision)).toMatchObject({
      type: "finish",
      evidence: [
        {
          observationId: "obs-1",
          field: "matches.0.case.id",
          value: "knowledge-example",
        },
      ],
    });
    expect(systemPrompt).toContain("相对路径");
    expect(systemPrompt).toContain("不要添加 result. 前缀");
    expect(systemPrompt).toContain("实际执行授权和预算仍以服务端输入校验为准");
    expect(systemPrompt).not.toContain("不能作为 observation evidence");
  });

  it("rejects evidence values that are not strings", () => {
    expect(
      AgentDecisionSchema.safeParse({
        type: "finish",
        answer: "done",
        reason: "done",
        evidence: [
          {
            observationId: "obs-1",
            field: "allowVideoGeneration",
            value: false,
          },
        ],
      }).success,
    ).toBe(false);
  });
});

function readPromptExample(systemPrompt: string, marker: string): unknown {
  const exampleStart = systemPrompt.indexOf(marker);
  expect(exampleStart).toBeGreaterThanOrEqual(0);
  const exampleJson = systemPrompt
    .slice(exampleStart + marker.length)
    .split("\n", 1)[0];
  return JSON.parse(exampleJson);
}
