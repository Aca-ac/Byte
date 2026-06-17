import { z } from "zod";
import {
  ContentBriefSchema,
  ExecutablePlanSchema,
  MaterialDiagnosisSchema,
  SceneGenerationPlanSchema,
  StoryboardDraftSchema,
  ViralStructureSchema,
  rankKnowledgeCases,
  type DiagnosisAction,
  type ExecutablePlan,
  type ExpectedGenerationOutput,
  type GenerationRoute,
  type MaterialAsset,
  type MaterialDiagnosis,
  type MaterialDiagnosisStatus,
  type SceneGenerationPlan,
  type StoryboardDraft,
  type StoryboardSceneDraft,
} from "@bod/shared";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";

function idPart(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "creative"
  );
}

function clip(value: string, max: number): string {
  const v = (value ?? "").replace(/\s+/g, " ").trim();
  return v.length > max ? `${v.slice(0, max - 1)}…` : v;
}

// ── Scene copy differentiated by structure phase ─────────────────
// Previously every scene appended the same keyMessage, so the timeline read
// like a template. We now give each phase its own voice and only surface the
// keyMessage where it lands best (proof), keeping captions varied and natural.

type SceneBriefInput = {
  title: string;
  keyMessage: string;
  goal: string;
  sourceText: string;
};

function ctaLine(brief: SceneBriefInput): string {
  const token = (brief.sourceText ?? "")
    .split(/[、,，;；。\n/]/)
    .map((s) => s.trim())
    .find((s) => /关注|点赞|收藏|下单|购买|链接|到店|出发|试试|了解|预约|私信|打卡/.test(s));
  if (token) return clip(token, 22);
  return "想去看看？把这条先收藏起来。";
}

const PHASE_SUBTITLES: Record<
  string,
  Array<(brief: SceneBriefInput, beat: string) => string>
> = {
  hook: [
    (b) => `${clip(b.title, 16)}，凭什么让人停下来看？`,
    (_b, beat) => (beat ? `先抛一个钩子：${beat}` : "开场先给一个让人想留下的理由。"),
  ],
  setup: [
    (b, beat) => beat || `先把${clip(b.title, 12)}的场景交代清楚。`,
    () => "把背景交代清楚，观众才跟得上。",
  ],
  development: [
    (_b, beat) => beat || "继续推进，抛出下一个看点。",
    (b) => `把最想说的一点讲透：${clip(b.keyMessage, 18)}`,
  ],
  proof: [
    (b) => clip(b.keyMessage, 30),
    (_b, beat) => (beat ? `用细节证明：${clip(beat, 18)}` : "用一个细节给出可信证据。"),
  ],
  transition: [
    (_b, beat) => beat || "镜头一转，继续往下看。",
    () => "节奏收一下，进入下一段。",
  ],
  cta: [(b) => ctaLine(b), (b) => `如果心动了，${clip(ctaLine(b), 16)}`],
};

function sceneSubtitle(
  phase: string,
  beat: string,
  brief: SceneBriefInput,
  occurrence: number,
): string {
  const variants = PHASE_SUBTITLES[phase];
  const line = variants
    ? variants[occurrence % variants.length](brief, beat).trim()
    : "";
  return line || beat || clip(brief.title, 20);
}

const PHASE_VISUAL_HINT: Record<string, string> = {
  hook: "开场 3 秒用强视觉或痛点制造停留",
  setup: "交代环境与人物，建立代入感",
  development: "用动作或连续细节推进信息",
  proof: "用特写或前后对比给出可信证据",
  transition: "用一个利落转场承接下一段",
  cta: "落版给出明确的行动指引",
};

