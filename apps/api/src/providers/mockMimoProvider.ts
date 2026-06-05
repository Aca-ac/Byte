import {
  demoCases,
  ViralStructureSchema,
} from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import type {
  MiMoProvider,
  StructureAnalysisInput,
  VideoSceneDescription,
  VideoUnderstandingInput,
  VideoUnderstandingOutput,
} from "./types";
import { VideoUnderstandingOutputSchema } from "./types";

// ── Mock MiMo Provider ────────────────────────────────────────
// 确定性 mock 实现，用于本地开发和测试。
// 基于 demoCases 数据生成模拟的视频理解结果，不调用任何外部 API。

function buildSceneDescriptions(
  sampleName: string,
  durationSeconds: number,
): VideoSceneDescription[] {
  const phases = [
    { phase: "hook", shotType: "close_up" as const, desc: "开场吸引注意力的关键画面", objects: ["人物", "标题卡"], actions: ["直视镜头", "提出问题"], text: [] as string[] },
    { phase: "setup", shotType: "wide" as const, desc: "建立场景和上下文", objects: ["场景环境", "道具"], actions: ["环境展示", "引入主题"], text: ["地点标签"] },
    { phase: "development", shotType: "medium" as const, desc: "展开核心内容论述", objects: ["产品/主体", "对比元素"], actions: ["演示过程", "细节展示"], text: ["关键数据", "对比标注"] },
    { phase: "proof", shotType: "detail" as const, desc: "提供证据或示例", objects: ["证据材料", "结果展示"], actions: ["结果呈现", "细节特写"], text: ["数据标注", "效果对比"] },
    { phase: "transition", shotType: "motion" as const, desc: "过渡转场，连接前后段落", objects: ["转场元素"], actions: ["镜头运动", "场景切换"], text: [] as string[] },
    { phase: "cta", shotType: "close_up" as const, desc: "结尾行动号召", objects: ["人物", "CTA 按钮/文案"], actions: ["总结陈词", "引导行动"], text: ["行动号召文案"] },
  ];

  const sceneDuration = durationSeconds / phases.length;

  return phases.map((p, index) => ({
    sceneIndex: index,
    startTimeSeconds: Math.round(index * sceneDuration * 100) / 100,
    endTimeSeconds: Math.round((index + 1) * sceneDuration * 100) / 100,
    description: `${sampleName} — ${p.desc}`,
    objects: p.objects,
    actions: p.actions,
    onScreenText: p.text,
    shotType: p.shotType,
  }));
}

function buildVideoUnderstanding(
  input: VideoUnderstandingInput,
): VideoUnderstandingOutput {
  const effectiveDuration =
    input.durationSeconds ??
    input.videoMetadata?.durationSeconds ??
    30;

  const scenes = buildSceneDescriptions(input.sampleName, effectiveDuration);

  const shotTypes = [...new Set(scenes.map((s) => s.shotType))];

  return VideoUnderstandingOutputSchema.parse({
    id: `vu-${input.sampleName}-${Date.now()}`,
    sampleName: input.sampleName,
    analyzedAt: new Date().toISOString(),
    durationSeconds: effectiveDuration,
    scenes,
    overallSummary: `视频 "${input.sampleName}" (${effectiveDuration}s) 是一个${input.templateId === "knowledge-explainer" ? "知识科普" : input.templateId === "emotional-minimal" ? "情感共鸣" : "生活记录"}风格的短视频。包含 ${scenes.length} 个场景段落，从开场钩子到结尾行动号召，结构完整。`,
    styleNotes: [
      `模板类型: ${input.templateId}`,
      `总时长: ${effectiveDuration}s`,
      "标准短视频结构: hook → setup → development → proof → transition → cta",
      "建议使用中文字幕叠加增强信息传递",
      "节奏曲线呈波浪形，hook 和 cta 处节奏加快",
    ],
    detectedStructure: {
      estimatedPhases: ["hook", "setup", "development", "proof", "transition", "cta"],
      rhythmPattern: input.templateId === "knowledge-explainer" ? "fast_cut" : input.templateId === "emotional-minimal" ? "slow_build" : "balanced",
      dominantShotTypes: shotTypes,
    },
    processingNotes: [
      "Mock: 基于 demoCases 模板生成确定性结果",
      `场景数: ${scenes.length}`,
      `检测到的镜头类型: ${shotTypes.join(", ")}`,
    ],
  });
}

function pickStructure(
  input: StructureAnalysisInput,
  counter: { value: number },
): ViralStructure {
  const fixture =
    demoCases.find(
      (item) => item.structure.templateId === input.templateId,
    ) ?? demoCases[0];

  const effectiveDuration =
    input.durationSeconds ??
    input.videoUnderstanding.durationSeconds ??
    fixture.structure.durationSeconds;

  const durationRatio =
    effectiveDuration !== fixture.structure.durationSeconds &&
    fixture.structure.durationSeconds > 0
      ? effectiveDuration / fixture.structure.durationSeconds
      : 1;

  const scaledSlots = fixture.structure.slots.map((slot) => ({
    ...slot,
    targetDurationSeconds: Math.max(
      2,
      Math.round(slot.targetDurationSeconds * durationRatio),
    ),
  }));

  const scaledRhythmCurve = fixture.structure.pacing.rhythmCurve.map(
    (point) => ({
      ...point,
      atSecond: Math.round(point.atSecond * durationRatio),
    }),
  );

  // Enrich explainability with video understanding data
  const enrichedNotes = [...fixture.structure.explainabilityNotes];
  enrichedNotes.push(
    `MiMo 视频理解: ${input.videoUnderstanding.overallSummary}`,
    `检测到的节奏模式: ${input.videoUnderstanding.detectedStructure.rhythmPattern}`,
    `场景数: ${input.videoUnderstanding.scenes.length}`,
  );

  return ViralStructureSchema.parse({
    ...fixture.structure,
    id: `structure-${input.templateId}-${++counter.value}`,
    sourceVideoName: input.sampleName,
    durationSeconds: effectiveDuration,
    slots: scaledSlots,
    pacing: {
      ...fixture.structure.pacing,
      rhythmCurve: scaledRhythmCurve,
    },
    explainabilityNotes: enrichedNotes,
  });
}

// ── Mock MiMo Provider 工厂 ────────────────────────────────────

export function createMockMiMoProvider(): MiMoProvider {
  const counter = { value: 0 };

  return {
    name: "mock-mimo",

    async understandVideo(
      input: VideoUnderstandingInput,
    ): Promise<VideoUnderstandingOutput> {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return buildVideoUnderstanding(input);
    },

    async analyzeStructure(
      input: StructureAnalysisInput,
    ): Promise<ViralStructure> {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return pickStructure(input, counter);
    },
  };
}
