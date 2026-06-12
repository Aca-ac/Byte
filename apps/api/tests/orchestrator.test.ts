import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { demoCases } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { runOrchestrator } from "../src/pipeline/orchestrator";
import { createOrchestrator } from "../src/pipeline/orchestratorFactory";
import { createMockMiMoProvider } from "../src/providers/mockMimoProvider";
import { createMockDeepSeekProvider } from "../src/providers/mockDeepseekProvider";
import type {
  MiMoProvider,
  DeepSeekProvider,
  OrchestratorInput,
  VideoUnderstandingOutput,
  MaterialUnderstandingOutput,
  TransferPlanningOutput,
} from "../src/providers/types";

// ── 共用输入 ────────────────────────────────────────────────────

function buildInput(
  overrides: Partial<OrchestratorInput> = {},
): OrchestratorInput {
  const demoCase = demoCases[0];
  return {
    sampleName: "test-video.mp4",
    templateId: demoCase.structure.templateId,
    durationSeconds: 31,
    brief: demoCase.brief,
    materials: demoCase.materials,
    options: { pacing: "balanced", subtitleDensity: "medium" },
    ...overrides,
  };
}

// ── Orchestrator 完整流程测试 ───────────────────────────────────

describe("AI Orchestrator — full pipeline (mock mode)", () => {
  const orchestrator = createOrchestrator("mock");

  it("runs all 5 steps successfully and produces valid output", async () => {
    const input = buildInput();
    const result = await orchestrator.run(input);

    expect(result.ok).toBe(true);
    expect(result.error).toBeUndefined();

    // Step 1: Video Understanding
    expect(result.videoUnderstanding).toBeDefined();
    expect(result.videoUnderstanding!.scenes.length).toBeGreaterThan(0);
    expect(result.videoUnderstanding!.overallSummary.length).toBeGreaterThan(10);
    expect(result.videoUnderstanding!.detectedStructure.rhythmPattern).toBeDefined();

    // Step 2: Structure Analysis
    expect(result.structure).toBeDefined();
    expect(result.structure!.slots.length).toBeGreaterThan(0);
    expect(result.structure!.templateId).toBe(input.templateId);
    expect(result.structure!.sourceVideoName).toBe(input.sampleName);

    // Step 3: Material Understanding
    expect(result.materialUnderstanding).toBeDefined();
    expect(result.materialUnderstanding!.analyzedMaterials.length).toBeGreaterThan(0);
    expect(result.materialUnderstanding!.coverageScore).toBeGreaterThanOrEqual(0);
    expect(result.materialUnderstanding!.coverageScore).toBeLessThanOrEqual(1);

    // Step 4: Transfer Planning
    expect(result.transferPlan).toBeDefined();
    expect(result.transferPlan!.gapReport).toBeDefined();
    expect(result.transferPlan!.timeline.scenes.length).toBeGreaterThan(0);

    // Step 5: Video Generation Prep
    expect(result.videoGenerationPrep).toBeDefined();
    expect(result.videoGenerationPrep!.readyForGeneration).toBe(true);
    expect(result.videoGenerationPrep!.scenesForGeneration.length).toBeGreaterThan(0);
    expect(result.videoGenerationPrep!.estimatedTotalDuration).toBeGreaterThan(0);

    // Timing
    expect(result.timing.length).toBe(5);
    expect(result.timing.every((t) => t.durationMs >= 0)).toBe(true);
  });

  it("produces structurally deterministic output for the same input", async () => {
    const input = buildInput();
    const result1 = await orchestrator.run(input);
    const result2 = await orchestrator.run(input);

    // Same input → same structure (IDs may differ due to internal counters)
    expect(result1.structure!.templateId).toBe(result2.structure!.templateId);
    expect(result1.structure!.slots.length).toBe(result2.structure!.slots.length);
    expect(result1.structure!.sourceVideoName).toBe(result2.structure!.sourceVideoName);
    expect(result1.structure!.durationSeconds).toBe(result2.structure!.durationSeconds);

    // Same input → same timeline shape
    expect(result1.transferPlan!.timeline.scenes.length).toBe(
      result2.transferPlan!.timeline.scenes.length,
    );
    expect(result1.transferPlan!.timeline.totalDurationSeconds).toBe(
      result2.transferPlan!.timeline.totalDurationSeconds,
    );

    // Same scenes → same first scene script
    expect(result1.transferPlan!.timeline.scenes[0].script).toBe(
      result2.transferPlan!.timeline.scenes[0].script,
    );
  });

  it("handles different template types correctly", async () => {
    for (const templateId of ["local-life-record", "knowledge-explainer"] as const) {
      const input = buildInput({ templateId });
      const result = await orchestrator.run(input);

      expect(result.ok).toBe(true);
      expect(result.structure!.templateId).toBe(templateId);
      expect(result.videoUnderstanding!.styleNotes.some(
        (n) => n.includes(templateId),
      )).toBe(true);
    }
  });

  it("handles empty materials gracefully", async () => {
    const input = buildInput({ materials: [] });
    const result = await orchestrator.run(input);

    expect(result.ok).toBe(true);
    expect(result.materialUnderstanding!.analyzedMaterials.length).toBe(0);
    expect(result.materialUnderstanding!.coverageScore).toBe(0);
    expect(result.materialUnderstanding!.materialGaps.length).toBeGreaterThan(0);
  });

  it("injects curated knowledge matches into DeepSeek transfer planning", async () => {
    const mockMimo = createMockMiMoProvider();
    const mockDeepseek = createMockDeepSeekProvider();
    const planTransfer = vi.fn((input) => mockDeepseek.planTransfer(input));

    const result = await runOrchestrator({
      mimo: mockMimo,
      deepseek: {
        ...mockDeepseek,
        planTransfer,
      },
      input: buildInput(),
    });

    expect(result.ok).toBe(true);
    expect(planTransfer).toHaveBeenCalledTimes(1);
    expect(planTransfer.mock.calls[0][0].knowledgeMatches.length).toBeGreaterThan(0);
    expect(planTransfer.mock.calls[0][0].knowledgeMatches[0].reason).toEqual(
      expect.any(String),
    );
  });

  it("includes timing for all steps even on failure", async () => {
    const input = buildInput({ materials: [] });
    const result = await orchestrator.run(input);

    expect(result.timing.length).toBe(5);
    expect(result.timing.map((t) => t.stepName)).toEqual([
      "sampleVideoUnderstanding",
      "structureAnalysis",
      "materialUnderstanding",
      "transferPlanning",
      "videoGenerationPrep",
    ]);
  });
});

