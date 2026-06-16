import {
  ViralStructureSchema,
  cleanDisplayText,
  dedupeDisplayTexts,
  demoCases,
} from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import type { StructureAnalysisInput } from "./types";

/** 结构 JSON 不可靠时，用视频理解场景生成合法 ViralStructure */
export function buildViralStructureFromVideoUnderstanding(
  input: StructureAnalysisInput,
): ViralStructure {
  const vu = input.videoUnderstanding;
  const fixture =
    demoCases.find((item) => item.structure.templateId === input.templateId) ??
    demoCases[0];

  const effectiveDuration =
    input.durationSeconds ??
    vu.durationSeconds ??
    fixture.structure.durationSeconds;

  const scenes = vu.scenes.length > 0 ? vu.scenes : [];
  const phases = resolvePhases(
    vu.detectedStructure.estimatedPhases,
    Math.max(
      3,
      Math.min(
        6,
        Math.max(scenes.length, vu.detectedStructure.estimatedPhases.length),
      ),
    ),
    input.templateId,
  );
  const generatedSlots = phases.map((phase, index) => {
    // Only bind a real scene when one exists for THIS index. Reusing the last
    // scene for every overflow phase is what made earlier fallbacks render the
    // same beat/visualNeed in every slot (and the analysis page echo one text).
    const scene = index < scenes.length ? scenes[index] : undefined;
    const keywords = scene ? sceneKeywords(scene) : [];
    const label = scene
      ? compactText(keywords.slice(0, 2).join("与") || scene.description, 18)
      : PHASE_ROLE[phase];
    const sceneDuration = scene
      ? Math.max(2, Math.round(scene.endTimeSeconds - scene.startTimeSeconds))
      : Math.max(2, Math.round(effectiveDuration / phases.length));
    const packaging = scene
      ? packagingFromScene(scene, phase)
      : [`${phaseLabel(phase)}字幕提示`];
    const summaryHint = compactText(vu.overallSummary, 18);

    return {
      id: `slot-${phase}-${index + 1}`,
      phase,
      role: scene ? `${label}${phaseRoleSuffix(phase)}` : PHASE_ROLE[phase],
      beat: scene
        ? compactText(`${formatSceneTime(scene)} ${scene.description}`, 96)
        : `${PHASE_BEAT[phase]}（围绕「${summaryHint}」）`,
      targetDurationSeconds: sceneDuration,
      visualNeed: scene ? visualNeedFromScene(scene) : PHASE_VISUAL[phase],
      requiredAssetTypes: requiredAssetsFromScene(scene, phase),
      packaging,
      audioCue: phase === "cta" ? "放慢或留白收束" : undefined,
      confidence: confidenceFromScene(scene),
    } satisfies ViralStructure["slots"][number];
  });

  const rhythmCurve = buildRhythmCurve(vu, effectiveDuration);
  const packagingTags = [...new Set(generatedSlots.flatMap((slot) => slot.packaging))];

  const sampleSummary = compactText(vu.overallSummary, 120);

  const enrichedNotes = [
    `视频理解摘要: ${sampleSummary}`,
    `检测到的节奏模式: ${vu.detectedStructure.rhythmPattern}`,
    `结构槽位按 ${vu.scenes.length} 个视频解析场景生成：${generatedSlots.map((slot) => slot.role).join("、")}`,
    `风格依据：${deriveToneKeywords(vu).join("、")}`,
    "结构 JSON 未通过校验时，使用视频解析结果生成合法结构，未套用 demo fixture 槽位。",
  ];

  return ViralStructureSchema.parse({
    id: `structure-${input.templateId}-${Date.now()}`,
    title: `${compactText(sceneKeywords(vu.scenes[0]).slice(0, 2).join("与") || vu.overallSummary, 18)}结构`,
    templateId: input.templateId,
    sourceVideoName: input.sampleName,
    sampleSummary,
    durationSeconds: effectiveDuration,
    slots: generatedSlots,
    pacing: {
      averageShotSeconds: averageSceneSeconds(vu, effectiveDuration),
      rhythmCurve,
    },
    style: {
      toneKeywords: deriveToneKeywords(vu),
      subtitleDensity: deriveSubtitleDensity(vu),
      packagingTags,
    },
    explainabilityNotes: enrichedNotes,
  });
}

type Phase = ViralStructure["slots"][number]["phase"];
type AssetType = ViralStructure["slots"][number]["requiredAssetTypes"][number];
type VideoScene = StructureAnalysisInput["videoUnderstanding"]["scenes"][number];
type RhythmPattern =
  StructureAnalysisInput["videoUnderstanding"]["detectedStructure"]["rhythmPattern"];

const VALID_PHASES: Phase[] = ["hook", "setup", "development", "proof", "transition", "cta"];

const DEFAULT_PHASES: Record<StructureAnalysisInput["templateId"], Phase[]> = {
  "local-life-record": ["hook", "setup", "development", "proof", "cta"],
  "emotional-minimal": ["hook", "setup", "proof", "cta"],
  "knowledge-explainer": ["hook", "setup", "development", "proof", "cta"],
};

