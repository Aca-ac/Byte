export interface VideoMetadata {
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  bitrate?: number;
  format: string;
}

export interface SceneBoundary {
  sceneIndex: number;
  startTimeSeconds: number;
  endTimeSeconds: number;
}

export interface KeyframeInfo {
  timestampSeconds: number;
  filePath: string;
}

export interface SilenceSegment {
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
}

export interface AudioAnalysisResult {
  hasAudio: boolean;
  silenceSegments: SilenceSegment[];
  /** Approximate BGM vs speech segmentation based on energy variance */
  energySegments: { startSeconds: number; endSeconds: number; rms: number }[];
}

export type ShotType = "fast_cut" | "close_up" | "medium" | "wide_static" | "motion";

export interface ShotClassification {
  sceneIndex: number;
  startTimeSeconds: number;
  endTimeSeconds: number;
  durationSeconds: number;
  shotType: ShotType;
  /** 0-1: how much motion relative to other shots */
  motionScore: number;
  /** Average Y (luma) value, 0-255 */
  brightnessMean: number;
}

export interface HighlightScore {
  sceneIndex: number;
  startTimeSeconds: number;
  endTimeSeconds: number;
  score: number; // 0-1
  factors: {
    motionIntensity: number;
    audioPresence: number;
    visualVariety: number;
    positionBonus: number;
  };
}

export interface SegmentRecommendation {
  sceneIndex: number;
  startTimeSeconds: number;
  endTimeSeconds: number;
  suitableFor: ("hook" | "setup" | "development" | "proof" | "transition" | "cta")[];
  reason: string;
}

export interface VideoAnalysisResult {
  metadata?: VideoMetadata;
  scenes: SceneBoundary[];
  keyframes: KeyframeInfo[];
  audio?: AudioAnalysisResult;
  shotClassifications?: ShotClassification[];
  highlights?: HighlightScore[];
  recommendations?: SegmentRecommendation[];
}

export class FfprobeError extends Error {
  code: string;
  stderr: string;

  constructor(message: string, code: string, stderr: string) {
    super(message);
    this.name = "FfprobeError";
    this.code = code;
    this.stderr = stderr;
  }
}