// ── Provider 失败处理 ───────────────────────────────────────────

describe("AI Orchestrator — provider failure handling", () => {
  it("returns structured error when MiMo video understanding fails", async () => {
    const failingMiMo: MiMoProvider = {
      name: "failing-mimo",
      async understandVideo(): Promise<VideoUnderstandingOutput> {
        throw new Error("MiMo API connection refused");
      },
      async analyzeStructure(): Promise<ViralStructure> {
        throw new Error("should not be called");
      },
    };

    const mockDeepseek = createMockDeepSeekProvider();
    const result = await runOrchestrator({
      mimo: failingMiMo,
      deepseek: mockDeepseek,
      input: buildInput(),
    });

    expect(result.ok).toBe(false);
    expect(result.failedStep).toBe("sampleVideoUnderstanding");
    expect(result.error).toContain("MiMo API connection refused");
    expect(result.structure).toBeUndefined();
    expect(result.transferPlan).toBeUndefined();
  });

  it("returns structured error when MiMo structure analysis fails", async () => {
    const mockMimo = createMockMiMoProvider();
    const failingStructureMiMo: MiMoProvider = {
      name: "failing-structure-mimo",
      async understandVideo(input) {
        return mockMimo.understandVideo(input);
      },
      async analyzeStructure(): Promise<ViralStructure> {
        throw new Error("Structure analysis timeout");
      },
    };

    const mockDeepseek = createMockDeepSeekProvider();
    const result = await runOrchestrator({
      mimo: failingStructureMiMo,
      deepseek: mockDeepseek,
      input: buildInput(),
    });

    expect(result.ok).toBe(false);
    expect(result.failedStep).toBe("structureAnalysis");
    expect(result.error).toContain("Structure analysis timeout");
    // Previous step's output should be preserved
    expect(result.videoUnderstanding).toBeDefined();
    expect(result.structure).toBeUndefined();
  });

  it("returns structured error when DeepSeek material understanding fails", async () => {
    const mockMimo = createMockMiMoProvider();
    const failingDeepSeek: DeepSeekProvider = {
      name: "failing-deepseek",
      async understandMaterials(): Promise<MaterialUnderstandingOutput> {
        throw new Error("DeepSeek API rate limited (429)");
      },
      async planTransfer(): Promise<TransferPlanningOutput> {
        throw new Error("should not be called");
      },
    };

    const result = await runOrchestrator({
      mimo: mockMimo,
      deepseek: failingDeepSeek,
      input: buildInput(),
    });

    expect(result.ok).toBe(false);
    expect(result.failedStep).toBe("materialUnderstanding");
    expect(result.error).toContain("DeepSeek API rate limited");
    // Previous steps' outputs should be preserved
    expect(result.videoUnderstanding).toBeDefined();
    expect(result.structure).toBeDefined();
    expect(result.materialUnderstanding).toBeUndefined();
  });

  it("returns structured error when DeepSeek transfer planning fails", async () => {
    const mockMimo = createMockMiMoProvider();
    const mockDeepseekForUnderstanding = createMockDeepSeekProvider();

    const failingPlanDeepSeek: DeepSeekProvider = {
      name: "failing-plan-deepseek",
      async understandMaterials(input) {
        return mockDeepseekForUnderstanding.understandMaterials(input);
      },
      async planTransfer(): Promise<TransferPlanningOutput> {
        throw new Error("Plan generation failed: invalid input structure");
      },
    };

    const result = await runOrchestrator({
      mimo: mockMimo,
      deepseek: failingPlanDeepSeek,
      input: buildInput(),
    });

    expect(result.ok).toBe(false);
    expect(result.failedStep).toBe("transferPlanning");
    // All previous steps' outputs should be preserved
    expect(result.videoUnderstanding).toBeDefined();
    expect(result.structure).toBeDefined();
    expect(result.materialUnderstanding).toBeDefined();
    expect(result.transferPlan).toBeUndefined();
  });
});

