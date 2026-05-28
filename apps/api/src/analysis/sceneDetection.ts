import { execFile } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { type SceneBoundary, type KeyframeInfo } from "./types";

const NULL_DEVICE = process.platform === "win32" ? "NUL" : "/dev/null";

function execFileAsync(
  cmd: string,
  args: string[],
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, (error, stdout, stderr) => {
      if (error) {
        const enriched = error as Error & { stderr?: string };
        if (enriched.stderr == null) {
          enriched.stderr = stderr;
        }
        reject(enriched);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

export async function detectSceneBoundaries(
  filePath: string,
  threshold = 0.3,
): Promise<SceneBoundary[]> {
  try {
    const { stderr } = await execFileAsync("ffmpeg", [
      "-i",
      filePath,
      "-filter:v",
      `select='gt(scene,${threshold})',showinfo`,
      "-vsync",
      "vfr",
      "-f",
      "null",
      NULL_DEVICE,
    ]);
    return parseSceneTimestamps(stderr);
  } catch (error) {
    // ffmpeg with -f null exits non-zero on some platforms; parse stderr anyway
    const err = error as { stderr?: string };
    const output = err.stderr ?? "";
    return parseSceneTimestamps(output);
  }
}

function parseSceneTimestamps(stderr: string): SceneBoundary[] {
  const timestamps: number[] = [];
  const regex = /pts_time:([\d.]+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(stderr)) !== null) {
    timestamps.push(Number(match[1]));
  }

  if (timestamps.length <= 1) {
    return [];
  }

  const boundaries: SceneBoundary[] = [];
  for (let i = 0; i < timestamps.length - 1; i++) {
    boundaries.push({
      sceneIndex: i,
      startTimeSeconds: Math.round(timestamps[i] * 100) / 100,
      endTimeSeconds: Math.round(timestamps[i + 1] * 100) / 100,
    });
  }

  return boundaries;
}

export async function extractKeyframes(
  filePath: string,
  outputDir: string,
  intervalSeconds = 2,
): Promise<KeyframeInfo[]> {
  await mkdir(outputDir, { recursive: true });

  const outputPattern = join(outputDir, "keyframe_%04d.jpg");

  await execFileAsync("ffmpeg", [
    "-i",
    filePath,
    "-vf",
    `fps=1/${intervalSeconds}`,
    "-q:v",
    "2",
    outputPattern,
  ]);

  const dirents = await readdir(outputDir);
  const files = dirents
    .filter((f) => f.startsWith("keyframe_") && f.endsWith(".jpg"))
    .sort();

  return files.map((file, index) => ({
    timestampSeconds: index * intervalSeconds,
    filePath: join(outputDir, file),
  }));
}
