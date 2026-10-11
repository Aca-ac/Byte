import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CreativeRunSchema,
  SceneGenerationPlanSchema,
  demoCases,
} from "@bod/shared";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
  setDeepSeekConfig,
} from "../src/config/runtimeConfigStore";
import {
  buildCreativePipelineWithOptionalAi,
  buildDiagnosisWithOptionalAi,
  buildExecutablePlanWithOptionalAi,
  buildStoryboardWithOptionalAi,
} from "../src/pipeline/creativeWithAi";
import { createMockDeepSeekProvider } from "../src/providers/mockDeepseekProvider";
import type {
  DeepSeekProvider,
  MaterialUnderstandingOutput,
  TransferPlanningOutput,
} from "../src/providers/types";
import * as resolveProviders from "../src/providers/resolveProviders";

vi.mock("../src/providers/resolveProviders", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/providers/resolveProviders")>();
  return {
    ...actual,
    resolveDeepSeekProvider: vi.fn(),
    getMiMoProviderIfConfigured: vi.fn(() => undefined),
  };
});

const demo = demoCases[0];

function enableDeepSeek() {
  setDeepSeekConfig({
    baseUrl: "https://api.deepseek.test/v1",
    apiKey: "test-deepseek-key",
    model: "deepseek-chat",
  });
}

