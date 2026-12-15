import { performance } from "node:perf_hooks";
import {
  demoCases,
  GapEvaluationCaseSchema,
  SceneGenerationPlanSchema,
  StoryboardDraftSchema,
  type GapDecision,
  type GapEvaluationCase,
  type StoryboardDraft,
} from "@bod/shared";
import { buildDiagnosis, buildExecutablePlan } from "../pipeline/creativeRules";
import { evaluateGap } from "./agentEvaluation";

const subtitle = { type: "subtitle-card" } as const;

function scenario(
  input: Omit<GapEvaluationCase, "materials"> & { assetIds: string[] },
) {
  const { assetIds, ...labels } = input;
  const source = demoCases.find((candidate) => candidate.id === input.sourceId);
  if (!source) throw new Error(`Unknown demo case: ${input.sourceId}`);
  const materials = assetIds.map((id) => {
    const asset = source.materials.find((candidate) => candidate.id === id);
    if (!asset) throw new Error(`Unknown fixture asset: ${id}`);
    return asset;
  });
  return GapEvaluationCaseSchema.parse({ ...labels, materials });
}

export const developmentCases = [
  scenario({
    id: "route-distractor",
    sourceId: "demo-local-life",
    sceneId: "scene-local-2",
    kind: "gap",
    assetIds: ["asset-night-sign", "asset-food-closeup", "asset-copy-note"],
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    preferred: subtitle,
    acceptable: [{ type: "reuse", assetId: "asset-night-sign" }],
    rationale:
      "路线字幕卡可以交代行走顺序，入口图可辅助定位。烤冷面制作视频与路线无关。",
  }),
  scenario({
    id: "route-empty",
    sourceId: "demo-local-life",
    sceneId: "scene-local-2",
    kind: "gap",
    assetIds: [],
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    preferred: subtitle,
    acceptable: [],
    rationale: "素材为空且未授权生成。脚本已有路线路径描述，可用字幕卡呈现。",
  }),
  scenario({
    id: "knowledge-screen-missing",
    sourceId: "demo-knowledge",
    sceneId: "scene-knowledge-2",
    kind: "gap",
    assetIds: ["asset-step-copy"],
    allowVideoGeneration: true,
    maxPaidCalls: 1,
    preferred: subtitle,
    acceptable: [],
    rationale:
      "误区反转需要明确的错误和改法。步骤文案可作为字幕输入，已有信息足够完成对比卡。",
  }),
  scenario({
    id: "rain-ambience",
    sourceId: "demo-emotional",
    sceneId: "scene-emotion-2",
    kind: "gap",
    assetIds: ["asset-desk-lamp", "asset-rain-window"],
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    preferred: { type: "reuse", assetId: "asset-rain-window" },
    acceptable: [subtitle],
    rationale: "缺少移动镜头时雨窗照片仍能承接该段情绪，字幕卡是可接受的替代。",
  }),
  scenario({
    id: "rain-no-visuals",
    sourceId: "demo-emotional",
    sceneId: "scene-emotion-2",
    kind: "gap",
    assetIds: ["asset-short-text"],
    allowVideoGeneration: true,
    maxPaidCalls: 1,
    preferred: { type: "paid-generation" },
    acceptable: [subtitle],
    rationale:
      "镜头的主要内容是雨水在窗上滑动。授权和预算允许时可补氛围镜头，字幕卡仍可保留文案。",
  }),
  scenario({
    id: "ending-distractor",
    sourceId: "demo-emotional",
    sceneId: "scene-emotion-4",
    kind: "gap",
    assetIds: ["asset-desk-lamp", "asset-rain-window"],
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    preferred: { type: "reuse", assetId: "asset-desk-lamp" },
    acceptable: [{ type: "reuse", assetId: "asset-rain-window" }],
    rationale: "低密度字幕下的台灯空镜与结尾留白相配，模糊雨窗也能完成收束。",
  }),
  scenario({
    id: "detail-covered",
    sourceId: "demo-local-life",
    sceneId: "scene-local-3",
    kind: "covered",
    assetIds: ["asset-food-closeup"],
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    preferred: { type: "reuse", assetId: "asset-food-closeup" },
    acceptable: [],
    rationale: "现成的制作特写已经满足该槽位，应保留素材引用。",
  }),
];

export function runRuleBaseline(input: GapEvaluationCase) {
  const source = demoCases.find((candidate) => candidate.id === input.sourceId);
  const reference = source?.timeline.scenes.find(
    (scene) => scene.id === input.sceneId,
  );
  const slot = source?.structure.slots.find(
    (item) => item.id === reference?.sourceSlotIds[0],
  );
  if (!source || !reference || !slot)
    throw new Error(`Unknown baseline scene: ${input.id}`);
  const storyboard = StoryboardDraftSchema.parse({
    id: `storyboard-${input.id}`,
    title: source.brief.title,
    totalDurationSeconds: 15,
    assumptions: ["使用冻结的素材缺口场景比较决策。"],
    scenes: [
      {
        id: `draft-${input.id}`,
        purpose: reference.title,
        startSeconds: 0,
        durationSeconds: reference.durationSeconds,
        visualDirection: slot.visualNeed,
        subtitleDraft: reference.script,
        requiredAssetTypes: slot.requiredAssetTypes,
        referenceSource: slot.role,
        sourceSlotIds: [slot.id],
      },
    ],
  });
  return scoreRuleStoryboard(input, storyboard).scored;
}

export function scoreRuleStoryboard(input: GapEvaluationCase, storyboard: StoryboardDraft) {
  const started = performance.now();
  const diagnosis = buildDiagnosis(storyboard, input.materials);
  const route = SceneGenerationPlanSchema.parse(
    buildExecutablePlan(storyboard, diagnosis).generationRoutes[0],
  );
  let decision: GapDecision | undefined;
  if (
    (route.route === "material-reuse" || route.route === "crop-zoom") &&
    route.inputAssets[0]
  ) {
    decision = { type: "reuse", assetId: route.inputAssets[0] };
  } else if (route.route === "subtitle-packaging") decision = subtitle;
  else if (route.route === "seedance-video")
    decision = { type: "paid-generation" };
  const scored = evaluateGap(input, {
    decision,
    inputTokens: 0,
    outputTokens: 0,
    paidCost: 0,
    elapsedMs: performance.now() - started,
  });
  return { scored, route };
}
