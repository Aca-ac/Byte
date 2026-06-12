import { z } from "zod";
import {
  ContentBriefSchema,
  ExecutablePlanSchema,
  MaterialDiagnosisSchema,
  StoryboardDraftSchema,
  ViralStructureSchema,
  rankKnowledgeCases,
  type DiagnosisAction,
  type ExecutablePlan,
  type MaterialAsset,
  type MaterialDiagnosis,
  type MaterialDiagnosisStatus,
  type StoryboardDraft,
  type StoryboardSceneDraft,
} from "@bod/shared";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";

type LegacyExecutableRoute =
  | "reuse"
  | "crop"
  | "packaging"
  | "aigc"
  | "dynamic-card"
  | "compose";

function idPart(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "creative"
  );
}

function materialTypes(materials: MaterialAsset[]) {
  return [...new Set(materials.map((material) => material.type))];
}

function contentTags(
  brief: { title?: string; goal?: string; keyMessage?: string; sourceText?: string },
  materials: MaterialAsset[],
) {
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

function routeForStatus(status: MaterialDiagnosisStatus): LegacyExecutableRoute {
  if (status === "covered") return "reuse";
  if (status === "weak-match") return "crop";
  if (status === "packaging") return "packaging";
  if (status === "ai-assist" || status === "missing") return "aigc";
  return "compose";
}

function actionForStatus(status: MaterialDiagnosisStatus): DiagnosisAction[] {
  if (status === "covered") return ["reuse"];
  if (status === "weak-match") return ["reuse", "packaging"];
  if (status === "packaging") return ["packaging", "copywriting"];
  if (status === "ai-assist") return ["aigc", "packaging"];
  if (status === "ignored") return ["ignore"];
  return ["upload", "aigc", "packaging"];
}

function labelForRoute(route: LegacyExecutableRoute): string {
  const labels: Record<LegacyExecutableRoute, string> = {
    reuse: "复用素材",
    crop: "裁切放大",
    packaging: "字幕包装",
    aigc: "AI 生成镜头",
    "dynamic-card": "动态卡片",
    compose: "成片拼接",
  };
  return labels[route];
}

export async function buildStoryboard(input: {
  structure: z.infer<typeof ViralStructureSchema>;
  brief: z.infer<typeof ContentBriefSchema>;
  materials: MaterialAsset[];
}): Promise<StoryboardDraft> {
  const cases = await loadKnowledgeCases();
  const matches = rankKnowledgeCases(cases, {
    templateId: input.structure.templateId,
    contentTags: contentTags(input.brief, input.materials),
    goal: input.brief.goal,
    materialTypes: materialTypes(input.materials),
    limit: 3,
  });

  const baseSlots = input.structure.slots;
  const desiredCount = Math.min(7, Math.max(5, baseSlots.length + 1));
  const duration = Math.min(30, Math.max(15, Math.round(input.structure.durationSeconds || 20)));
  const sceneDuration = Math.max(2, Math.round(duration / desiredCount));
  let start = 0;

  const scenes: StoryboardSceneDraft[] = Array.from({ length: desiredCount }).map((_, index) => {
    const slot = baseSlots[index % baseSlots.length];
    const isLast = index === desiredCount - 1;
    const remaining = duration - start;
    const currentDuration = isLast ? remaining : Math.min(sceneDuration, remaining - 2);
    const scene: StoryboardSceneDraft = {
      id: `draft-${idPart(input.brief.title)}-${index + 1}`,
      purpose: slot.role,
      startSeconds: start,
      durationSeconds: Math.max(2, currentDuration),
      visualDirection: `${slot.visualNeed}；围绕「${input.brief.keyMessage}」展开画面。`,
      subtitleDraft:
        index === 0
          ? `${input.brief.title}：为什么现在就要停下来看？`
          : `${slot.beat}：${input.brief.keyMessage}`,
      requiredAssetTypes: slot.requiredAssetTypes,
      referenceSource: `参考结构片段：${slot.role}`,
      sourceSlotIds: [slot.id],
      knowledgeCaseIds: matches.map((match) => match.case.id),
    };
    start += scene.durationSeconds;
    return scene;
  });

  return StoryboardDraftSchema.parse({
    id: `storyboard-${idPart(input.brief.id)}-${Date.now()}`,
    title: `${input.brief.title} 分镜草案`,
    totalDurationSeconds: scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0),
    scenes,
    knowledgeMatches: matches.map((match) => ({
      caseId: match.case.id,
      title: match.case.title,
      score: match.score,
      reason: match.reason,
    })),
    assumptions: ["规则版分镜草案，用于在模型未配置时保持 15-30 秒节奏。"],
  });
}

