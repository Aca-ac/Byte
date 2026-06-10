/** 构建上传文件的公网访问 URL（MiMo / Seedance 等外部模型需要） */
export function buildPublicMediaUrl(storedName: string): string {
  const base = (process.env.PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");
  if (!base) {
    return `/media/${storedName}`;
  }
  return `${base}/media/${storedName}`;
}
