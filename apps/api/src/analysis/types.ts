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

export interface VideoAnalysisResult {
  metadata: VideoMetadata;
  scenes: SceneBoundary[];
  keyframes: KeyframeInfo[];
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
