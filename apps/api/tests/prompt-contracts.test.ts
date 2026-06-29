import { describe, expect, it } from "vitest";
import {
  ContentBriefSchema,
  DEFAULT_PROMPT_TEMPLATES,
  GeneratedTimelineSchema,
  GapReportSchema,
  MaterialAssetSchema,
  ViralStructureSchema,
  demoCases,
} from "@bod/shared";
import {
  VideoUnderstandingOutputSchema,
  MaterialUnderstandingOutputSchema,
  SeedanceTaskStatusSchema,
  SeedanceGenerationInputSchema,
} from "../src/providers/types";
import {
  MIMO_SYSTEM_PROMPT,
  DEEPSEEK_SYSTEM_PROMPT,
  OPENAI_COMPAT_SYSTEM_PROMPT,
  buildVideoUnderstandingPrompt,
  buildStructureAnalysisPrompt,
  buildMaterialUnderstandingPrompt,
  buildTransferPlanningPrompt,
  buildOpenAiAnalyzePrompt,
  buildOpenAiGeneratePrompt,
  buildOpenAiAdjustPrompt,
} from "../src/prompts";
import { createMockMiMoProvider } from "../src/providers/mockMimoProvider";
import { createMockDeepSeekProvider } from "../src/providers/mockDeepseekProvider";
import { createMockSeedanceProvider, resetMockSeedanceStore } from "../src/providers/mockSeedanceProvider";

// ── Prompt Registry — Contract Tests ──────────────────────────
// Validates that:
// 1. All prompt templates produce non-empty strings
// 2. Mock provider outputs satisfy documented schemas
// 3. Fixture data (from demoCases) passes through the full pipeline
// 4. Seedance input/output schemas are correct

// ═══════════════════════════════════════════════════════════════
// System Prompt Tests
// ═══════════════════════════════════════════════════════════════

describe("Prompt Registry — system prompts", () => {
  it("MIMO_SYSTEM_PROMPT is non-empty and mentions JSON", () => {
    expect(MIMO_SYSTEM_PROMPT.length).toBeGreaterThan(10);
    expect(MIMO_SYSTEM_PROMPT).toContain("JSON");
  });

  it("DEEPSEEK_SYSTEM_PROMPT is non-empty and mentions JSON", () => {
    expect(DEEPSEEK_SYSTEM_PROMPT.length).toBeGreaterThan(10);
    expect(DEEPSEEK_SYSTEM_PROMPT).toContain("JSON");
  });

  it("OPENAI_COMPAT_SYSTEM_PROMPT is non-empty and mentions JSON", () => {
    expect(OPENAI_COMPAT_SYSTEM_PROMPT.length).toBeGreaterThan(10);
    expect(OPENAI_COMPAT_SYSTEM_PROMPT).toContain("JSON");
  });
});

