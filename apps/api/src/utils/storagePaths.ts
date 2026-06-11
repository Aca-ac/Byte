import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/** 从 cwd 向上查找 pnpm-workspace.yaml，定位 monorepo 根目录 */
export function resolveRepoRoot(): string {
  let dir = process.cwd();
  while (true) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

/** 上传文件目录：UPLOAD_DIR > {repoRoot}/uploads */
export function resolveUploadDir(): string {
  if (process.env.UPLOAD_DIR?.trim()) {
    return process.env.UPLOAD_DIR.trim();
  }
  return join(resolveRepoRoot(), "uploads");
}