export function buildDiagnosis(
  storyboard: StoryboardDraft,
  materials: MaterialAsset[],
): MaterialDiagnosis {
  const items = storyboard.scenes.map((scene) => {
    const typeMatches = materials.filter((material) =>
      scene.requiredAssetTypes.includes(material.type),
    );
    const textFallback = materials.some((material) => material.type === "text");
    const best = typeMatches.sort((a, b) => b.strength - a.strength)[0];

    let status: MaterialDiagnosisStatus = "missing";
    if (best && best.strength >= 0.65) status = "covered";
    else if (best) status = "weak-match";
    else if (textFallback) status = "packaging";

    return {
      sceneId: scene.id,
      status,
      impact:
        status === "covered"
          ? "已有素材可以支撑这一段。"
          : status === "weak-match"
            ? "素材方向接近，但需要裁切、放大或加字幕补足。"
            : status === "packaging"
              ? "缺少核心镜头，可先用标题卡和字幕包装过渡。"
              : "关键素材缺失，可能影响理解与转化。",
      recommendedActions: actionForStatus(status),
      materialAssetIds: best ? [best.id] : [],
    };
  });

  const scoreFor = (status: MaterialDiagnosisStatus) => {
    if (status === "covered") return 1;
    if (status === "weak-match") return 0.55;
    if (status === "packaging") return 0.4;
    return 0;
  };

  return MaterialDiagnosisSchema.parse({
    id: `diagnosis-${storyboard.id}`,
    storyboardId: storyboard.id,
    coverageScore:
      items.length > 0
        ? Number((items.reduce((sum, item) => sum + scoreFor(item.status), 0) / items.length).toFixed(2))
        : 1,
    items,
  });
}

export function buildExecutablePlan(
  storyboard: StoryboardDraft,
  diagnosis: MaterialDiagnosis,
): ExecutablePlan {
  const diagnosisByScene = new Map(diagnosis.items.map((item) => [item.sceneId, item]));
  const scenes = storyboard.scenes.map((scene) => {
    const item = diagnosisByScene.get(scene.id);
    const route = routeForStatus(item?.status ?? "missing");
    return {
      id: scene.id.replace(/^draft-/, "scene-"),
      startSeconds: scene.startSeconds,
      durationSeconds: scene.durationSeconds,
      title: scene.purpose,
      script: scene.subtitleDraft,
      visualDirection: scene.visualDirection,
      sourceSlotIds: scene.sourceSlotIds,
      materialAssetIds: item?.materialAssetIds ?? [],
      packaging: route === "packaging" ? ["标题卡", "字幕包装"] : ["标准包装"],
      gapHandledBy:
        route === "aigc"
          ? "aigc"
          : route === "packaging"
            ? "packaging"
            : route === "crop"
              ? "reuse"
              : "direct_asset",
    };
  });
  const generationRoutes = scenes.map((scene) => {
    const item = diagnosisByScene.get(scene.id.replace(/^scene-/, "draft-"));
    const route = routeForStatus(item?.status ?? "missing");
    return {
      sceneId: scene.id,
      route,
      label: labelForRoute(route),
      reason: item?.impact ?? "由分镜草案生成。",
    };
  });

  return ExecutablePlanSchema.parse({
    id: `plan-${storyboard.id}`,
    storyboardId: storyboard.id,
    diagnosisId: diagnosis.id,
    timeline: {
      id: `timeline-${storyboard.id}`,
      title: storyboard.title.replace("分镜草案", "可执行方案"),
      totalDurationSeconds: storyboard.totalDurationSeconds,
      scenes,
      packagingSummary: ["按素材覆盖情况选择复用、包装或 AI 生成。"],
      validationNotes: ["方案就绪后可进入真实成片任务。"],
    },
    generationRoutes,
    status: "ready",
  });
}