describe("Prompt Registry — PRO-02 structured Chinese prompts", () => {
  it("uses structured Chinese sections for provider system prompts", () => {
    for (const prompt of [MIMO_SYSTEM_PROMPT, DEEPSEEK_SYSTEM_PROMPT]) {
      expect(prompt).toContain("【角色定义】");
      expect(prompt).toContain("【任务说明】");
      expect(prompt).toContain("【输出约束】");
      expect(prompt).toContain("【注意事项】");
      expect(prompt).toContain("JSON");
    }
  });

  it("uses structured Chinese templates for MiMo and DeepSeek default prompt IDs", () => {
    const requiredIds = [
      "mimo-understand-video",
      "mimo-analyze-structure",
      "deepseek-understand-materials",
      "deepseek-plan-transfer",
      "creative-questions",
      "storyboard",
      "diagnosis",
      "executable-plan",
    ];

    for (const id of requiredIds) {
      const template = DEFAULT_PROMPT_TEMPLATES.find((item) => item.id === id);
      expect(template).toBeDefined();
      expect(template!.versions[0].userPromptTemplate).toContain("【输入数据】");
      expect(template!.versions[0].userPromptTemplate).toContain("【输出约束】");
      expect(template!.versions[0].userPromptTemplate).toContain("【注意事项】");
    }
  });

  it("injects the transfer-not-replicate principle into the plan-transfer prompt", () => {
    // This is what DeepSeek actually receives at runtime (the override store
    // always seeds from DEFAULT_PROMPT_TEMPLATES), so the anti-replication rule
    // must live here, not only in the builder fallback.
    const template = DEFAULT_PROMPT_TEMPLATES.find(
      (item) => item.id === "deepseek-plan-transfer",
    );
    expect(template).toBeDefined();
    const userPrompt = template!.versions[0].userPromptTemplate;
    expect(userPrompt).toContain("学手法");
    expect(userPrompt).toContain("不得复述");
  });

  it("uses structured Chinese sections for legacy OpenAI-compatible builders", () => {
    const prompts = [
      buildOpenAiAnalyzePrompt(
        "sample.mp4",
        demoCases[0].structure.templateId,
        20,
      ),
      buildOpenAiGeneratePrompt({
        structure: demoCases[0].structure,
        brief: demoCases[0].brief,
        materials: demoCases[0].materials,
        options: { pacing: "balanced", subtitleDensity: "medium" },
      }),
      buildOpenAiAdjustPrompt(
        {
          structure: demoCases[0].structure,
          brief: demoCases[0].brief,
          materials: demoCases[0].materials,
          options: { pacing: "fast", subtitleDensity: "high" },
        },
        { hookStyle: "question-first" },
      ),
    ];

    for (const prompt of prompts) {
      expect(prompt).toContain("【角色定义】");
      expect(prompt).toContain("【任务说明】");
      expect(prompt).toContain("【输入数据】");
      expect(prompt).toContain("【输出约束】");
      expect(prompt).toContain("【注意事项】");
    }
  });
});

// ═══════════════════════════════════════════════════════════════
// Prompt Template Tests
// ═══════════════════════════════════════════════════════════════

