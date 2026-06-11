import { ViralStructureSchema, demoCases } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import type { StructureAnalysisInput } from "./types";

/** MiMo structure JSON 不可靠时，用视频理解 + 模板槽位生成合法 ViralStructure */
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

  const sampleSummary =
    vu.overallSummary.length >= 8
      ? vu.overallSummary
      : `${vu.overallSummary}`.padEnd(8, ".");

  const enrichedNotes = [
    ...fixture.structure.explainabilityNotes,
    `MiMo 视频理解: ${vu.overallSummary}`,
    `检测到的节奏模式: ${vu.detectedStructure.rhythmPattern}`,
    `场景数: ${vu.scenes.length}`,
    "结构槽位由模板迁移生成（MiMo 结构 JSON 未通过校验时的可靠回退）",
  ];

  return ViralStructureSchema.parse({
    ...fixture.structure,
    id: `structure-${input.templateId}-${Date.now()}`,
    sourceVideoName: input.sampleName,
    sampleSummary,
    durationSeconds: effectiveDuration,
    slots: scaledSlots,
    pacing: {
      ...fixture.structure.pacing,
      averageShotSeconds: Math.max(
        1,
        fixture.structure.pacing.averageShotSeconds * durationRatio,
      ),
      rhythmCurve: scaledRhythmCurve,
    },
    explainabilityNotes: enrichedNotes,
  });
}
