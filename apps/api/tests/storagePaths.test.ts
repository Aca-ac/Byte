import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("storagePaths", () => {
  let tempRoot = "";
  let originalUploadDir: string | undefined;

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), "bod-storage-"));
    writeFileSync(join(tempRoot, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");
    originalUploadDir = process.env.UPLOAD_DIR;
    delete process.env.UPLOAD_DIR;
  });

  afterEach(() => {
    if (originalUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = originalUploadDir;
    }
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("resolves uploads under monorepo root when cwd is apps/api", async () => {
    const apiDir = join(tempRoot, "apps", "api");
    mkdirSync(apiDir, { recursive: true });
    const previous = process.cwd();
    process.chdir(apiDir);

    try {
      const { resolveUploadDir } = await import("../src/utils/storagePaths");
      expect(resolveUploadDir()).toBe(join(tempRoot, "uploads"));
    } finally {
      process.chdir(previous);
    }
  });

  it("prefers UPLOAD_DIR env override", async () => {
    process.env.UPLOAD_DIR = "/data/uploads";
    const { resolveUploadDir } = await import("../src/utils/storagePaths");
    expect(resolveUploadDir()).toBe("/data/uploads");
  });
});