describe("Prompt Registry — template builders", () => {
  const demoCase = demoCases[0];

  it("buildVideoUnderstandingPrompt produces non-empty string with required fields", () => {
    const prompt = buildVideoUnderstandingPrompt({
      sampleName: "test.mp4",
      templateId: demoCase.structure.templateId,
      durationSeconds: 31,
    });

    expect(prompt.length).toBeGreaterThan(50);
    expect(prompt).toContain("test.mp4");
    expect(prompt).toContain("local-life-record");
    expect(prompt).toContain("VideoUnderstanding");
    expect(prompt).toContain("scenes");
  });

  it("buildVideoUnderstandingPrompt includes ffprobe metadata when provided", () => {
    const prompt = buildVideoUnderstandingPrompt({
      sampleName: "test.mp4",
      templateId: demoCase.structure.templateId,
      videoMetadata: {
        durationSeconds: 31,
        width: 1080,
        height: 1920,
        fps: 30,
        codec: "h264",
        format: "mp4",
      },
    });

    expect(prompt).toContain("1080x1920");
    expect(prompt).toContain("h264");
    expect(prompt).toContain("ffprobe");
  });

  it("buildStructureAnalysisPrompt produces non-empty string", () => {
    const prompt = buildStructureAnalysisPrompt({
      videoUnderstanding: {
        id: "vu-test",
        sampleName: "test.mp4",
        analyzedAt: new Date().toISOString(),
        durationSeconds: 31,
        scenes: [{
          sceneIndex: 0,
          startTimeSeconds: 0,
          endTimeSeconds: 5,
          description: "test scene",
          objects: ["obj"],
          actions: ["act"],
          onScreenText: [],
          shotType: "medium" as const,
        }],
        overallSummary: "A test video for contract validation",
        styleNotes: ["test style"],
        detectedStructure: {
          estimatedPhases: ["hook", "cta"],
          rhythmPattern: "balanced" as const,
          dominantShotTypes: ["medium"],
        },
        processingNotes: ["test"],
      },
      templateId: demoCase.structure.templateId,
      sampleName: "test.mp4",
    });

    expect(prompt.length).toBeGreaterThan(50);
    expect(prompt).toContain("ViralStructure");
    expect(prompt).toContain("A test video for contract validation");
  });

  it("buildOpenAiAnalyzePrompt documents strict ViralStructure slot fields", () => {
    const prompt = buildOpenAiAnalyzePrompt(
      "sample.mp4",
      demoCase.structure.templateId,
      20,
    );

    expect(prompt).toContain("phase enum");
    expect(prompt).toContain("targetDurationSeconds");
    expect(prompt).toContain("requiredAssetTypes");
    expect(prompt).toContain("pacing must be an object");
  });

  it("buildMaterialUnderstandingPrompt produces non-empty string", () => {
    const prompt = buildMaterialUnderstandingPrompt({
      materials: demoCase.materials,
      structure: demoCase.structure,
      brief: demoCase.brief,
    });

    expect(prompt.length).toBeGreaterThan(50);
    expect(prompt).toContain("MaterialUnderstanding");
    expect(prompt).toContain(demoCase.brief.title);
    expect(prompt).toContain(demoCase.structure.slots[0].id);
  });

  it("buildTransferPlanningPrompt produces non-empty string", () => {
    const prompt = buildTransferPlanningPrompt({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materialUnderstanding: {
        id: "mu-test",
        analyzedMaterials: [],
        coverageAssessment: "test coverage",
        coverageScore: 0.5,
        materialGaps: [],
        recommendations: ["test rec"],
      },
    });

    expect(prompt.length).toBeGreaterThan(50);
    expect(prompt).toContain("gapReport");
    expect(prompt).toContain("timeline");
    expect(prompt).toContain("sourceSlotIds");
  });

  it("buildSeedanceScenePrompt produces expected format", () => {
    const prompt = buildSeedanceSceneScript(
      "学校旁边这条夜市，最像放学后的家。",
      "入口照片加轻微推近，叠加地点标题条。",
      ["地点标题条", "环境声先入"],
    );

    expect(prompt).toContain("学校旁边这条夜市");
    expect(prompt).toContain("视觉方向:");
    expect(prompt).toContain("入口照片加轻微推近");
    expect(prompt).toContain("包装: 地点标题条, 环境声先入");
  });
});

// ═══════════════════════════════════════════════════════════════
// Mock Provider Output Schema Tests
// ═══════════════════════════════════════════════════════════════

