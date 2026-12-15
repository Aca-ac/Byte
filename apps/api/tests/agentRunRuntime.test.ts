import { describe, expect, it, vi } from "vitest";
import {
  AgentRunRecordSchema,
  type AgentRunRecord,
  type AgentTrace,
} from "@bod/shared";
import { executeAgentRun } from "../src/agent/runtime";
import { AmbiguousSubmissionError } from "../src/workflows/durableSeedance";
import type { AgentRunRepository } from "../src/agent/repository";

function record(overrides: Partial<AgentRunRecord> = {}): AgentRunRecord {
  return AgentRunRecordSchema.parse({
    runId: "run-1",
    ownerId: "alice",
    version: 1,
    token: "token",
    status: "running",
    round: 0,
    input: {
      objective: "为情绪结尾选择可用素材",
      allowVideoGeneration: true,
      maxPaidCalls: 1,
      scene: {
        id: "scene-emotion-4",
        requiredAssetTypes: ["image"],
        visualNeed: "低密度字幕下的台灯或雨窗空镜",
      },
      candidateMaterials: [],
    },
    observations: [],
    paidActions: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  });
}

function memoryRepository() {
  const finished: Array<{ status: string; result: unknown }> = [];
  const observed: AgentTrace[] = [];
  const repository: AgentRunRepository = {
    submit: vi.fn(),
    read: vi.fn(),
    get: vi.fn(),
    claim: vi.fn(),
    observe: vi.fn(async (_id, _token, observation) => {
      observed.push(observation);
      return record({ observations: observed });
    }),
    savePaidAction: vi.fn(),
    finish: vi.fn(async (_id, _token, result, status) => {
      finished.push({ status, result });
      return record({ status });
    }),
    failUnleased: vi.fn(),
  };
  return { repository, finished, observed };
}

const callSeedanceObservation = {
  name: "call_seedance" as const,
  jobId: "supplier-task",
  status: "queued" as const,
};

describe("durable agent paid-action runtime", () => {
  it("executes an authorized paid tool and records the observation", async () => {
    const { repository, observed } = memoryRepository();
    const decide = vi
      .fn()
      .mockResolvedValueOnce({
        type: "tool",
        name: "call_seedance",
        arguments: { prompt: "雨窗", durationSeconds: 5 },
        reason: "生成氛围镜头",
        evidence: [],
      });
    const execute = vi.fn().mockResolvedValue(callSeedanceObservation);
    await executeAgentRun(repository, record(), "token", { key: "k", token: "t" }, {
      decide,
      execute,
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(observed).toHaveLength(1);
    expect(observed[0].result).toEqual(callSeedanceObservation);
  });

  it("blocks an unauthorized paid tool without executing", async () => {
    const { repository, finished } = memoryRepository();
    const execute = vi.fn();
    await executeAgentRun(
      repository,
      record({ input: { ...record().input, allowVideoGeneration: false } }),
      "token",
      { key: "k", token: "t" },
      {
        decide: async () => ({
          type: "tool",
          name: "call_seedance",
          arguments: { prompt: "生成", durationSeconds: 5 },
          reason: "x",
          evidence: [],
        }),
        execute,
      },
    );
    expect(execute).not.toHaveBeenCalled();
    expect(finished[0].status).toBe("fallback");
    expect((finished[0].result as { fallbackReason?: string }).fallbackReason).toBe(
      "unauthorized-paid-tool",
    );
  });

  it("reconciles an ambiguous paid submission instead of retrying it", async () => {
    const { repository, finished } = memoryRepository();
    const execute = vi.fn().mockRejectedValue(new AmbiguousSubmissionError());
    await executeAgentRun(
      repository,
      record(),
      "token",
      { key: "k", token: "t" },
      {
        decide: async () => ({
          type: "tool",
          name: "call_seedance",
          arguments: { prompt: "生成", durationSeconds: 5 },
          reason: "x",
          evidence: [],
        }),
        execute,
      },
    );
    expect(finished[0].status).toBe("fallback");
    expect((finished[0].result as { fallbackReason?: string }).fallbackReason).toBe(
      "needs-reconciliation",
    );
  });
});
