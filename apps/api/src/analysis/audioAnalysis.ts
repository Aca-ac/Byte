import { execFile } from "node:child_process";
import { type AudioAnalysisResult, type SilenceSegment } from "./types";

const NULL_DEVICE = process.platform === "win32" ? "NUL" : "/dev/null";

function execFileAsync(
  cmd: string,
  args: string[],
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, (error, stdout, stderr) => {
      if (error) {
        const enriched = error as Error & { stderr?: string };
        if (enriched.stderr == null) enriched.stderr = stderr;
        reject(enriched);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

function hasAudioStream(filePath: string): Promise<boolean> {
  return execFileAsync("ffprobe", [
    "-v", "quiet",
    "-print_format", "json",
    "-show_streams",
    filePath,
  ]).then(({ stdout }) => {
    const parsed = JSON.parse(stdout) as {
      streams?: { codec_type: string }[];
    };
    return (parsed.streams ?? []).some((s) => s.codec_type === "audio");
  }).catch(() => false);
}

function parseSilenceOutput(stderr: string): SilenceSegment[] {
  const segments: SilenceSegment[] = [];
  const starts = /silence_start:\s*([\d.]+)/g;
  const ends = /silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/g;

  const startList: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = starts.exec(stderr)) !== null) {
    startList.push(Number(m[1]));
  }

  const endList: Array<{ end: number; duration: number }> = [];
  while ((m = ends.exec(stderr)) !== null) {
    endList.push({ end: Number(m[1]), duration: Number(m[2]) });
  }

  for (let i = 0; i < Math.min(startList.length, endList.length); i++) {
    segments.push({
      startSeconds: Math.round(startList[i] * 100) / 100,
      endSeconds: Math.round(endList[i].end * 100) / 100,
      durationSeconds: Math.round(endList[i].duration * 100) / 100,
    });
  }

  return segments;
}

export async function detectSilence(
  filePath: string,
): Promise<AudioAnalysisResult> {
  const hasAudio = await hasAudioStream(filePath);

  if (!hasAudio) {
    return { hasAudio: false, silenceSegments: [], energySegments: [] };
  }

  try {
    const { stderr } = await execFileAsync("ffmpeg", [
      "-i", filePath,
      "-af", "silencedetect=noise=-30dB:d=0.5",
      "-vn",
      "-f", "null",
      NULL_DEVICE,
    ]);
    const silenceSegments = parseSilenceOutput(stderr);
    return {
      hasAudio: true,
      silenceSegments,
      energySegments: estimateEnergySegments(silenceSegments),
    };
  } catch (error) {
    const err = error as { stderr?: string };
    const silenceSegments = parseSilenceOutput(err.stderr ?? "");
    return {
      hasAudio: true,
      silenceSegments,
      energySegments: estimateEnergySegments(silenceSegments),
    };
  }
}

function estimateEnergySegments(
  silences: SilenceSegment[],
): AudioAnalysisResult["energySegments"] {
  // Approximate: non-silence regions have higher RMS energy
  const segments: AudioAnalysisResult["energySegments"] = [];
  let cursor = 0;

  for (const s of silences) {
    if (s.startSeconds > cursor) {
      segments.push({
        startSeconds: Math.round(cursor * 100) / 100,
        endSeconds: Math.round(s.startSeconds * 100) / 100,
        rms: 0.7,
      });
    }
    cursor = s.endSeconds;
    segments.push({
      startSeconds: Math.round(s.startSeconds * 100) / 100,
      endSeconds: Math.round(s.endSeconds * 100) / 100,
      rms: 0.045,
    });
  }

  return segments;
}
