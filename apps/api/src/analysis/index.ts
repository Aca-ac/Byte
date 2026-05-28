import { getVideoMetadata } from "./ffprobe";
import { detectSceneBoundaries, extractKeyframes } from "./sceneDetection";
import type { VideoAnalysisResult } from "./types";

export { getVideoMetadata } from "./ffprobe";
export { detectSceneBoundaries, extractKeyframes } from "./sceneDetection";
export { FfprobeError } from "./types";
export type { VideoMetadata, SceneBoundary, KeyframeInfo, VideoAnalysisResult } from "./types";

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

  return { metadata, scenes, keyframes };
}