describe("Prompt Contracts — MiMo mock output schemas", () => {
  const mimo = createMockMiMoProvider();
  const demoCase = demoCases[0];

  it("understandVideo output satisfies VideoUnderstandingOutputSchema", async () => {
    const output = await mimo.understandVideo({
      sampleName: "test.mp4",
      templateId: demoCase.structure.templateId,
      durationSeconds: 31,
    });

    // Should parse without throwing
    expect(() => VideoUnderstandingOutputSchema.parse(output)).not.toThrow();

    // Required fields
    expect(output.id).toBeTruthy();
    expect(output.sampleName).toBe("test.mp4");
    expect(output.analyzedAt).toBeTruthy();
    expect(output.durationSeconds).toBe(31);
    expect(output.scenes.length).toBeGreaterThan(0);
    expect(output.overallSummary.length).toBeGreaterThan(8);
    expect(output.detectedStructure.rhythmPattern).toBeDefined();
    expect(output.detectedStructure.estimatedPhases.length).toBeGreaterThan(0);
  });

  it("understandVideo output scenes have all required fields", async () => {
    const output = await mimo.understandVideo({
      sampleName: "test.mp4",
      templateId: demoCase.structure.templateId,
      durationSeconds: 31,
    });

    for (const scene of output.scenes) {
      expect(scene.sceneIndex).toBeGreaterThanOrEqual(0);
      expect(scene.startTimeSeconds).toBeGreaterThanOrEqual(0);
      expect(scene.endTimeSeconds).toBeGreaterThan(scene.startTimeSeconds);
      expect(scene.description.length).toBeGreaterThan(2);
      expect(Array.isArray(scene.objects)).toBe(true);
      expect(Array.isArray(scene.actions)).toBe(true);
      expect(Array.isArray(scene.onScreenText)).toBe(true);
      expect(["wide", "medium", "close_up", "detail", "motion", "static", "fast_cut"]).toContain(scene.shotType);
    }
  });

  it("analyzeStructure output satisfies ViralStructureSchema", async () => {
    const vuOutput = await mimo.understandVideo({
      sampleName: "test.mp4",
      templateId: demoCase.structure.templateId,
      durationSeconds: 31,
    });

    const structure = await mimo.analyzeStructure({
      videoUnderstanding: vuOutput,
      templateId: demoCase.structure.templateId,
      sampleName: "test.mp4",
      durationSeconds: 31,
    });

    expect(() => ViralStructureSchema.parse(structure)).not.toThrow();
    expect(structure.slots.length).toBeGreaterThanOrEqual(3);
    expect(structure.pacing.rhythmCurve.length).toBeGreaterThanOrEqual(2);
    expect(structure.style.toneKeywords.length).toBeGreaterThanOrEqual(1);
  });

  it("analyzeStructure produces valid structure for each template type", async () => {
    for (const templateId of ["local-life-record", "knowledge-explainer", "emotional-minimal"] as const) {
      const vuOutput = await mimo.understandVideo({
        sampleName: `test-${templateId}.mp4`,
        templateId,
        durationSeconds: 30,
      });

      const structure = await mimo.analyzeStructure({
        videoUnderstanding: vuOutput,
        templateId,
        sampleName: `test-${templateId}.mp4`,
      });

      expect(() => ViralStructureSchema.parse(structure)).not.toThrow();
      expect(structure.templateId).toBe(templateId);
    }
  });
});