describe("creativeWithAi pipeline context", () => {
  let dataDir = "";

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), "bod-runtime-config-"));
    process.env.RUNTIME_CONFIG_DATA_DIR = dataDir;
    resetRuntimeConfig();
    vi.mocked(resolveProviders.resolveDeepSeekProvider).mockReset();
    vi.mocked(resolveProviders.getMiMoProviderIfConfigured).mockReset();
    vi.mocked(resolveProviders.getMiMoProviderIfConfigured).mockReturnValue(
      undefined,
    );
  });

  afterEach(async () => {
    resetRuntimeConfig();
    await flushRuntimeConfigStore();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
    delete process.env.RUNTIME_CONFIG_DATA_DIR;
  });

  it("derives storyboard, diagnosis, and executable plan from one DeepSeek planning context", async () => {
    enableDeepSeek();
    const mockDeepSeek = createMockDeepSeekProvider();
    const understandMaterials = vi.fn((input) =>
      mockDeepSeek.understandMaterials(input),
    );
    const planTransfer = vi.fn((input) => mockDeepSeek.planTransfer(input));
    vi.mocked(resolveProviders.resolveDeepSeekProvider).mockReturnValue({
      name: "deepseek",
      understandMaterials,
      planTransfer,
    });

    const result = await buildCreativePipelineWithOptionalAi({
      structure: demo.structure,
      brief: demo.brief,
      materials: demo.materials,
      memory: { answers: [{ questionId: "q-cta", value: "保留到店领取" }] },
    });

    expect(understandMaterials).toHaveBeenCalledTimes(1);
    expect(planTransfer).toHaveBeenCalledTimes(1);
    expect(planTransfer.mock.calls[0][0].memory?.answers[0].value).toBe(
      "保留到店领取",
    );
    expect(planTransfer.mock.calls[0][0].materialUnderstanding).toBe(
      await understandMaterials.mock.results[0].value,
    );
    expect(
      planTransfer.mock.calls[0][0].knowledgeMatches.length,
    ).toBeGreaterThan(0);

    expect(result.storyboard.knowledgeMatches.length).toBeGreaterThan(0);
    expect(result.diagnosis.items).toHaveLength(
      result.storyboard.scenes.length,
    );
    expect(result.executablePlan.timeline.scenes).toHaveLength(
      result.storyboard.scenes.length,
    );
    const run = CreativeRunSchema.parse(result.run);
    expect(run.status).toBe("succeeded");
    expect(run.fallbackUsed).toBe(false);
    expect(run.stages.map((stage) => stage.stage)).toEqual([
      "reference-analysis",
      "brief-completion",
      "material-understanding",
      "transfer-planning",
      "storyboard",
      "asset-diagnosis",
      "executable-plan",
    ]);
    expect(run.stages.every((stage) => stage.provider && stage.inputHash)).toBe(
      true,
    );
    for (const route of result.executablePlan.generationRoutes) {
      expect(() => SceneGenerationPlanSchema.parse(route)).not.toThrow();
    }
  });

  it("prefers MiMo for material understanding when MiMo is configured", async () => {
    enableDeepSeek();
    const mockDeepSeek = createMockDeepSeekProvider();
    const deepseekUnderstand = vi.fn((input) =>
      mockDeepSeek.understandMaterials(input),
    );
    const planTransfer = vi.fn((input) => mockDeepSeek.planTransfer(input));
    vi.mocked(resolveProviders.resolveDeepSeekProvider).mockReturnValue({
      name: "deepseek",
      understandMaterials: deepseekUnderstand,
      planTransfer,
    });

    // MiMo "sees" the materials and produces the understanding instead.
    const mimoUnderstand = vi.fn((input) =>
      mockDeepSeek.understandMaterials(input),
    );
    vi.mocked(resolveProviders.getMiMoProviderIfConfigured).mockReturnValue({
      name: "mimo",
      understandVideo: vi.fn(),
      analyzeStructure: vi.fn(),
      understandMaterials: mimoUnderstand,
    } as never);

    const result = await buildCreativePipelineWithOptionalAi({
      structure: demo.structure,
      brief: demo.brief,
      materials: demo.materials,
    });

    expect(mimoUnderstand).toHaveBeenCalledTimes(1);
    expect(deepseekUnderstand).not.toHaveBeenCalled();
    const run = CreativeRunSchema.parse(result.run);
    const materialStage = run.stages.find(
      (stage) => stage.stage === "material-understanding",
    );
    expect(materialStage?.provider).toBe("mimo");
  });

  it("falls back to DeepSeek when MiMo material understanding fails", async () => {
    enableDeepSeek();
    const mockDeepSeek = createMockDeepSeekProvider();
    const deepseekUnderstand = vi.fn((input) =>
      mockDeepSeek.understandMaterials(input),
    );
    const planTransfer = vi.fn((input) => mockDeepSeek.planTransfer(input));
    vi.mocked(resolveProviders.resolveDeepSeekProvider).mockReturnValue({
      name: "deepseek",
      understandMaterials: deepseekUnderstand,
      planTransfer,
    });

    const mimoUnderstand = vi.fn(async () => {
      throw new Error("MiMo material understanding unavailable for test");
    });
    vi.mocked(resolveProviders.getMiMoProviderIfConfigured).mockReturnValue({
      name: "mimo",
      understandVideo: vi.fn(),
      analyzeStructure: vi.fn(),
      understandMaterials: mimoUnderstand,
    } as never);

    const result = await buildCreativePipelineWithOptionalAi({
      structure: demo.structure,
      brief: demo.brief,
      materials: demo.materials,
    });

    expect(mimoUnderstand).toHaveBeenCalledTimes(1);
    expect(deepseekUnderstand).toHaveBeenCalledTimes(1);
    const run = CreativeRunSchema.parse(result.run);
    expect(run.status).toBe("succeeded");
    const materialStage = run.stages.find(
      (stage) => stage.stage === "material-understanding",
    );
    expect(materialStage?.provider).toBe("deepseek");
  });

  it("records the DeepSeek planning fallback reason in visible artifacts", async () => {
    enableDeepSeek();
    const failingProvider: DeepSeekProvider = {
      name: "deepseek",
      async understandMaterials(): Promise<MaterialUnderstandingOutput> {
        throw new Error("DeepSeek planning unavailable for test");
      },
      async planTransfer(): Promise<TransferPlanningOutput> {
        throw new Error("should not be called");
      },
    };
    vi.mocked(resolveProviders.resolveDeepSeekProvider).mockReturnValue(
      failingProvider,
    );

    const result = await buildCreativePipelineWithOptionalAi({
      structure: demo.structure,
      brief: demo.brief,
      materials: demo.materials,
    });

    const visibleText = [
      ...result.storyboard.assumptions,
      ...result.executablePlan.timeline.validationNotes,
    ].join("\n");
    expect(visibleText).toContain("planning unavailable for test");
    expect(visibleText).not.toContain("DeepSeek");
    expect(result.executablePlan.status).toBe("ready");

    const run = CreativeRunSchema.parse(result.run);
    expect(run.status).toBe("fallback");
    expect(run.fallbackUsed).toBe(true);
    expect(run.fallbackReason).toContain("planning unavailable for test");
    expect(
      run.stages
        .filter((stage) => stage.status === "fallback")
        .map((stage) => stage.stage),
    ).toEqual([
      "material-understanding",
      "transfer-planning",
      "storyboard",
      "asset-diagnosis",
      "executable-plan",
    ]);
  });

  it("records fallback reasons in staged helper artifacts", async () => {
    enableDeepSeek();
    const failingProvider: DeepSeekProvider = {
      name: "deepseek",
      async understandMaterials(): Promise<MaterialUnderstandingOutput> {
        throw new Error("DeepSeek staged fallback for test");
      },
      async planTransfer(): Promise<TransferPlanningOutput> {
        throw new Error("should not be called");
      },
    };
    vi.mocked(resolveProviders.resolveDeepSeekProvider).mockReturnValue(
      failingProvider,
    );

    const storyboard = await buildStoryboardWithOptionalAi({
      structure: demo.structure,
      brief: demo.brief,
      materials: demo.materials,
    });
    const diagnosis = await buildDiagnosisWithOptionalAi(
      storyboard,
      demo.materials,
      { structure: demo.structure, brief: demo.brief },
    );
    const plan = await buildExecutablePlanWithOptionalAi(
      storyboard,
      diagnosis,
      {
        structure: demo.structure,
        brief: demo.brief,
        materials: demo.materials,
      },
    );

    const visibleText = [
      storyboard.assumptions.join("\n"),
      diagnosis.items.map((item) => item.impact).join("\n"),
      plan.timeline.validationNotes.join("\n"),
    ].join("\n");

    expect(visibleText).toContain("staged fallback for test");
    expect(visibleText).not.toContain("DeepSeek");
  });
});