function sceneVisual(phase: string, visualNeed: string): string {
  const need = clip(visualNeed, 40);
  const hint = PHASE_VISUAL_HINT[phase] ?? "围绕主题展开画面";
  return need ? `${need}；${hint}` : hint;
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

function routeForStatus(status: MaterialDiagnosisStatus): GenerationRoute {
  if (status === "covered") return "material-reuse";
  if (status === "weak-match") return "crop-zoom";
  if (status === "packaging") return "subtitle-packaging";
  if (status === "ai-assist" || status === "missing") return "seedance-video";
  return "remotion-composite";
}

function actionForStatus(status: MaterialDiagnosisStatus): DiagnosisAction[] {
  if (status === "covered") return ["reuse"];
  if (status === "weak-match") return ["reuse", "packaging"];
  if (status === "packaging") return ["packaging", "copywriting"];
  if (status === "ai-assist") return ["aigc", "packaging"];
  if (status === "ignored") return ["ignore"];
  return ["upload", "aigc", "packaging"];
}

function labelForRoute(route: GenerationRoute): string {
  const labels: Record<GenerationRoute, string> = {
    "material-reuse": "素材复用",
    "crop-zoom": "裁切推近",
    "subtitle-packaging": "字幕包装",
    "seedance-video": "AI 视频生成",
    "dynamic-card": "动态卡片",
    "remotion-composite": "合成渲染",
    "hyperframes-html": "文字动画",
    hybrid: "混合生成",
  };
  return labels[route];
}

function expectedOutputForRoute(route: GenerationRoute): ExpectedGenerationOutput {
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

function paramsForRoute(
  route: GenerationRoute,
  scene: { script: string; visualDirection: string; packaging: string[] },
) {
  if (route === "seedance-video") {
    return {
      prompt: `${scene.visualDirection}。字幕文案：${scene.script}`,
    };
  }
  if (route === "crop-zoom") {
    return {
      crop: "center",
      zoom: 1.15,
      prompt: scene.visualDirection,
    };
  }
  if (route === "subtitle-packaging") {
    return {
      subtitleStyle: scene.packaging.join("、") || "重点字幕",
    };
  }
  if (route === "dynamic-card") {
    return {
      cardStyle: "key-message",
      title: scene.script,
    };
  }
  if (route === "hyperframes-html") {
    return {
      htmlTemplate: "text-card",
      copy: scene.script,
    };
  }
  if (route === "hybrid") {
    return {
      subRoutes: [
        {
          route: "remotion-composite",
          reason: "主体画面用程序化合成兜底。",
        },
        {
          route: "subtitle-packaging",
          reason: "字幕层增强节奏和理解。",
        },
      ],
    };
  }
  return {
    composition: "TimelineComposition",
  };
}

function gapHandledByForRoute(route: GenerationRoute) {
  if (route === "seedance-video") return "aigc";
  if (route === "subtitle-packaging" || route === "dynamic-card") return "packaging";
  if (route === "crop-zoom" || route === "material-reuse") return "reuse";
  return "packaging";
}

function buildSceneGenerationPlan(input: {
  scene: {
    id: string;
    script: string;
    visualDirection: string;
    materialAssetIds: string[];
    packaging: string[];
  };
  route: GenerationRoute;
  reason: string;
  knowledgeCaseIds?: string[];
}): SceneGenerationPlan {
  return SceneGenerationPlanSchema.parse({
    sceneId: input.scene.id,
    route: input.route,
    reason: input.reason,
    inputAssets: input.scene.materialAssetIds,
    params: paramsForRoute(input.route, input.scene),
    expectedOutput: expectedOutputForRoute(input.route),
    fallbackRoute: "remotion-composite",
    displayLabel: labelForRoute(input.route),
    packagingAtoms: input.scene.packaging.map((label, index) => ({
      id: `${input.scene.id}-packaging-${index + 1}`,
      kind: label.includes("标题") ? "title-card" : "subtitle-style",
      label,
      description: `用于「${input.scene.script}」的${label}包装。`,
      params: {},
    })),
    knowledgeCaseIds: input.knowledgeCaseIds ?? [],
  });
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

  const briefCopy: SceneBriefInput = {
    title: input.brief.title,
    keyMessage: input.brief.keyMessage,
    goal: input.brief.goal,
    sourceText: input.brief.sourceText,
  };
  const phaseOccurrence = new Map<string, number>();

  const scenes: StoryboardSceneDraft[] = Array.from({ length: desiredCount }).map((_, index) => {
    const slot = baseSlots[index % baseSlots.length];
    const isLast = index === desiredCount - 1;
    const remaining = duration - start;
    const currentDuration = isLast ? remaining : Math.min(sceneDuration, remaining - 2);
    const occurrence = phaseOccurrence.get(slot.phase) ?? 0;
    phaseOccurrence.set(slot.phase, occurrence + 1);
    const scene: StoryboardSceneDraft = {
      id: `draft-${idPart(input.brief.title)}-${index + 1}`,
      purpose: slot.role,
      startSeconds: start,
      durationSeconds: Math.max(2, currentDuration),
      visualDirection: sceneVisual(slot.phase, slot.visualNeed),
      subtitleDraft: sceneSubtitle(slot.phase, clip(slot.beat, 26), briefCopy, occurrence),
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
      packaging:
        route === "subtitle-packaging" ? ["标题卡", "字幕包装"] : ["标准包装"],
      gapHandledBy: gapHandledByForRoute(route),
    };
  });
  const generationRoutes = scenes.map((scene) => {
    const item = diagnosisByScene.get(scene.id.replace(/^scene-/, "draft-"));
    const route = routeForStatus(item?.status ?? "missing");
    return buildSceneGenerationPlan({
      scene,
      route,
      reason: item?.impact ?? "由分镜草案生成。",
      knowledgeCaseIds: storyboard.knowledgeMatches.map((match) => match.caseId),
    });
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