describe("Prompt Contracts — DeepSeek mock output schemas", () => {
  const deepseek = createMockDeepSeekProvider();
  const demoCase = demoCases[0];

  it("understandMaterials output satisfies MaterialUnderstandingOutputSchema", async () => {
    const output = await deepseek.understandMaterials({
      materials: demoCase.materials,
      structure: demoCase.structure,
      brief: demoCase.brief,
    });

    expect(() => MaterialUnderstandingOutputSchema.parse(output)).not.toThrow();
    expect(output.id).toBeTruthy();
    expect(output.coverageScore).toBeGreaterThanOrEqual(0);
    expect(output.coverageScore).toBeLessThanOrEqual(1);
    expect(output.coverageAssessment.length).toBeGreaterThan(2);
    expect(Array.isArray(output.analyzedMaterials)).toBe(true);
    expect(Array.isArray(output.materialGaps)).toBe(true);
    expect(Array.isArray(output.recommendations)).toBe(true);
  });

  it("understandMaterials output items have correct score range", async () => {
    const output = await deepseek.understandMaterials({
      materials: demoCase.materials,
      structure: demoCase.structure,
      brief: demoCase.brief,
    });

    for (const item of output.analyzedMaterials) {
      expect(item.relevanceScore).toBeGreaterThanOrEqual(0);
      expect(item.relevanceScore).toBeLessThanOrEqual(1);
      expect(item.reasoning.length).toBeGreaterThan(2);
      expect(item.suggestedUse.length).toBeGreaterThan(2);
    }
  });

  it("planTransfer output satisfies GapReportSchema and GeneratedTimelineSchema", async () => {
    const muOutput = await deepseek.understandMaterials({
      materials: demoCase.materials,
      structure: demoCase.structure,
      brief: demoCase.brief,
    });

    const plan = await deepseek.planTransfer({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materialUnderstanding: muOutput,
      options: { pacing: "balanced", subtitleDensity: "medium" },
    });

    expect(() => GapReportSchema.parse(plan.gapReport)).not.toThrow();
    expect(() => GeneratedTimelineSchema.parse(plan.timeline)).not.toThrow();

    // Critical invariant: every scene must have sourceSlotIds
    for (const scene of plan.timeline.scenes) {
      expect(scene.sourceSlotIds.length).toBeGreaterThan(0);
    }
  });

  it("planTransfer handles empty materials gracefully", async () => {
    const muOutput = await deepseek.understandMaterials({
      materials: demoCase.materials,
      structure: demoCase.structure,
      brief: demoCase.brief,
    });

    const plan = await deepseek.planTransfer({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materialUnderstanding: muOutput,
    });

    expect(() => GapReportSchema.parse(plan.gapReport)).not.toThrow();
    expect(() => GeneratedTimelineSchema.parse(plan.timeline)).not.toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════
// Seedance Schema Tests
// ═══════════════════════════════════════════════════════════════

describe("Prompt Contracts — Seedance schemas", () => {
  it("SeedanceGenerationInputSchema validates correct input", () => {
    const input = {
      sceneId: "scene-1-hook",
      prompt: "学校旁边这条夜市，最像放学后的家。\n\n视觉方向: 入口照片加轻微推近\n包装: 地点标题条",
      durationSeconds: 4,
      ratio: "16:9",
    };

    expect(() => SeedanceGenerationInputSchema.parse(input)).not.toThrow();
  });

  it("SeedanceGenerationInputSchema accepts uploaded media URLs", () => {
    const input = {
      sceneId: "scene-1-hook",
      prompt: "Generate a storefront opening shot from the uploaded image.",
      durationSeconds: 5,
      ratio: "16:9",
      imageUrl: "/media/00000000-0000-0000-0000-000000000001.jpg",
    };

    expect(() => SeedanceGenerationInputSchema.parse(input)).not.toThrow();
  });

  it("SeedanceGenerationInputSchema rejects non-http image URLs", () => {
    const input = {
      sceneId: "scene-1-hook",
      prompt: "Generate a storefront opening shot from an image.",
      durationSeconds: 5,
      ratio: "16:9",
      imageUrl: "data:image/png;base64,AAAA",
    };

    expect(() => SeedanceGenerationInputSchema.parse(input)).toThrow();
  });

  it("SeedanceGenerationInputSchema rejects empty prompt", () => {
    const input = {
      sceneId: "scene-1",
      prompt: "",
      durationSeconds: 4,
    };

    expect(() => SeedanceGenerationInputSchema.parse(input)).toThrow();
  });

  it("SeedanceGenerationInputSchema rejects non-integer duration", () => {
    const input = {
      sceneId: "scene-1",
      prompt: "test prompt",
      durationSeconds: 4.5,
    };

    expect(() => SeedanceGenerationInputSchema.parse(input)).toThrow();
  });

  it("SeedanceGenerationInputSchema rejects durations below 4 seconds", () => {
    const input = {
      sceneId: "scene-1",
      prompt: "test prompt",
      durationSeconds: 3,
    };

    expect(() => SeedanceGenerationInputSchema.parse(input)).toThrow();
  });

  it("SeedanceGenerationInputSchema rejects durations above 12 seconds", () => {
    const input = {
      sceneId: "scene-1",
      prompt: "test prompt",
      durationSeconds: 13,
    };

    expect(() => SeedanceGenerationInputSchema.parse(input)).toThrow();
  });

  it("SeedanceTaskStatusSchema validates all status values", () => {
    for (const status of ["queued", "running", "succeeded", "failed"]) {
      const taskStatus = {
        taskId: "task-1",
        status,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      expect(() => SeedanceTaskStatusSchema.parse(taskStatus)).not.toThrow();
    }
  });

  it("SeedanceTaskStatusSchema rejects invalid status", () => {
    const taskStatus = {
      taskId: "task-1",
      status: "pending",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    expect(() => SeedanceTaskStatusSchema.parse(taskStatus)).toThrow();
  });

  it("mock Seedance provider produces valid task statuses", async () => {
    const seedance = createMockSeedanceProvider();

    const createResult = await seedance.createTask({
      sceneId: "scene-test",
      prompt: "test prompt for contract validation",
      durationSeconds: 5,
    });

    expect(() => SeedanceTaskStatusSchema.parse(createResult)).not.toThrow();
    expect(createResult.status).toBe("queued");
    expect(createResult.taskId).toBeTruthy();

    const pollResult = await seedance.pollTask(createResult.taskId);
    expect(() => SeedanceTaskStatusSchema.parse(pollResult)).not.toThrow();

    resetMockSeedanceStore();
  });
});

// ═══════════════════════════════════════════════════════════════
// Fixture Validation Tests
// ═══════════════════════════════════════════════════════════════

describe("Prompt Contracts — demo fixture validation", () => {
  it("all demoCases structures satisfy ViralStructureSchema", () => {
    for (const demoCase of demoCases) {
      expect(() => ViralStructureSchema.parse(demoCase.structure)).not.toThrow();
    }
  });

  it("all demoCases briefs satisfy ContentBriefSchema", () => {
    for (const demoCase of demoCases) {
      expect(() => ContentBriefSchema.parse(demoCase.brief)).not.toThrow();
    }
  });

  it("all demoCases materials satisfy MaterialAssetSchema", () => {
    for (const demoCase of demoCases) {
      for (const material of demoCase.materials) {
        expect(() => MaterialAssetSchema.parse(material)).not.toThrow();
      }
    }
  });

  it("all demoCases timelines satisfy GeneratedTimelineSchema", () => {
    for (const demoCase of demoCases) {
      expect(() => GeneratedTimelineSchema.parse(demoCase.timeline)).not.toThrow();
    }
  });

  it("all demoCases timeline scenes reference valid slot IDs", () => {
    for (const demoCase of demoCases) {
      const slotIds = new Set(demoCase.structure.slots.map((s) => s.id));
      for (const scene of demoCase.timeline.scenes) {
        for (const sourceId of scene.sourceSlotIds) {
          expect(slotIds.has(sourceId)).toBe(true);
        }
      }
    }
  });

  it("all demoCases material usableForSlotIds reference valid slot IDs", () => {
    for (const demoCase of demoCases) {
      const slotIds = new Set(demoCase.structure.slots.map((s) => s.id));
      for (const material of demoCase.materials) {
        for (const slotId of material.usableForSlotIds) {
          expect(slotIds.has(slotId)).toBe(true);
        }
      }
    }
  });

  it("demo fixture 1 (local-life-record) has expected structure shape", () => {
    const dc = demoCases.find((d) => d.id === "demo-local-life");
    expect(dc).toBeDefined();
    expect(dc!.structure.templateId).toBe("local-life-record");
    expect(dc!.structure.slots.length).toBe(4);
    expect(dc!.structure.slots[0].phase).toBe("hook");
    expect(dc!.structure.slots[dc!.structure.slots.length - 1].phase).toBe("cta");
    expect(dc!.timeline.scenes.length).toBe(4);
    expect(dc!.materials.length).toBe(3);
  });

  it("demo fixture 2 (knowledge-explainer) has expected structure shape", () => {
    const dc = demoCases.find((d) => d.id === "demo-knowledge");
    expect(dc).toBeDefined();
    expect(dc!.structure.templateId).toBe("knowledge-explainer");
    expect(dc!.structure.slots.length).toBe(4);
    expect(dc!.structure.slots[0].phase).toBe("hook");
    expect(dc!.timeline.scenes.length).toBe(4);
    expect(dc!.materials.length).toBe(2);
  });
});

// ═══════════════════════════════════════════════════════════════
// Full Pipeline Contract Test
// ═══════════════════════════════════════════════════════════════

describe("Prompt Contracts — full pipeline schema validation", () => {
  it("demo fixture 1 passes through full mock pipeline with valid schemas", async () => {
    const mimo = createMockMiMoProvider();
    const deepseek = createMockDeepSeekProvider();
    const demoCase = demoCases[0];

    // Step 1: Video Understanding
    const vuOutput = await mimo.understandVideo({
      sampleName: demoCase.structure.sourceVideoName,
      templateId: demoCase.structure.templateId,
      durationSeconds: demoCase.structure.durationSeconds,
    });
    expect(() => VideoUnderstandingOutputSchema.parse(vuOutput)).not.toThrow();

    // Step 2: Structure Analysis
    const structure = await mimo.analyzeStructure({
      videoUnderstanding: vuOutput,
      templateId: demoCase.structure.templateId,
      sampleName: demoCase.structure.sourceVideoName,
      durationSeconds: demoCase.structure.durationSeconds,
    });
    expect(() => ViralStructureSchema.parse(structure)).not.toThrow();

    // Step 3: Material Understanding
    const muOutput = await deepseek.understandMaterials({
      materials: demoCase.materials,
      structure,
      brief: demoCase.brief,
    });
    expect(() => MaterialUnderstandingOutputSchema.parse(muOutput)).not.toThrow();

    // Step 4: Transfer Planning
    const plan = await deepseek.planTransfer({
      structure,
      brief: demoCase.brief,
      materialUnderstanding: muOutput,
      options: { pacing: "balanced", subtitleDensity: "medium" },
    });
    expect(() => GapReportSchema.parse(plan.gapReport)).not.toThrow();
    expect(() => GeneratedTimelineSchema.parse(plan.timeline)).not.toThrow();

    // Verify critical invariants
    for (const scene of plan.timeline.scenes) {
      expect(scene.sourceSlotIds.length).toBeGreaterThan(0);
    }
  });

  it("demo fixture 2 passes through full mock pipeline with valid schemas", async () => {
    const mimo = createMockMiMoProvider();
    const deepseek = createMockDeepSeekProvider();
    const demoCase = demoCases[1];

    const vuOutput = await mimo.understandVideo({
      sampleName: demoCase.structure.sourceVideoName,
      templateId: demoCase.structure.templateId,
      durationSeconds: demoCase.structure.durationSeconds,
    });
    expect(() => VideoUnderstandingOutputSchema.parse(vuOutput)).not.toThrow();

    const structure = await mimo.analyzeStructure({
      videoUnderstanding: vuOutput,
      templateId: demoCase.structure.templateId,
      sampleName: demoCase.structure.sourceVideoName,
    });
    expect(() => ViralStructureSchema.parse(structure)).not.toThrow();

    const muOutput = await deepseek.understandMaterials({
      materials: demoCase.materials,
      structure,
      brief: demoCase.brief,
    });
    expect(() => MaterialUnderstandingOutputSchema.parse(muOutput)).not.toThrow();

    const plan = await deepseek.planTransfer({
      structure,
      brief: demoCase.brief,
      materialUnderstanding: muOutput,
    });
    expect(() => GapReportSchema.parse(plan.gapReport)).not.toThrow();
    expect(() => GeneratedTimelineSchema.parse(plan.timeline)).not.toThrow();
  });
});

// ── Helper for Seedance prompt test (inline to avoid import issues) ──

function buildSeedanceSceneScript(
  script: string,
  visualDirection: string,
  packaging: string[],
): string {
  return `${script}\n\n视觉方向: ${visualDirection}\n包装: ${packaging.join(", ")}`;
}
