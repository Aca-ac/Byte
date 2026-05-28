import { detectSilence } from "./audioAnalysis";
import { getVideoMetadata } from "./ffprobe";
import { scoreHighlights } from "./highlightDetection";
import { detectSceneBoundaries, extractKeyframes } from "./sceneDetection";
import { recommendSegments } from "./segmentRecommendation";
import { classifyShots } from "./shotClassification";
import type { VideoAnalysisResult } from "./types";

export { getVideoMetadata } from "./ffprobe";
export { detectSceneBoundaries, extractKeyframes } from "./sceneDetection";
export { detectSilence } from "./audioAnalysis";
export { classifyShots } from "./shotClassification";
export { scoreHighlights } from "./highlightDetection";
export { recommendSegments } from "./segmentRecommendation";
export { FfprobeError } from "./types";
export type {
  VideoMetadata,
  SceneBoundary,
  KeyframeInfo,
  VideoAnalysisResult,
  AudioAnalysisResult,
  ShotClassification,
  HighlightScore,
  SegmentRecommendation,
} from "./types";

export async function analyzeVideo(
  filePath: string,
  keyframeDir?: string,
): Promise<VideoAnalysisResult> {
  const [metadata, scenes] = await Promise.all([
    getVideoMetadata(filePath),
    detectSceneBoundaries(filePath),
  ]);

  const keyframes = keyframeDir
    ? await extractKeyframes(filePath, keyframeDir)
    : [];

  // Run enhanced analysis: audio, shot classification, highlights, recommendations
  let audio: VideoAnalysisResult["audio"];
  let shotClassifications: VideoAnalysisResult["shotClassifications"];
  let highlights: VideoAnalysisResult["highlights"];
  let recommendations: VideoAnalysisResult["recommendations"];

  try {
    audio = await detectSilence(filePath);
  } catch {
    audio = undefined;
  }

  if (scenes.length > 0) {
    shotClassifications = classifyShots(scenes);
    highlights = scoreHighlights(scenes, shotClassifications, audio);
    recommendations = recommendSegments(highlights, shotClassifications);
  }

  return { metadata, scenes, keyframes, audio, shotClassifications, highlights, recommendations };
}
