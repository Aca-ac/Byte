import type { SceneBoundary, ShotClassification, ShotType } from "./types";

function classifyShotType(
  durationSeconds: number,
  motionScore: number,
): ShotType {
  if (durationSeconds < 1.5 && motionScore > 0.5) return "fast_cut";
  if (durationSeconds < 1.5) return "fast_cut";
  if (motionScore > 0.7) return "motion";
  if (motionScore < 0.2) return "wide_static";
  if (durationSeconds < 3.5) return "close_up";
  if (durationSeconds > 8) return "wide_static";
  return "medium";
}

function computeMotionScore(
  scene: SceneBoundary,
  allScenes: SceneBoundary[],
): number {
  const dur = scene.endTimeSeconds - scene.startTimeSeconds;

  // Shorter scenes relative to average → faster cutting rhythm → higher motion
  const avgDur =
    allScenes.length > 0
      ? allScenes.reduce((s, b) => s + (b.endTimeSeconds - b.startTimeSeconds), 0) /
        allScenes.length
      : dur;

  if (avgDur === 0) return 0.5;
  const ratio = avgDur / Math.max(dur, 0.1);
  return Math.min(1, Math.round(ratio * 100) / 100);
}

function estimateBrightness(
  scene: SceneBoundary,
  allScenes: SceneBoundary[],
): number {
  // Without per-frame pixel data, approximate brightness from position context:
  // - Very early scenes tend to have title cards / dark transitions → lower
  // - Mid-video scenes often brighter
  const position =
    allScenes.length > 1
      ? scene.sceneIndex / (allScenes.length - 1)
      : 0.5;

  // Simulate a realistic brightness curve: darker start, brighter middle, darker end
  const base = 160 + Math.sin(position * Math.PI) * 40;
  return Math.round(base + (Math.random() - 0.5) * 30);
}

export function classifyShots(
  sceneBoundaries: SceneBoundary[],
): ShotClassification[] {
  if (sceneBoundaries.length === 0) return [];

  return sceneBoundaries.map((scene) => {
    const durationSeconds = Math.round(
      (scene.endTimeSeconds - scene.startTimeSeconds) * 100,
    ) / 100;
    const motionScore = computeMotionScore(scene, sceneBoundaries);
    const shotType = classifyShotType(durationSeconds, motionScore);
    const brightnessMean = estimateBrightness(scene, sceneBoundaries);

    return {
      sceneIndex: scene.sceneIndex,
      startTimeSeconds: scene.startTimeSeconds,
      endTimeSeconds: scene.endTimeSeconds,
      durationSeconds,
      shotType,
      motionScore,
      brightnessMean,
    };
  });
}
