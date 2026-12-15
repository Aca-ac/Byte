import { linkRun, traceFallback } from "../services/diagnostics";
import { createHash, randomUUID } from "node:crypto";
import {
  CreativeRunSchema,
  ExecutablePlanSchema,
  GenerationOptionsSchema,
  MaterialDiagnosisSchema,
  SceneGenerationPlanSchema,
  StoryboardDraftSchema,
  rankKnowledgeCases,
  type AiPipelineRun,
  type ContentBrief,
  type CreativeRun,
  type ExpectedGenerationOutput,
  type ExecutablePlan,
  type GapReport,
  type GeneratedTimeline,
  type GenerationRoute,
  type MaterialAsset,
  type MaterialDiagnosis,
  type MaterialDiagnosisStatus,
  type MaterialUnderstandingOutput,
  type StoryboardDraft,
  type ViralStructure,
  type CreativeStreamEvent,
} from "@bod/shared";
import { isDeepSeekConfigured } from "../config/runtimeConfigStore";
import type { SceneRoutePlan } from "../providers/coerceModelOutput";
import {
  getMiMoProviderIfConfigured,
  resolveDeepSeekProvider,
} from "../providers/resolveProviders";
import type { DeepSeekProvider } from "../providers/types";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { incrementMetric, measureOperation } from "../services/observability";
import { providerRequestContext } from "../providers/requestContext";
import {
  buildDiagnosis,
  buildExecutablePlan,
  buildStoryboard,
} from "./creativeRules";

function contentTags(brief: ContentBrief, materials: MaterialAsset[]) {
  return [
    brief.title ?? "",
    brief.goal ?? "",
    brief.keyMessage ?? "",
    brief.sourceText ?? "",
    ...materials.flatMap((material) => [
      material.label,
      material.description,
      ...material.tags,
    ]),
  ].filter((item) => item.trim().length > 0);
}

function gapStatusForSlot(
  missing: GapReport["missingSlots"][number] | undefined,
): MaterialDiagnosisStatus {
  if (!missing) return "covered";
  if (missing.suggestedStrategy === "aigc") return "ai-assist";
  if (missing.suggestedStrategy === "packaging") return "packaging";
  if (missing.severity === "medium") return "weak-match";
  return "missing";
}

function routeForDiagnosis(
  status: MaterialDiagnosisStatus | undefined,
): GenerationRoute {
  if (status === "covered") return "material-reuse";
  if (status === "weak-match") return "crop-zoom";
  if (status === "packaging") return "subtitle-packaging";
  if (status === "ai-assist" || status === "missing") return "seedance-video";
  return "remotion-composite";
}

function routeLabel(route: GenerationRoute): string {
  const labels: Record<GenerationRoute, string> = {
    "material-reuse": "素材复用",
    "crop-zoom": "裁切推近",
    "subtitle-packaging": "字幕包装",
    "dynamic-card": "动态卡片",
    "seedance-video": "AI 视频生成",
    "remotion-composite": "合成渲染",
    "hyperframes-html": "文字动画",
    hybrid: "混合生成",
  };
  return labels[route];
}

function expectedOutput(route: GenerationRoute): ExpectedGenerationOutput {
  const outputs: Record<GenerationRoute, ExpectedGenerationOutput> = {
    "material-reuse": "reused-asset",
    "crop-zoom": "edited-clip",
    "subtitle-packaging": "subtitle-track",
    "dynamic-card": "motion-card",
    "seedance-video": "generated-video",
    "remotion-composite": "rendered-composite",
    "hyperframes-html": "html-render",
    hybrid: "hybrid-artifact",
  };
  return outputs[route];
}

function routeParams(
  route: GenerationRoute,
  scene: GeneratedTimeline["scenes"][number],
) {
  const base = {
    title: scene.title,
    script: scene.script,
    durationSeconds: scene.durationSeconds,
    visualDirection: scene.visualDirection,
  };
  if (route === "seedance-video") {
    return {
      ...base,
      prompt: `${scene.visualDirection}。字幕文案：${scene.script}`,
    };
  }
  if (route === "crop-zoom") {
    return {
      ...base,
      crop: "center",
      zoom: 1.15,
      prompt: scene.visualDirection,
    };
  }
  if (route === "subtitle-packaging") {
    return {
      ...base,
      subtitleStyle: scene.packaging.join("、") || "重点字幕",
    };
  }
  if (route === "hyperframes-html") {
    return {
      ...base,
      htmlTemplate: "text-card",
      copy: scene.script,
    };
  }
  return {
    ...base,
    composition: "TimelineComposition",
  };
}

