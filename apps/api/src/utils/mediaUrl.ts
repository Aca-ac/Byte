import { getPublicBaseUrl } from "../config/runtimeConfigStore";

/** 构建上传文件的公网访问 URL（MiMo / Seedance 等外部模型需要） */
export function buildPublicMediaUrl(storedName: string): string {
  const base = getPublicBaseUrl();
  if (!base) {
    return `/media/${storedName}`;
  }
  return `${base}/media/${storedName}`;
}

/** 将相对 /media 路径转为公网 URL，供 Ark Seedance 图生视频使用 */
export function resolveAbsoluteMediaUrl(url: string): string {
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) {
    return url;
  }
  const base = getPublicBaseUrl();
  if (!base) return url;
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${base}${path}`;
}
