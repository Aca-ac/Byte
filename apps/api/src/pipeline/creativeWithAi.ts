import {
  ExecutablePlanSchema,
  GenerationOptionsSchema,
  MaterialDiagnosisSchema,
  StoryboardDraftSchema,
  rankKnowledgeCases,
  type ContentBrief,
  type ExecutablePlan,
  type GapReport,
  type GeneratedTimeline,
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

  return { transfer, matches };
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
  } catch {
    return buildStoryboard(input);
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
  } catch {
    return buildDiagnosis(storyboard, materials);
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
    const routeLabels = {
      reuse: "复用素材",
      crop: "裁切放大",
      packaging: "字幕包装",
      aigc: "AI 生成镜头",
      "dynamic-card": "动态卡片",
      compose: "成片拼接",
    } as const;

    const routes = transfer.timeline.scenes.map((scene) => {
      const diag = diagnosis.items.find(
        (item) =>
          item.sceneId === scene.id ||
          item.sceneId === scene.id.replace(/^scene-/, "draft-"),
      );
      const route =
        diag?.status === "covered"
          ? "reuse"
          : diag?.status === "packaging"
            ? "packaging"
            : diag?.status === "weak-match"
              ? "crop"
              : "aigc";
      return {
        sceneId: scene.id,
        route,
        label: routeLabels[route],
        reason: diag?.impact ?? "由 DeepSeek 规划",
      };
    });

    return ExecutablePlanSchema.parse({
      id: `plan-${storyboard.id}`,
      storyboardId: storyboard.id,
      diagnosisId: diagnosis.id,
      timeline: transfer.timeline,
      generationRoutes: routes,
      status: "ready",
    });
  } catch {
    return buildExecutablePlan(storyboard, diagnosis);
  }
}
