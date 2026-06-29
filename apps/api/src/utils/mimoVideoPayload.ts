import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";

/** 视频理解 Base64 编码字符串上限 50 MB（官方文档） */
const MAX_BASE64_BYTES = 50 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
  ".wmv": "video/x-msvideo",
  ".webm": "video/webm",
};

function guessVideoMime(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] ?? "video/mp4";
}

/**
 * 解析视频理解输入：优先公网 URL，否则读取本地文件转 Base64 data URL。
 * @see https://api.xiaomimimo.com 视频理解文档
 */
export async function resolveMiMoVideoUrl(
  videoUrl: string | undefined,
  videoFilePath: string | undefined,
): Promise<string> {
  if (videoUrl?.startsWith("http")) {
    return videoUrl;
  }

  if (!videoFilePath) {
    throw new Error(
      "视频理解需要公网可访问的视频 URL，或本地上传文件（将自动转 Base64 传入）",
    );
  }

  const fileStat = await stat(videoFilePath);
  const estimatedBase64Size = Math.ceil(fileStat.size / 3) * 4;
  if (estimatedBase64Size > MAX_BASE64_BYTES) {
    throw new Error(
      "视频过大，无法以 Base64 方式传给视频理解服务（编码后需小于 50MB）。请配置 PUBLIC_BASE_URL 使用公网 URL 方式。",
    );
  }

  const buffer = await readFile(videoFilePath);
  const mime = guessVideoMime(videoFilePath);
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

/** 图片 Base64 上限 10 MB（封面/素材图远小于视频，足够覆盖）。 */
const MAX_IMAGE_BASE64_BYTES = 10 * 1024 * 1024;

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
};

function guessImageMime(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  return IMAGE_MIME_BY_EXT[ext] ?? "image/jpeg";
}

/**
 * 解析素材图片为多模态可用的 URL：优先公网 URL（已配置 PUBLIC_BASE_URL 时
 * publicUrl 为绝对地址），否则读取本地文件转 Base64 data URL。返回 undefined
 * 表示该素材无法附图（调用方应降级为纯文本描述，绝不能因此让整步失败）。
 */
export async function resolveMiMoImageUrl(input: {
  publicUrl?: string;
  filePath?: string;
}): Promise<string | undefined> {
  if (input.publicUrl?.startsWith("http")) {
    return input.publicUrl;
  }

  if (!input.filePath) return undefined;

  try {
    const fileStat = await stat(input.filePath);
    const estimatedBase64Size = Math.ceil(fileStat.size / 3) * 4;
    if (estimatedBase64Size > MAX_IMAGE_BASE64_BYTES) return undefined;
    const buffer = await readFile(input.filePath);
    const mime = guessImageMime(input.filePath);
    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch {
    return undefined;
  }
}