function resolvePhases(
  rawPhases: string[],
  desiredCount: number,
  templateId: StructureAnalysisInput["templateId"],
): Phase[] {
  const normalized = rawPhases.filter((phase): phase is Phase =>
    VALID_PHASES.includes(phase as Phase),
  );
  const base = normalized.length > 0 ? normalized : DEFAULT_PHASES[templateId];
  const phases: Phase[] = [];
  for (let index = 0; phases.length < desiredCount; index += 1) {
    phases.push(base[index] ?? fallbackPhase(index, desiredCount));
  }
  if (!phases.includes("hook")) phases[0] = "hook";
  return phases.slice(0, Math.max(3, desiredCount));
}

function fallbackPhase(index: number, total: number): Phase {
  if (index === 0) return "hook";
  if (index === total - 1) return "cta";
  if (index === 1) return "setup";
  if (index === total - 2) return "proof";
  return "development";
}

function compactText(value: string, maxLength: number): string {
  const normalized = cleanDisplayText(value, {
    fallback: "视频片段",
  });
  if (normalized.length <= maxLength) return normalized || "视频片段";
  return `${normalized.slice(0, maxLength - 1)}…`;
}

function sceneKeywords(scene?: VideoScene): string[] {
  if (!scene) return [];
  return [
    ...scene.objects,
    ...scene.onScreenText,
    ...scene.actions,
  ]
    .map((item) => cleanDisplayText(item))
    .filter(Boolean)
    .filter((item, index, arr) => arr.indexOf(item) === index);
}

// Phase-specific defaults used when a video scene is not available for a slot,
// so every structural phase reads as a distinct beat instead of repeating the
// overall summary.
const PHASE_ROLE: Record<Phase, string> = {
  hook: "开场钩子",
  setup: "背景铺垫",
  development: "卖点展开",
  proof: "效果证明",
  transition: "过渡衔接",
  cta: "行动收束",
};

const PHASE_BEAT: Record<Phase, string> = {
  hook: "用最抓人的画面或问题在前 3 秒留住观众",
  setup: "交代背景与人物，给出继续观看的理由",
  development: "推进核心卖点或使用过程，逐步展开信息",
  proof: "用细节、对比或真实反馈证明价值",
  transition: "承接上下段落，保持节奏不断档",
  cta: "收束情绪并明确引导下一步行动",
};

const PHASE_VISUAL: Record<Phase, string> = {
  hook: "强冲击力的开场镜头或醒目标题字幕",
  setup: "环境与人物交代的中景镜头",
  development: "卖点或使用过程的中近景展示",
  proof: "细节特写或前后对比画面",
  transition: "过渡空镜或节奏转场画面",
  cta: "收尾镜头搭配行动号召字幕",
};

function phaseLabel(phase: Phase): string {
  const labels: Record<Phase, string> = {
    hook: "开场",
    setup: "铺垫",
    development: "展开",
    proof: "证明",
    transition: "转场",
    cta: "收束",
  };
  return labels[phase];
}

function phaseRoleSuffix(phase: Phase): string {
  const suffixes: Record<Phase, string> = {
    hook: "钩子",
    setup: "铺垫",
    development: "展开",
    proof: "证明",
    transition: "转场",
    cta: "收束",
  };
  return suffixes[phase];
}

function formatSceneTime(scene: VideoScene): string {
  return `${Math.round(scene.startTimeSeconds)}-${Math.round(scene.endTimeSeconds)}s`;
}

function visualNeedFromScene(scene: VideoScene): string {
  const keywords = sceneKeywords(scene).slice(0, 4);
  const subject =
    keywords.length > 0 ? keywords.join("、") : compactText(scene.description, 28);
  return `${shotTypeLabel(scene.shotType)}镜头，突出${subject}`;
}

function shotTypeLabel(shotType: string): string {
  const labels: Record<VideoScene["shotType"], string> = {
    wide: "远景",
    medium: "中景",
    close_up: "近景",
    detail: "细节",
    motion: "运动",
    static: "静态",
    fast_cut: "快切",
  };
  return labels[shotType as VideoScene["shotType"]] ?? shotType;
}

function requiredAssetsFromScene(
  scene: VideoScene | undefined,
  phase: Phase,
): AssetType[] {
  const types: AssetType[] = ["video"];
  if (!scene) return types;
  if (scene.onScreenText.length > 0 || phase === "cta") types.push("text");
  if (["wide", "medium", "static", "detail"].includes(scene.shotType)) {
    types.push("image");
  }
  return [...new Set(types)];
}

