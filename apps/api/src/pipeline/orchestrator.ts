import { ZodError } from "zod";
import {
  rankKnowledgeCases,
  type GeneratedTimeline,
  type ViralStructure,
} from "@bod/shared";
import { buildSeedanceScenePrompt } from "../prompts";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { measureOperation } from "../services/observability";
import type {
  MiMoProvider,
  DeepSeekProvider,
  OrchestratorInput,
  OrchestratorOutput,
  StepTiming,
  VideoGenerationPrep,
  VideoUnderstandingOutput,
  MaterialUnderstandingOutput,
  TransferPlanningOutput,
} from "../providers/types";
import {
  OrchestratorOutputSchema,
  VideoGenerationPrepSchema,
} from "../providers/types";

// ── AI Orchestrator ────────────────────────────────────────────
// 多模型编排器：串行执行 5 步 AI 视频创作流水线。
//
//   1. sampleVideoUnderstanding  — MiMo 视频理解
//   2. structureAnalysis         — MiMo 结构分析
//   3. materialUnderstanding     — DeepSeek 素材理解
//   4. transferPlanning          — DeepSeek 迁移规划
//   5. videoGenerationPrep       — 纯数据变换（准备 Seedance 参数）
//
// 每步的输出经过 Zod 校验后才进入下一步。
// 任何失败都返回结构化错误，不会崩溃。

// ── Step 5: Video Generation Prep ───────────────────────────────

function buildVideoGenerationPrep(
  timeline: GeneratedTimeline,
): VideoGenerationPrep {
  const scenesForGeneration = timeline.scenes.map((scene) => ({
    sceneId: scene.id,
    sceneTitle: scene.title,
    prompt: buildSeedanceScenePrompt(
      scene.script,
      scene.visualDirection,
      scene.packaging,
    ),
    durationSeconds: scene.durationSeconds,
    ratio: "16:9",
    sourceSlotPhase: scene.id.split("-").slice(1).join("-"),
  }));

  return VideoGenerationPrepSchema.parse({
    readyForGeneration: true,
    scenesForGeneration,
    estimatedTotalDuration: timeline.totalDurationSeconds,
    notes: [
      `准备 ${scenesForGeneration.length} 个 Seedance 生成任务`,
      `预估总时长: ${timeline.totalDurationSeconds}s`,
      "实际 Seedance 调用在 Issue #49 中实现",
    ],
  });
}

// ── 计时工具 ────────────────────────────────────────────────────

function timing(stepName: string, durationMs: number): StepTiming {
  return { stepName, durationMs };
}

type PipelineContext = {
  input: OrchestratorInput;
  videoUnderstanding?: VideoUnderstandingOutput;
  structure?: ViralStructure;
  materialUnderstanding?: MaterialUnderstandingOutput;
  transferPlan?: TransferPlanningOutput;
  knowledgeMatches: Awaited<ReturnType<typeof rankKnowledgeCases>>;
};

function contentTags(input: OrchestratorInput): string[] {
  return [
    input.sampleName,
    input.brief.title,
    input.brief.goal,
    input.brief.keyMessage,
    input.brief.sourceText ?? "",
    ...input.materials.flatMap((material) => [
      material.label,
      material.description,
      ...material.tags,
    ]),
  ].filter((item) => item.trim().length > 0);
}

// ── 安全执行步骤 ────────────────────────────────────────────────

/**
 * 包装一个步骤执行函数，捕获错误并返回结构化结果。
 * 绝不抛出异常——所有失败都转为 { ok: false, error, failedStep }。
 */
async function safeStep<T>(
  stepName: string,
  fn: () => Promise<T>,
): Promise<
  | { ok: true; data: T; timing: StepTiming }
  | { ok: false; error: string; failedStep: string; timing: StepTiming }
> {
  const start = Date.now();
  try {
    const data = await measureOperation(stepName, fn);
    return { ok: true, data, timing: timing(stepName, Date.now() - start) };
  } catch (error) {
    const message =
      error instanceof ZodError
        ? `Schema validation failed in step "${stepName}": ${error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`
        : error instanceof Error
          ? error.message
          : `Unknown error in step "${stepName}"`;
    return {
      ok: false,
      error: message,
      failedStep: stepName,
      timing: timing(stepName, Date.now() - start),
    };
  }
}