function timelineToStoryboard(
  structure: ViralStructure,
  brief: ContentBrief,
  timeline: GeneratedTimeline,
  knowledgeMatches: Awaited<ReturnType<typeof rankKnowledgeCases>>,
): StoryboardDraft {
  const scenes = timeline.scenes.map((scene, index) => {
    const slot = structure.slots[index % structure.slots.length];
    return {
      id: scene.id.startsWith("draft-") ? scene.id : `draft-${scene.id}`,
      purpose: scene.title,
      startSeconds: scene.startSeconds,
      durationSeconds: scene.durationSeconds,
      visualDirection: scene.visualDirection,
      subtitleDraft: scene.script,
      requiredAssetTypes: slot.requiredAssetTypes,
      referenceSource: `参考结构片段：${slot.role}`,
      sourceSlotIds:
        scene.sourceSlotIds.length > 0 ? scene.sourceSlotIds : [slot.id],
      knowledgeCaseIds: knowledgeMatches.map((match) => match.case.id),
    };
  });

  const totalDuration = Math.min(
    30,
    Math.max(15, timeline.totalDurationSeconds),
  );

  return StoryboardDraftSchema.parse({
    id: `storyboard-${brief.id}-${Date.now()}`,
    title: timeline.title || `${brief.title} 分镜草案`,
    totalDurationSeconds: totalDuration,
    scenes,
    knowledgeMatches: knowledgeMatches.map((match) => ({
      caseId: match.case.id,
      title: match.case.title,
      score: match.score,
      reason: match.reason,
    })),
    assumptions: ["由 DeepSeek 迁移规划生成"],
  });
}

function gapReportToDiagnosis(
  storyboard: StoryboardDraft,
  gapReport: GapReport,
): MaterialDiagnosis {
  const items = storyboard.scenes.map((scene) => {
    const missing = gapReport.missingSlots.find((slot) =>
      scene.sourceSlotIds.includes(slot.slotId),
    );
    const status = gapStatusForSlot(missing);

    return {
      sceneId: scene.id,
      status,
      impact: missing ? missing.reason : "素材可支撑该分镜。",
      recommendedActions:
        status === "covered"
          ? (["reuse"] as const)
          : status === "packaging"
            ? (["packaging", "copywriting"] as const)
            : status === "ai-assist"
              ? (["aigc", "packaging"] as const)
              : (["upload", "aigc"] as const),
      materialAssetIds: gapReport.reusableAssets
        .filter((asset) => scene.sourceSlotIds.includes(asset.slotId))
        .map((asset) => asset.assetId),
    };
  });

  const scoreFor = (status: MaterialDiagnosisStatus) => {
    if (status === "covered") return 1;
    if (status === "weak-match") return 0.55;
    if (status === "packaging") return 0.4;
    if (status === "ai-assist") return 0.35;
    return 0;
  };

  return MaterialDiagnosisSchema.parse({
    id: `diagnosis-${storyboard.id}`,
    storyboardId: storyboard.id,
    coverageScore:
      items.length > 0
        ? Number(
            (
              items.reduce((sum, item) => sum + scoreFor(item.status), 0) /
              items.length
            ).toFixed(2),
          )
        : gapReport.coverageScore,
    items,
  });
}

/**
 * Material understanding: prefer MiMo (multimodal — it actually *sees* the
 * user's uploaded covers/images) when configured, falling back to DeepSeek's
 * text-only analysis. This is what grounds the plan in the user's real
 * materials instead of replaying the reference video's subject matter.
 */
async function understandMaterialsBestEffort(input: {
  deepseek: DeepSeekProvider;
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
}): Promise<{
  materialUnderstanding: MaterialUnderstandingOutput;
  provider: string;
}> {
  const understandingInput = {
    materials: input.materials,
    structure: input.structure,
    brief: input.brief,
  };

  // Only route to MiMo when there is actually an image for it to *see* —
  // otherwise the multimodal call buys nothing over DeepSeek's text analysis.
  const hasImageMaterial = input.materials.some(
    (material) => material.type === "image",
  );
  const mimo = getMiMoProviderIfConfigured();
  if (mimo?.understandMaterials && hasImageMaterial) {
    try {
      const materialUnderstanding =
        await mimo.understandMaterials(understandingInput);
      return { materialUnderstanding, provider: "mimo" };
    } catch {
      // Fall through to DeepSeek's text-only understanding.
    }
  }

  const materialUnderstanding =
    await input.deepseek.understandMaterials(understandingInput);
  return { materialUnderstanding, provider: "deepseek" };
}