function packagingFromScene(scene: VideoScene, phase: Phase): string[] {
  const packaging: string[] = [];
  if (scene.onScreenText.length > 0) {
    packaging.push(`屏幕文字强化：${compactText(scene.onScreenText.join("、"), 18)}`);
  }
  if (scene.shotType === "motion") packaging.push("运动跟拍节奏");
  if (scene.shotType === "detail" || scene.shotType === "close_up") packaging.push("细节放大");
  if (scene.shotType === "fast_cut") packaging.push("快切节奏点");
  if (phase === "cta") packaging.push("留白收束字幕");
  if (packaging.length === 0) packaging.push(`${phaseLabel(phase)}字幕提示`);
  return packaging.slice(0, 3);
}

function confidenceFromScene(scene: VideoScene | undefined): number {
  if (!scene) return 0.62;
  let confidence = 0.66;
  if (scene.objects.length > 0) confidence += 0.08;
  if (scene.actions.length > 0) confidence += 0.08;
  if (scene.onScreenText.length > 0) confidence += 0.04;
  if (scene.description.length >= 18) confidence += 0.04;
  return Number(Math.min(0.9, confidence).toFixed(2));
}

function averageSceneSeconds(
  vu: StructureAnalysisInput["videoUnderstanding"],
  effectiveDuration: number,
): number {
  if (vu.scenes.length === 0) {
    return Math.max(1, Number((effectiveDuration / 3).toFixed(2)));
  }
  const total = vu.scenes.reduce(
    (sum, scene) => sum + Math.max(1, scene.endTimeSeconds - scene.startTimeSeconds),
    0,
  );
  return Number((total / vu.scenes.length).toFixed(2));
}

function intensityForScene(
  scene: VideoScene,
  rhythmPattern: RhythmPattern,
  index: number,
  total: number,
): number {
  const shotBonus: Record<VideoScene["shotType"], number> = {
    wide: 0.05,
    medium: 0.08,
    close_up: 0.16,
    detail: 0.2,
    motion: 0.18,
    static: -0.04,
    fast_cut: 0.25,
  };
  const rhythmBase =
    rhythmPattern === "fast_cut"
      ? 0.68
      : rhythmPattern === "slow_build"
        ? 0.48
        : 0.56;
  const position = total > 1 ? index / (total - 1) : 0;
  const build =
    rhythmPattern === "slow_build" ? position * 0.24 : index === 0 ? 0.12 : 0;
  return Number(
    Math.max(
      0.18,
      Math.min(0.96, rhythmBase + shotBonus[scene.shotType] + build),
    ).toFixed(2),
  );
}

function buildRhythmCurve(
  vu: StructureAnalysisInput["videoUnderstanding"],
  effectiveDuration: number,
): ViralStructure["pacing"]["rhythmCurve"] {
  const curve = vu.scenes.map((scene, index) => ({
    atSecond: Math.round(scene.startTimeSeconds),
    intensity: intensityForScene(
      scene,
      vu.detectedStructure.rhythmPattern,
      index,
      vu.scenes.length,
    ),
    note: compactText(scene.description, 24),
  }));
  if (curve.length === 0) {
    return [
      { atSecond: 0, intensity: 0.55, note: "视频开场" },
      { atSecond: Math.round(effectiveDuration), intensity: 0.45, note: "视频收束" },
    ];
  }
  if (curve.length === 1) {
    curve.push({
      atSecond: Math.round(effectiveDuration),
      intensity: Math.max(0.2, Number((curve[0].intensity - 0.15).toFixed(2))),
      note: "收束节奏",
    });
  }
  return curve;
}

function deriveToneKeywords(vu: StructureAnalysisInput["videoUnderstanding"]): string[] {
  const styleKeywords = vu.styleNotes
    .flatMap((note) => cleanDisplayText(note).split(/[、,，;；]/))
    .map((item) => cleanDisplayText(item))
    .filter(Boolean);
  const shotKeywords = vu.detectedStructure.dominantShotTypes.map(shotTypeLabel);
  const fallbackKeywords = sceneKeywords(vu.scenes[0]).slice(0, 2);
  const keywords = dedupeDisplayTexts([
    ...styleKeywords,
    rhythmLabel(vu.detectedStructure.rhythmPattern),
    ...shotKeywords,
    ...fallbackKeywords,
  ]).slice(0, 6);
  return keywords.length > 0 ? keywords : ["真实记录"];
}

function rhythmLabel(rhythmPattern: RhythmPattern): string {
  const labels: Record<RhythmPattern, string> = {
    fast_cut: "快切",
    slow_build: "慢热递进",
    balanced: "平衡节奏",
    irregular: "变化节奏",
  };
  return labels[rhythmPattern];
}

function deriveSubtitleDensity(
  vu: StructureAnalysisInput["videoUnderstanding"],
): ViralStructure["style"]["subtitleDensity"] {
  const textCount = vu.scenes.reduce((sum, scene) => sum + scene.onScreenText.length, 0);
  if (textCount >= vu.scenes.length && textCount > 0) return "high";
  if (textCount > 0 || vu.detectedStructure.rhythmPattern === "fast_cut") return "medium";
  return vu.detectedStructure.rhythmPattern === "slow_build" ? "low" : "medium";
}
