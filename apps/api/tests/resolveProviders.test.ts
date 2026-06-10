import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
  setDeepSeekConfig,
} from "../src/config/runtimeConfigStore";
import { resolveAiProvider } from "../src/providers/resolveProviders";

describe("resolveAiProvider", () => {
  let dataDir = "";

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), "bod-runtime-config-"));
    process.env.RUNTIME_CONFIG_DATA_DIR = dataDir;
    resetRuntimeConfig();
  });

  afterEach(async () => {
    resetRuntimeConfig();
    await flushRuntimeConfigStore();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
    delete process.env.RUNTIME_CONFIG_DATA_DIR;
    delete process.env.AI_PROVIDER;
    delete process.env.OPENAI_COMPAT_API_KEY;
  });

  it("returns mock provider when no keys configured", () => {
    const provider = resolveAiProvider();
    expect(provider.name).toBe("mock");
  });

  it("returns deepseek provider when runtime key is configured", () => {
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "test-key",
      model: "deepseek-chat",
    });
    const provider = resolveAiProvider();
    expect(provider.name).toBe("deepseek");
  });
});