async function planWithDeepSeek(
  input: {
    structure: ViralStructure;
    brief: ContentBrief;
    materials: MaterialAsset[];
    memory?: import("@bod/shared").PlanningMemory;
  },
  onEvent?: (event: CreativeStreamEvent) => Promise<void>,
) {
  const deepseek = resolveDeepSeekProvider();
  const cases = await loadKnowledgeCases();
  const matches = rankKnowledgeCases(cases, {
    templateId: input.structure.templateId,
    contentTags: contentTags(input.brief, input.materials),
    goal: input.brief.goal,
    materialTypes: [...new Set(input.materials.map((m) => m.type))],
    limit: 3,
  });

  const materialStartedAt = new Date().toISOString();
  await onEvent?.({ type: "stage", payload: "material-understanding" });
  const { materialUnderstanding, provider: materialUnderstandingProvider } =
    await measureOperation("material-understanding", () =>
      understandMaterialsBestEffort({
        deepseek,
        structure: input.structure,
        brief: input.brief,
        materials: input.materials,
      }),
    );

  const materialCompletedAt = new Date().toISOString();
  const transferStartedAt = new Date().toISOString();
  await onEvent?.({ type: "stage", payload: "transfer-planning" });
  const planningInput = {
    structure: input.structure,
    brief: input.brief,
    materialUnderstanding,
    options: GenerationOptionsSchema.parse({}),
    knowledgeMatches: matches,
    memory: input.memory,
  };
  const transfer = await measureOperation("transfer-planning", async () => {
    if (!onEvent || !deepseek.planTransferStream)
      return deepseek.planTransfer(planningInput);
    let gapReport: GapReport | undefined;
    let timeline: GeneratedTimeline | undefined;
    for await (const event of deepseek.planTransferStream(planningInput)) {
      if (event.type === "gapReport") gapReport = event.payload;
      if (event.type === "timeline") timeline = event.payload;
      if (event.type === "scene") await onEvent(event);
    }
    if (!gapReport || !timeline) throw new Error("Incomplete planning stream");
    return { gapReport, timeline };
  });

  const stageTimes: Partial<
    Record<AiPipelineRun["stage"], { startedAt: string; completedAt: string }>
  > = {
    "material-understanding": {
      startedAt: materialStartedAt,
      completedAt: materialCompletedAt,
    },
    "transfer-planning": {
      startedAt: transferStartedAt,
      completedAt: new Date().toISOString(),
    },
  };
  return {
    transfer,
    matches,
    materialUnderstanding,
    materialUnderstandingProvider,
    stageTimes,
  };
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(
      ([key, entryValue]) =>
        `${JSON.stringify(key)}:${stableStringify(entryValue)}`,
    );
  return `{${entries.join(",")}}`;
}

function inputHash(input: unknown): string {
  return createHash("sha256")
    .update(stableStringify(input))
    .digest("hex")
    .slice(0, 16);
}

