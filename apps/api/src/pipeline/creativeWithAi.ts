import {
  ExecutablePlanSchema,
  GenerationOptionsSchema,
  MaterialDiagnosisSchema,
  SceneGenerationPlanSchema,
  StoryboardDraftSchema,
  rankKnowledgeCases,
  type ContentBrief,
  type ExpectedGenerationOutput,
  type ExecutablePlan,
  type GapReport,
  type GeneratedTimeline,
  type GenerationRoute,
  type MaterialAsset,
  type MaterialDiagnosis,
  type MaterialDiagnosisStatus,
  type StoryboardDraft,
  type ViralStructure,
} from "@bod/shared";
import { isDeepSeekConfigured } from "../config/runtimeConfigStore";
import { resolveDeepSeekProvider } from "../providers/resolveProviders";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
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

function routeForDiagnosis(status: MaterialDiagnosisStatus | undefined): GenerationRoute {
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

function routeParams(route: GenerationRoute, scene: GeneratedTimeline["scenes"][number]) {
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
      sourceSlotIds: scene.sourceSlotIds.length > 0 ? scene.sourceSlotIds : [slot.id],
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

async function planWithDeepSeek(input: {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
}) {
  const deepseek = resolveDeepSeekProvider();
  const cases = await loadKnowledgeCases();
  const matches = rankKnowledgeCases(cases, {
    templateId: input.structure.templateId,
    contentTags: contentTags(input.brief, input.materials),
    goal: input.brief.goal,
    materialTypes: [...new Set(input.materials.map((m) => m.type))],
    limit: 3,
  });

  const materialUnderstanding = await deepseek.understandMaterials({
    materials: input.materials,
    structure: input.structure,
    brief: input.brief,
  });

  const transfer = await deepseek.planTransfer({
    structure: input.structure,
    brief: input.brief,
    materialUnderstanding,
    options: GenerationOptionsSchema.parse({}),
    knowledgeMatches: matches,
  });

  return { transfer, matches, materialUnderstanding };
}

function transferToExecutablePlan(
  storyboard: StoryboardDraft,
  diagnosis: MaterialDiagnosis,
  transfer: Awaited<ReturnType<typeof planWithDeepSeek>>["transfer"],
): ExecutablePlan {
  const routes = transfer.timeline.scenes.map((scene) => {
    const diag = diagnosis.items.find(
      (item) =>
        item.sceneId === scene.id ||
        item.sceneId === scene.id.replace(/^scene-/, "draft-"),
    );
    const route = routeForDiagnosis(diag?.status);
    return SceneGenerationPlanSchema.parse({
      sceneId: scene.id,
      route,
      inputAssets: scene.materialAssetIds,
      params: routeParams(route, scene),
      expectedOutput: expectedOutput(route),
      fallbackRoute: "remotion-composite",
      displayLabel: routeLabel(route),
      reason: diag?.impact ?? "由 DeepSeek 规划",
      packagingAtoms: scene.packaging.map((label, index) => ({
        id: `${scene.id}-packaging-${index + 1}`,
        kind: label.includes("标题") ? "title-card" : "subtitle-style",
        label,
        description: `用于「${scene.script}」的${label}包装。`,
        params: {},
      })),
      knowledgeCaseIds: storyboard.knowledgeMatches.map((match) => match.caseId),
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
  const message =
    error instanceof Error ? error.message : "AI planning failed";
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
    assumptions: [
      `AI planning fallback: ${reason}`,
      ...storyboard.assumptions,
    ],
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

export async function buildCreativePipelineWithOptionalAi(input: {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
}): Promise<{
  storyboard: StoryboardDraft;
  diagnosis: MaterialDiagnosis;
  executablePlan: ExecutablePlan;
}> {
  if (isDeepSeekConfigured()) {
    try {
      const context = await planWithDeepSeek(input);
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
      return {
        storyboard,
        diagnosis,
        executablePlan: transferToExecutablePlan(
          storyboard,
          diagnosis,
          context.transfer,
        ),
      };
    } catch (error) {
      const reason = messageFromError(error);
      const storyboard = withFallbackAssumption(
        await buildStoryboard(input),
        reason,
      );
      const diagnosis = buildDiagnosis(storyboard, input.materials);
      return {
        storyboard,
        diagnosis,
        executablePlan: withFallbackValidationNote(
          buildExecutablePlan(storyboard, diagnosis),
          reason,
        ),
      };
    }
  }

  const storyboard = await buildStoryboard(input);
  const diagnosis = buildDiagnosis(storyboard, input.materials);
  return {
    storyboard,
    diagnosis,
    executablePlan: buildExecutablePlan(storyboard, diagnosis),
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
    return transferToExecutablePlan(storyboard, diagnosis, transfer);
  } catch (error) {
    return withFallbackValidationNote(
      buildExecutablePlan(storyboard, diagnosis),
      messageFromError(error),
    );
  }
}
