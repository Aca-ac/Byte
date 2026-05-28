import type {
  AudioAnalysisResult,
  HighlightScore,
  SceneBoundary,
  ShotClassification,
} from "./types";

function computePositionBonus(
  scene: SceneBoundary,
  totalDuration: number,
): number {
  if (totalDuration <= 0) return 0;
  const pos = scene.startTimeSeconds / totalDuration;

  // Bonus for scenes in attention-grabbing positions: first 20% and middle peaks
  if (pos < 0.15) return 0.3; // opening attention
  if (pos >= 0.35 && pos < 0.65) return 0.2; // peak engagement zone
  if (pos >= 0.8) return 0.15; // ending crescendo
  return 0.05;
}

function computeMotionIntensity(
  classification?: ShotClassification,
): number {
  if (!classification) return 0.5;
  // fast_cut and motion shots have high intensity
  if (classification.shotType === "fast_cut") return 0.85;
  if (classification.shotType === "motion") return 0.75;
  if (classification.shotType === "close_up") return 0.55;
  if (classification.shotType === "wide_static") return 0.2;
  return 0.45; // medium
}

function computeAudioPresence(
  scene: SceneBoundary,
  audio?: AudioAnalysisResult,
): number {
  if (!audio || !audio.hasAudio || audio.energySegments.length === 0) return 0.4;

  // Find energy segments overlapping this scene, average their RMS
  const overlaps = audio.energySegments.filter(
    (seg) =>
      seg.startSeconds < scene.endTimeSeconds &&
      seg.endSeconds > scene.startTimeSeconds,
  );

  if (overlaps.length === 0) return 0.3;
  const avgRms =
    overlaps.reduce((sum, s) => sum + s.rms, 0) / overlaps.length;
  return Math.min(1, Math.max(0, avgRms));
}

function computeVisualVariety(classification?: ShotClassification): number {
  if (!classification) return 0.5;
  // High contrast between motion and brightness suggests visual variety
  const variety =
    classification.motionScore * 0.6 +
    (classification.brightnessMean / 255) * 0.4;
  return Math.round(variety * 100) / 100;
}

export function scoreHighlights(
  sceneBoundaries: SceneBoundary[],
  classifications: ShotClassification[],
  audio?: AudioAnalysisResult,
): HighlightScore[] {
  if (sceneBoundaries.length === 0) return [];

  const totalDuration =
    sceneBoundaries.length > 0
      ? sceneBoundaries[sceneBoundaries.length - 1].endTimeSeconds
      : 1;

  const classMap = new Map(
    classifications.map((c) => [c.sceneIndex, c]),
  );

  return sceneBoundaries.map((scene) => {
    const classification = classMap.get(scene.sceneIndex);
    const motionIntensity = computeMotionIntensity(classification);
    const audioPresence = computeAudioPresence(scene, audio);
    const visualVariety = computeVisualVariety(classification);
    const positionBonus = computePositionBonus(scene, totalDuration);

    // Weighted combination
    const score = Number(
      (
        motionIntensity * 0.35 +
        audioPresence * 0.25 +
        visualVariety * 0.25 +
        positionBonus * 0.15
      ).toFixed(2),
    );

    return {
      sceneIndex: scene.sceneIndex,
      startTimeSeconds: scene.startTimeSeconds,
      endTimeSeconds: scene.endTimeSeconds,
      score: Math.min(1, score),
      factors: {
        motionIntensity,
        audioPresence,
        visualVariety,
        positionBonus,
      },
    };
  });
}