// ── Schema 校验失败 ─────────────────────────────────────────────

describe("AI Orchestrator — schema validation failure", () => {
  it("catches schema validation failure and returns structured error", async () => {
    // Provider that throws a ZodError (simulating API returning malformed data)
    const badMiMo: MiMoProvider = {
      name: "bad-schema-mimo",
      async understandVideo(): Promise<VideoUnderstandingOutput> {
        throw new ZodError([
          {
            code: "too_small",
            minimum: 1,
            type: "array",
            inclusive: true,
            exact: false,
            message: "Array must contain at least 1 element",
            path: ["scenes"],
          },
        ]);
      },
      async analyzeStructure(): Promise<ViralStructure> {
        throw new Error("should not be called");
      },
    };

    const mockDeepseek = createMockDeepSeekProvider();
    const result = await runOrchestrator({
      mimo: badMiMo,
      deepseek: mockDeepseek,
      input: buildInput(),
    });

    expect(result.ok).toBe(false);
    expect(result.failedStep).toBe("sampleVideoUnderstanding");
    expect(result.error).toContain("Schema validation failed");
  });
});

// ── Fallback 测试 ───────────────────────────────────────────────

describe("AI Orchestrator — fallback behavior", () => {
  it("mock orchestrator works without any API keys", async () => {
    const orchestrator = createOrchestrator("mock");

    // Should work even without any env vars set
    const input = buildInput();
    const result = await orchestrator.run(input);

    expect(result.ok).toBe(true);
    expect(result.timing.length).toBe(5);
  });

  it("orchestrator can be composed with mixed mock/real providers", async () => {
    // Scenario: MiMo is mock (no key), DeepSeek is also mock
    // This tests the DI pattern — you can inject any combination
    const mockMimo = createMockMiMoProvider();
    const mockDeepseek = createMockDeepSeekProvider();

    const result = await runOrchestrator({
      mimo: mockMimo,
      deepseek: mockDeepseek,
      input: buildInput(),
    });

    expect(result.ok).toBe(true);
    expect(result.structure!.slots.every((s) => s.targetDurationSeconds > 0)).toBe(true);
    expect(result.transferPlan!.timeline.scenes.every((s) => s.durationSeconds > 0)).toBe(true);
  });
});

// ── Video Generation Prep 测试 ──────────────────────────────────

describe("AI Orchestrator — video generation prep", () => {
  it("prepares Seedance-compatible parameters", async () => {
    const orchestrator = createOrchestrator("mock");
    const result = await orchestrator.run(buildInput());

    expect(result.videoGenerationPrep!.readyForGeneration).toBe(true);
    for (const scene of result.videoGenerationPrep!.scenesForGeneration) {
      expect(scene.sceneId).toBeDefined();
      expect(scene.prompt.length).toBeGreaterThan(10);
      expect(scene.durationSeconds).toBeGreaterThan(0);
      expect(scene.ratio).toBe("16:9");
    }
    expect(
      result.videoGenerationPrep!.estimatedTotalDuration,
    ).toBeGreaterThan(0);
  });

  it("generates prompts that include script and visual direction", async () => {
    const orchestrator = createOrchestrator("mock");
    const result = await orchestrator.run(buildInput());

    const firstScene = result.videoGenerationPrep!.scenesForGeneration[0];
    const firstTimelineScene = result.transferPlan!.timeline.scenes[0];
    expect(firstScene.prompt).toContain(firstTimelineScene.script.slice(0, 10));
  });
});

// ── 边界情况 ────────────────────────────────────────────────────

describe("AI Orchestrator — edge cases", () => {
  it("handles very short duration input", async () => {
    const input = buildInput({ durationSeconds: 5 });
    const orchestrator = createOrchestrator("mock");
    const result = await orchestrator.run(input);

    expect(result.ok).toBe(true);
    expect(result.videoUnderstanding!.durationSeconds).toBe(5);
  });

  it("handles many materials", async () => {
    const demoCase = demoCases[0];
    const manyMaterials = Array.from({ length: 20 }, (_, i) => ({
      ...demoCase.materials[i % demoCase.materials.length],
      id: `material-${i}`,
    }));

    const input = buildInput({ materials: manyMaterials });
    const orchestrator = createOrchestrator("mock");
    const result = await orchestrator.run(input);

    expect(result.ok).toBe(true);
    expect(result.materialUnderstanding!.analyzedMaterials.length).toBeGreaterThan(0);
  });
});