function createRunId(): string {
  return `creative-run-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

function createStage(input: {
  runId: string;
  stage: AiPipelineRun["stage"];
  status: AiPipelineRun["status"];
  provider: string;
  input: unknown;
  output?: unknown;
  error?: string;
  fallbackReason?: string;
  fallbackUsed?: boolean;
  progress?: number;
}): AiPipelineRun {
  const timestamp = new Date().toISOString();
  return {
    id: `${input.runId}-${input.stage}`,
    stage: input.stage,
    status: input.status,
    provider: input.provider,
    createdAt: timestamp,
    updatedAt: timestamp,
    startedAt: timestamp,
    completedAt: ["succeeded", "failed", "fallback", "skipped"].includes(
      input.status,
    )
      ? timestamp
      : undefined,
    progress:
      input.progress ??
      (input.status === "succeeded" || input.status === "fallback" ? 100 : 0),
    inputHash: inputHash(input.input),
    output: input.output,
    error: input.error,
    fallbackUsed: input.fallbackUsed ?? input.status === "fallback",
    fallbackReason: input.fallbackReason,
  };
}

function baseStages(input: {
  runId: string;
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
}): AiPipelineRun[] {
  return [
    createStage({
      runId: input.runId,
      stage: "reference-analysis",
      status: "succeeded",
      provider: input.structure.analysisSource ?? "imported",
      input: {
        structureId: input.structure.id,
        sourceVideoName: input.structure.sourceVideoName,
      },
      output: {
        structureId: input.structure.id,
        analysisSource: input.structure.analysisSource ?? "imported",
        slotCount: input.structure.slots.length,
      },
    }),
    createStage({
      runId: input.runId,
      stage: "brief-completion",
      status: "succeeded",
      provider: "user-input",
      input: {
        briefId: input.brief.id,
        materialCount: input.materials.length,
      },
      output: {
        briefId: input.brief.id,
        title: input.brief.title,
      },
    }),
  ];
}

function buildCreativeRun(input: {
  runId: string;
  status: CreativeRun["status"];
  stages: AiPipelineRun[];
  storyboard: StoryboardDraft;
  diagnosis: MaterialDiagnosis;
  executablePlan: ExecutablePlan;
  fallbackReason?: string;
}): CreativeRun {
  const createdAt = input.stages[0]?.createdAt ?? new Date().toISOString();
  const updatedAt =
    input.stages[input.stages.length - 1]?.updatedAt ?? createdAt;
  return CreativeRunSchema.parse({
    id: input.runId,
    status: input.status,
    createdAt,
    updatedAt,
    stages: input.stages,
    storyboard: input.storyboard,
    diagnosis: input.diagnosis,
    executablePlan: input.executablePlan,
    fallbackUsed:
      input.status === "fallback" ||
      input.stages.some((stage) => stage.fallbackUsed),
    fallbackReason: input.fallbackReason,
  });
}

function successStages(input: {
  runId: string;
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  context: Awaited<ReturnType<typeof planWithDeepSeek>>;
  storyboard: StoryboardDraft;
  diagnosis: MaterialDiagnosis;
  executablePlan: ExecutablePlan;
}): AiPipelineRun[] {
  const stages: AiPipelineRun[] = [
    ...baseStages(input),
    createStage({
      runId: input.runId,
      stage: "material-understanding",
      status: "succeeded",
      provider: input.context.materialUnderstandingProvider,
      input: {
        materialIds: input.materials.map((material) => material.id),
        structureId: input.structure.id,
        briefId: input.brief.id,
      },
      output: {
        id: input.context.materialUnderstanding.id,
        coverageScore: input.context.materialUnderstanding.coverageScore,
        gapCount: input.context.materialUnderstanding.materialGaps.length,
      },
    }),
    createStage({
      runId: input.runId,
      stage: "transfer-planning",
      status: "succeeded",
      provider: "deepseek",
      input: {
        materialUnderstandingId: input.context.materialUnderstanding.id,
        knowledgeCaseIds: input.context.matches.map((match) => match.case.id),
      },
      output: {
        gapReportId: input.context.transfer.gapReport.id,
        timelineId: input.context.transfer.timeline.id,
        sceneCount: input.context.transfer.timeline.scenes.length,
      },
    }),
    createStage({
      runId: input.runId,
      stage: "storyboard",
      status: "succeeded",
      provider: "deepseek",
      input: { timelineId: input.context.transfer.timeline.id },
      output: {
        storyboardId: input.storyboard.id,
        sceneCount: input.storyboard.scenes.length,
      },
    }),
    createStage({
      runId: input.runId,
      stage: "asset-diagnosis",
      status: "succeeded",
      provider: "deepseek",
      input: {
        storyboardId: input.storyboard.id,
        gapReportId: input.context.transfer.gapReport.id,
      },
      output: {
        diagnosisId: input.diagnosis.id,
        coverageScore: input.diagnosis.coverageScore,
      },
    }),
    createStage({
      runId: input.runId,
      stage: "executable-plan",
      status: "succeeded",
      provider: "deepseek",
      input: {
        storyboardId: input.storyboard.id,
        diagnosisId: input.diagnosis.id,
      },
      output: {
        planId: input.executablePlan.id,
        routeCount: input.executablePlan.generationRoutes.length,
      },
    }),
  ];
  return stages.map((stage) => ({
    ...stage,
    ...input.context.stageTimes[stage.stage],
  }));
}

function fallbackStages(input: {
  runId: string;
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  storyboard: StoryboardDraft;
  diagnosis: MaterialDiagnosis;
  executablePlan: ExecutablePlan;
  reason: string;
}): AiPipelineRun[] {
  const base = baseStages(input);
  const fallbackInput = {
    structureId: input.structure.id,
    briefId: input.brief.id,
    materialIds: input.materials.map((material) => material.id),
  };
  return [
    ...base,
    createStage({
      runId: input.runId,
      stage: "material-understanding",
      status: "fallback",
      provider: "deterministic",
      input: fallbackInput,
      output: { materialCount: input.materials.length },
      fallbackReason: input.reason,
      error: input.reason,
    }),
    createStage({
      runId: input.runId,
      stage: "transfer-planning",
      status: "fallback",
      provider: "deterministic",
      input: fallbackInput,
      output: { timelineId: input.executablePlan.timeline.id },
      fallbackReason: input.reason,
      error: input.reason,
    }),
    createStage({
      runId: input.runId,
      stage: "storyboard",
      status: "fallback",
      provider: "deterministic",
      input: fallbackInput,
      output: { storyboardId: input.storyboard.id },
      fallbackReason: input.reason,
      error: input.reason,
    }),
    createStage({
      runId: input.runId,
      stage: "asset-diagnosis",
      status: "fallback",
      provider: "deterministic",
      input: { storyboardId: input.storyboard.id },
      output: { diagnosisId: input.diagnosis.id },
      fallbackReason: input.reason,
      error: input.reason,
    }),
    createStage({
      runId: input.runId,
      stage: "executable-plan",
      status: "fallback",
      provider: "deterministic",
      input: {
        storyboardId: input.storyboard.id,
        diagnosisId: input.diagnosis.id,
      },
      output: { planId: input.executablePlan.id },
      fallbackReason: input.reason,
      error: input.reason,
    }),
  ];
}

/**
 * Match a timeline scene to its diagnosis item. The storyboard prefixes scene
 * ids with `draft-` (keeping the full original id), so we try every form.
 */
function findSceneDiagnosis(
  diagnosis: MaterialDiagnosis,
  sceneId: string,
): MaterialDiagnosis["items"][number] | undefined {
  const candidates = [
    sceneId,
    `draft-${sceneId}`,
    sceneId.replace(/^scene-/, "draft-"),
  ];
  return diagnosis.items.find((item) => candidates.includes(item.sceneId));
}

/**
 * Ask DeepSeek to act as the workflow director, choosing a generation route per
 * scene. Best-effort: any failure (unconfigured, network, unparseable) returns
 * null so the deterministic per-diagnosis router stays in charge.
 */
async function planSceneRoutesWithDeepSeek(input: {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  timeline: GeneratedTimeline;
  diagnosis: MaterialDiagnosis;
}): Promise<SceneRoutePlan[] | null> {
  const deepseek = resolveDeepSeekProvider();
  if (!deepseek.planSceneRoutes) return null;

  const assetById = new Map(input.materials.map((asset) => [asset.id, asset]));
  const scenes = input.timeline.scenes.map((scene) => {
    const status =
      findSceneDiagnosis(input.diagnosis, scene.id)?.status ?? "covered";
    const availableAssetTypes = [
      ...new Set(
        scene.materialAssetIds
          .map((id) => assetById.get(id)?.type)
          .filter((type): type is MaterialAsset["type"] => Boolean(type)),
      ),
    ];
    return {
      sceneId: scene.id,
      title: scene.title,
      script: scene.script,
      visualDirection: scene.visualDirection,
      durationSeconds: scene.durationSeconds,
      packaging: scene.packaging,
      diagnosisStatus: status,
      availableAssetIds: scene.materialAssetIds,
      availableAssetTypes,
    };
  });

  try {
    return await deepseek.planSceneRoutes({
      templateId: input.structure.templateId,
      briefTitle: input.brief.title,
      briefGoal: input.brief.goal,
      briefKeyMessage: input.brief.keyMessage,
      structureTitle: input.structure.title,
      scenes,
    });
  } catch {
    return null;
  }
}

function transferToExecutablePlan(
  storyboard: StoryboardDraft,
  diagnosis: MaterialDiagnosis,
  transfer: Awaited<ReturnType<typeof planWithDeepSeek>>["transfer"],
  routePlan?: SceneRoutePlan[] | null,
): ExecutablePlan {
  const routeByScene = new Map(
    (routePlan ?? []).map((plan) => [plan.sceneId, plan]),
  );
  const routes = transfer.timeline.scenes.map((scene) => {
    const diag = findSceneDiagnosis(diagnosis, scene.id);
    // The LLM workflow director chooses the route when available; otherwise the
    // deterministic diagnosis-based router decides.
    const llm = routeByScene.get(scene.id);
    const route = llm?.route ?? routeForDiagnosis(diag?.status);
    const params: Record<string, unknown> = { ...routeParams(route, scene) };
    if (route === "seedance-video" && llm?.seedancePrompt) {
      params.seedancePrompt = llm.seedancePrompt;
    }
    return SceneGenerationPlanSchema.parse({
      sceneId: scene.id,
      route,
      inputAssets: scene.materialAssetIds,
      params,
      expectedOutput: expectedOutput(route),
      fallbackRoute: "remotion-composite",
      displayLabel: routeLabel(route),
      reason: llm?.reason ?? diag?.impact ?? "由 DeepSeek 规划",
      packagingAtoms: scene.packaging.map((label, index) => ({
        id: `${scene.id}-packaging-${index + 1}`,
        kind: label.includes("标题") ? "title-card" : "subtitle-style",
        label,
        description: `用于「${scene.script}」的${label}包装。`,
        params: {},
      })),
      knowledgeCaseIds: storyboard.knowledgeMatches.map(
        (match) => match.caseId,
      ),
    });
  });

  return ExecutablePlanSchema.parse({
    id: `plan-${storyboard.id}`,
    storyboardId: storyboard.id,
    diagnosisId: diagnosis.id,
    timeline: transfer.timeline,
    generationRoutes: routes,
    status: "ready",
  });
}

function messageFromError(error: unknown): string {
  const message = error instanceof Error ? error.message : "AI planning failed";
  return message
    .replace(/\bDeepSeek\b/gi, "AI planning service")
    .replace(/\bMiMo\b/gi, "video analysis service");
}

function withFallbackAssumption(
  storyboard: StoryboardDraft,
  reason: string,
): StoryboardDraft {
  return StoryboardDraftSchema.parse({
    ...storyboard,
    assumptions: [`AI planning fallback: ${reason}`, ...storyboard.assumptions],
  });
}

function withFallbackValidationNote(
  plan: ExecutablePlan,
  reason: string,
): ExecutablePlan {
  return ExecutablePlanSchema.parse({
    ...plan,
    timeline: {
      ...plan.timeline,
      validationNotes: [
        `AI planning fallback: ${reason}`,
        ...plan.timeline.validationNotes,
      ],
    },
  });
}

function withFallbackDiagnosisImpact(
  diagnosis: MaterialDiagnosis,
  reason: string,
): MaterialDiagnosis {
  return MaterialDiagnosisSchema.parse({
    ...diagnosis,
    items: diagnosis.items.map((item, index) => ({
      ...item,
      impact:
        index === 0
          ? `AI planning fallback: ${reason}. ${item.impact}`
          : item.impact,
    })),
  });
}

export async function buildCreativePipelineWithOptionalAi(
  input: {
    structure: ViralStructure;
    brief: ContentBrief;
    materials: MaterialAsset[];
    memory?: import("@bod/shared").PlanningMemory;
  },
  onEvent?: (event: CreativeStreamEvent) => Promise<void>,
): Promise<{
  storyboard: StoryboardDraft;
  diagnosis: MaterialDiagnosis;
  executablePlan: ExecutablePlan;
  run: CreativeRun;
}> {
  const runId = createRunId();
  linkRun(runId);
  if (isDeepSeekConfigured()) {
    try {
      const context = await planWithDeepSeek(input, onEvent);
      const storyboard = timelineToStoryboard(
        input.structure,
        input.brief,
        context.transfer.timeline,
        context.matches,
      );
      const diagnosis = gapReportToDiagnosis(
        storyboard,
        context.transfer.gapReport,
      );
      await onEvent?.({ type: "stage", payload: "scene-routes" });
      const routesStartedAt = new Date().toISOString();
      const routePlan = await measureOperation("scene-routes", () =>
        planSceneRoutesWithDeepSeek({
          structure: input.structure,
          brief: input.brief,
          materials: input.materials,
          timeline: context.transfer.timeline,
          diagnosis,
        }),
      );
      context.stageTimes["executable-plan"] = {
        startedAt: routesStartedAt,
        completedAt: new Date().toISOString(),
      };
      const executablePlan = transferToExecutablePlan(
        storyboard,
        diagnosis,
        context.transfer,
        routePlan,
      );
      return {
        storyboard,
        diagnosis,
        executablePlan,
        run: buildCreativeRun({
          runId,
          status: "succeeded",
          stages: successStages({
            runId,
            ...input,
            context,
            storyboard,
            diagnosis,
            executablePlan,
          }),
          storyboard,
          diagnosis,
          executablePlan,
        }),
      };
    } catch (error) {
      if (providerRequestContext.getStore()?.signal.aborted) throw error;
      traceFallback(error);
      incrementMetric("fallbacks");
      const reason = messageFromError(error);
      const storyboard = withFallbackAssumption(
        await buildStoryboard(input),
        reason,
      );
      const diagnosis = buildDiagnosis(storyboard, input.materials);
      const executablePlan = withFallbackValidationNote(
        buildExecutablePlan(storyboard, diagnosis),
        reason,
      );
      return {
        storyboard,
        diagnosis,
        executablePlan,
        run: buildCreativeRun({
          runId,
          status: "fallback",
          stages: fallbackStages({
            runId,
            ...input,
            storyboard,
            diagnosis,
            executablePlan,
            reason,
          }),
          storyboard,
          diagnosis,
          executablePlan,
          fallbackReason: reason,
        }),
      };
    }
  }

  const reason =
    "AI planning service is not configured; deterministic planner used.";
  traceFallback(reason);
  const storyboard = await buildStoryboard(input);
  const diagnosis = buildDiagnosis(storyboard, input.materials);
  const executablePlan = buildExecutablePlan(storyboard, diagnosis);
  return {
    storyboard,
    diagnosis,
    executablePlan,
    run: buildCreativeRun({
      runId,
      status: "fallback",
      stages: fallbackStages({
        runId,
        ...input,
        storyboard,
        diagnosis,
        executablePlan,
        reason,
      }),
      storyboard,
      diagnosis,
      executablePlan,
      fallbackReason: reason,
    }),
  };
}

export async function buildStoryboardWithOptionalAi(input: {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
}): Promise<StoryboardDraft> {
  if (!isDeepSeekConfigured()) {
    return buildStoryboard(input);
  }

  try {
    const { transfer, matches } = await planWithDeepSeek(input);
    return timelineToStoryboard(
      input.structure,
      input.brief,
      transfer.timeline,
      matches,
    );
  } catch (error) {
    return withFallbackAssumption(
      await buildStoryboard(input),
      messageFromError(error),
    );
  }
}

export async function buildDiagnosisWithOptionalAi(
  storyboard: StoryboardDraft,
  materials: MaterialAsset[],
  context?: {
    structure: ViralStructure;
    brief: ContentBrief;
  },
): Promise<MaterialDiagnosis> {
  if (!isDeepSeekConfigured() || !context) {
    return buildDiagnosis(storyboard, materials);
  }

  try {
    const { transfer } = await planWithDeepSeek({
      structure: context.structure,
      brief: context.brief,
      materials,
    });
    return gapReportToDiagnosis(storyboard, transfer.gapReport);
  } catch (error) {
    return withFallbackDiagnosisImpact(
      buildDiagnosis(storyboard, materials),
      messageFromError(error),
    );
  }
}

export async function buildExecutablePlanWithOptionalAi(
  storyboard: StoryboardDraft,
  diagnosis: MaterialDiagnosis,
  context?: {
    structure: ViralStructure;
    brief: ContentBrief;
    materials: MaterialAsset[];
  },
): Promise<ExecutablePlan> {
  if (!isDeepSeekConfigured() || !context) {
    return buildExecutablePlan(storyboard, diagnosis);
  }

  try {
    const { transfer } = await planWithDeepSeek(context);
    const routePlan = await planSceneRoutesWithDeepSeek({
      structure: context.structure,
      brief: context.brief,
      materials: context.materials,
      timeline: transfer.timeline,
      diagnosis,
    });
    return transferToExecutablePlan(storyboard, diagnosis, transfer, routePlan);
  } catch (error) {
    return withFallbackValidationNote(
      buildExecutablePlan(storyboard, diagnosis),
      messageFromError(error),
    );
  }
}
