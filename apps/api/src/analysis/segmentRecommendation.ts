import type {
  HighlightScore,
  SegmentRecommendation,
  ShotClassification,
} from "./types";

function suitablePhases(
  score: HighlightScore,
  totalScenes: number,
  classification?: ShotClassification,
): SegmentRecommendation["suitableFor"] {
  const pos = totalScenes > 1 ? score.sceneIndex / (totalScenes - 1) : 0.5;
  const types: SegmentRecommendation["suitableFor"] = [];

  // Opening scenes: good for hook if high energy
  if (pos < 0.25 && score.score >= 0.5) types.push("hook");
  if (pos < 0.3) types.push("setup");

  // Mid scenes: development and proof
  if (pos >= 0.2 && pos < 0.7) {
    if (classification?.shotType === "close_up" || score.factors.visualVariety > 0.5) {
      types.push("proof");
    }
    types.push("development");
  }

  // Late mid: transition
  if (pos >= 0.5 && pos < 0.8) types.push("transition");

  // Closing scenes: CTA if calm
  if (pos >= 0.7) {
    if (
      classification?.shotType === "wide_static" ||
      (classification?.motionScore ?? 1) < 0.4
    ) {
      types.push("cta");
    }
    if (!types.includes("cta")) types.push("transition");
  }

  // Ensure at least one recommendation
  if (types.length === 0) types.push("development");

  return types;
}

function buildReason(
  suitableFor: string[],
  score: HighlightScore,
  classification?: ShotClassification,
): string {
  const parts: string[] = [];
  if (score.score >= 0.7) {
    parts.push("高亮片段");
  } else if (score.score >= 0.5) {
    parts.push("中等吸引力");
  } else {
    parts.push("低能量片段");
  }

  if (classification) {
    if (classification.shotType === "fast_cut") parts.push("快切节奏");
    if (classification.shotType === "motion") parts.push("高运动感");
    if (classification.shotType === "close_up") parts.push("特写/近景");
    if (classification.shotType === "wide_static") parts.push("静态远景");
  }

  parts.push(`适合: ${suitableFor.join("/")}`);
  return parts.join("，");
}

export function recommendSegments(
  highlights: HighlightScore[],
  classifications: ShotClassification[],
): SegmentRecommendation[] {
  if (highlights.length === 0) return [];

  const classMap = new Map(
    classifications.map((c) => [c.sceneIndex, c]),
  );

  return highlights
    .map((h) => {
      const classification = classMap.get(h.sceneIndex);
      const suitableFor = suitablePhases(
        h,
        highlights.length,
        classification,
      );
      return {
        sceneIndex: h.sceneIndex,
        startTimeSeconds: h.startTimeSeconds,
        endTimeSeconds: h.endTimeSeconds,
        suitableFor,
        reason: buildReason(suitableFor, h, classification),
      };
    })
    .sort((a, b) => {
      // Sort with hook scenes first, then by highlight score
      const aHook = a.suitableFor.includes("hook") ? 1 : 0;
      const bHook = b.suitableFor.includes("hook") ? 1 : 0;
      if (aHook !== bHook) return bHook - aHook;
      const aScore =
        highlights.find((h) => h.sceneIndex === a.sceneIndex)?.score ?? 0;
      const bScore =
        highlights.find((h) => h.sceneIndex === b.sceneIndex)?.score ?? 0;
      return bScore - aScore;
    });
}
