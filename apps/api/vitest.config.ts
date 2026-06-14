import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = resolve(fileURLToPath(new URL("../..", import.meta.url)));

export default defineConfig({
  resolve: {
    alias: {
      "@bod/shared": resolve(rootDir, "packages/shared/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
