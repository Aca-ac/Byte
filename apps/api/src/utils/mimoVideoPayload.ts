import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";

/** MiMo Base64 编码字符串上限 50 MB（官方文档） */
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
 * 解析 MiMo 视频输入：优先公网 URL，否则读取本地文件转 Base64 data URL。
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
      "MiMo 视频理解需要公网可访问的视频 URL，或本地上传文件（将自动转 Base64 传入）",
    );
  }

  const fileStat = await stat(videoFilePath);
  const estimatedBase64Size = Math.ceil(fileStat.size / 3) * 4;
  if (estimatedBase64Size > MAX_BASE64_BYTES) {
    throw new Error(
      "视频过大，无法以 Base64 方式传给 MiMo（编码后需小于 50MB）。请配置 PUBLIC_BASE_URL 使用公网 URL 方式。",
    );
  }

  const buffer = await readFile(videoFilePath);
  const mime = guessVideoMime(videoFilePath);
  return `data:${mime};base64,${buffer.toString("base64")}`;
}
