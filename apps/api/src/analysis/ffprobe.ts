import { execFile } from "node:child_process";
import { FfprobeError, type VideoMetadata } from "./types";

function execFileAsync(
  cmd: string,
  args: string[],
  signal?: AbortSignal,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { signal, timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const enriched = error as Error & { stderr?: string };
          if (enriched.stderr == null) {
            enriched.stderr = stderr;
          }
          reject(enriched);
        } else {
          resolve({ stdout, stderr });
        }
      },
    );
  });
}

interface FfprobeStream {
  codec_type: string;
  codec_name: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  bit_rate?: string;
}

interface FfprobeFormat {
  format_name: string;
  duration: string;
  bit_rate?: string;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: FfprobeFormat;
}

function parseFps(rFrameRate: string): number {
  const parts = rFrameRate.split("/");
  if (parts.length === 2) {
    const numerator = Number(parts[0]);
    const denominator = Number(parts[1]);
    if (denominator !== 0)
      return Math.round((numerator / denominator) * 100) / 100;
  }
  return Number(rFrameRate) || 0;
}

export async function getVideoMetadata(
  filePath: string,
  signal?: AbortSignal,
): Promise<VideoMetadata> {
  let stdout: string;
  let stderr: string;

  try {
    const result = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      signal,
    );
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    throw new FfprobeError(
      `ffprobe failed: ${err.message}`,
      err.code ?? "FFPROBE_ERROR",
      (err as { stderr?: string }).stderr ?? "",
    );
  }

  let parsed: FfprobeOutput;
  try {
    parsed = JSON.parse(stdout) as FfprobeOutput;
  } catch {
    throw new FfprobeError(
      "ffprobe returned invalid JSON",
      "PARSE_ERROR",
      stderr,
    );
  }

  const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
  if (!videoStream) {
    throw new FfprobeError(
      "No video stream found in file",
      "NO_VIDEO_STREAM",
      stderr,
    );
  }

  const fps = videoStream.r_frame_rate ? parseFps(videoStream.r_frame_rate) : 0;

  const duration = parsed.format?.duration ? Number(parsed.format.duration) : 0;

  const bitrate = videoStream.bit_rate
    ? Number(videoStream.bit_rate)
    : parsed.format?.bit_rate
      ? Number(parsed.format.bit_rate)
      : undefined;

  return {
    durationSeconds: Math.round(duration * 100) / 100,
    width: videoStream.width ?? 0,
    height: videoStream.height ?? 0,
    fps,
    codec: videoStream.codec_name ?? "unknown",
    bitrate,
    format: parsed.format?.format_name ?? "unknown",
  };
}
