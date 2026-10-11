import { copyFile, mkdir } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { registerMediaOwner, mediaCapability } from "./mediaAccess";

const GENERATED_VIDEO_FILENAME_RE =
  /^job-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp4$/i;

export function generatedVideoDir(): string {
  const configured = process.env.GENERATED_VIDEO_DIR;
  if (configured && configured.trim().length > 0) {
    return isAbsolute(configured)
      ? configured
      : resolve(process.cwd(), configured);
  }
  return join(process.cwd(), "data", "generated-videos");
}

export function isGeneratedVideoFilename(filename: string): boolean {
  return GENERATED_VIDEO_FILENAME_RE.test(filename);
}

export function generatedVideoUrl(filename: string): string {
  const baseUrl = process.env.GENERATED_VIDEO_PUBLIC_BASE_URL?.replace(
    /\/+$/,
    "",
  );
  if (baseUrl) return `${baseUrl}/${filename}`;
  return `/api/generated-videos/${filename}`;
}

export async function persistGeneratedVideo(input: {
  jobId: string;
  sourcePath: string;
  ownerId?: string;
}): Promise<{ filename: string; filepath: string; url: string }> {
  const filename = `${input.jobId}.mp4`;
  if (!isGeneratedVideoFilename(filename)) {
    throw new Error("Invalid generated video job id");
  }

  const dir = generatedVideoDir();
  await mkdir(dir, { recursive: true });
  const filepath = join(dir, filename);
  await copyFile(input.sourcePath, filepath);
  await registerMediaOwner(filepath, input.ownerId ?? "demo");
  return {
    filename,
    filepath,
    url: mediaCapability(generatedVideoUrl(filename), input.ownerId ?? "demo"),
  };
}