// ── 编排器主函数 ────────────────────────────────────────────────

export async function runOrchestrator(options: {
  mimo: MiMoProvider;
  deepseek: DeepSeekProvider;
  input: OrchestratorInput;
}): Promise<OrchestratorOutput> {
  const { mimo, deepseek, input } = options;
  const timings: StepTiming[] = [];
  const context: PipelineContext = {
    input,
    knowledgeMatches: [],
  };

  // Step 1: Video Understanding (MiMo)
  const step1 = await safeStep("sampleVideoUnderstanding", () =>
    mimo.understandVideo({
      sampleName: input.sampleName,
      templateId: input.templateId,
      videoFilePath: input.videoFilePath,
      durationSeconds: input.durationSeconds,
      videoMetadata: input.videoMetadata,
    }),
  );
  timings.push(step1.timing);
  if (!step1.ok) {
    return {
      ok: false,
      error: step1.error,
      failedStep: step1.failedStep,
      timing: timings,
    } satisfies OrchestratorOutput;
  }
  context.videoUnderstanding = step1.data;

  // Step 2: Structure Analysis (MiMo)
  const step2 = await safeStep("structureAnalysis", () =>
    mimo.analyzeStructure({
      videoUnderstanding: step1.data,
      templateId: input.templateId,
      sampleName: input.sampleName,
      durationSeconds: input.durationSeconds,
    }),
  );
  timings.push(step2.timing);
  if (!step2.ok) {
    return {
      ok: false,
      videoUnderstanding: step1.data,
      error: step2.error,
      failedStep: step2.failedStep,
      timing: timings,
    } satisfies OrchestratorOutput;
  }
  context.structure = step2.data;
  context.knowledgeMatches = rankKnowledgeCases(await loadKnowledgeCases(), {
    templateId: input.templateId,
    contentTags: contentTags(input),
    goal: input.brief.goal,
    materialTypes: [
      ...new Set(input.materials.map((material) => material.type)),
    ],
    limit: 3,
  });

  // Step 3: Material Understanding (DeepSeek)
  const step3 = await safeStep("materialUnderstanding", () =>
    deepseek.understandMaterials({
      materials: input.materials,
      structure: context.structure!,
      brief: input.brief,
    }),
  );
  timings.push(step3.timing);
  if (!step3.ok) {
    return {
      ok: false,
      videoUnderstanding: step1.data,
      structure: step2.data,
      error: step3.error,
      failedStep: step3.failedStep,
      timing: timings,
    } satisfies OrchestratorOutput;
  }
  context.materialUnderstanding = step3.data;

  // Step 4: Transfer Planning (DeepSeek)
  const step4 = await safeStep("transferPlanning", () =>
    deepseek.planTransfer({
      structure: context.structure!,
      brief: input.brief,
      materialUnderstanding: context.materialUnderstanding!,
      options: input.options,
      knowledgeMatches: context.knowledgeMatches,
    }),
  );
  timings.push(step4.timing);
  if (!step4.ok) {
    return {
      ok: false,
      videoUnderstanding: step1.data,
      structure: step2.data,
      materialUnderstanding: step3.data,
      error: step4.error,
      failedStep: step4.failedStep,
      timing: timings,
    } satisfies OrchestratorOutput;
  }
  context.transferPlan = step4.data;

  // Step 5: Video Generation Prep (pure transform)
  const step5Start = Date.now();
  const videoGenerationPrep = buildVideoGenerationPrep(
    context.transferPlan.timeline,
  );
  timings.push(timing("videoGenerationPrep", Date.now() - step5Start));

  return OrchestratorOutputSchema.parse({
    ok: true,
    videoUnderstanding: step1.data,
    structure: step2.data,
    materialUnderstanding: step3.data,
    transferPlan: context.transferPlan,
    videoGenerationPrep,
    timing: timings,
  });
}
