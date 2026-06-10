import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  flushRuntimeConfigStore,
  getDeepSeekConfig,
  initRuntimeConfigStore,
  resetRuntimeConfig,
  resetRuntimeConfigMemory,
  setDeepSeekConfig,
} from "../src/config/runtimeConfigStore";

describe("runtimeConfigStore partial updates", () => {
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
  });

  it("preserves apiKey when updating other fields without a new key", () => {
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "sk-original-key-12345678",
      model: "deepseek-chat",
    });

    setDeepSeekConfig({
      model: "deepseek-reasoner",
    });

    expect(getDeepSeekConfig().model).toBe("deepseek-reasoner");
    expect(getDeepSeekConfig().apiKey).toBe("sk-original-key-12345678");
  });

  it("rejects update when no apiKey exists yet", () => {
    expect(() =>
      setDeepSeekConfig({
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
      }),
    ).toThrow();
  });

  it("ignores masked apiKey values on update", () => {
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "sk-original-key-12345678",
      model: "deepseek-chat",
    });

    setDeepSeekConfig({
      apiKey: "sk-o****5678",
      model: "deepseek-chat",
    });

    expect(getDeepSeekConfig().apiKey).toBe("sk-original-key-12345678");
  });

  it("persists config to disk and reloads after restart", async () => {
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "sk-persisted-key-12345678",
      model: "deepseek-chat",
    });
    await flushRuntimeConfigStore();

    resetRuntimeConfigMemory();
    await initRuntimeConfigStore();

    expect(getDeepSeekConfig().apiKey).toBe("sk-persisted-key-12345678");
    expect(getDeepSeekConfig().model).toBe("deepseek-chat");
  });
});
