import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { demoCases } from "@bod/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
  setDeepSeekConfig,
  setMiMoConfig,
} from "../src/config/runtimeConfigStore";
import { runAnalyzeSampleRoute } from "../src/pipeline/analyzeSampleRoute";
import * as resolveProviders from "../src/providers/resolveProviders";

const validStructure = {
  ...demoCases[0].structure,
  explainabilityNotes: ["test note"],
};

describe("runAnalyzeSampleRoute", () => {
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
    delete process.env.PUBLIC_BASE_URL;
    vi.restoreAllMocks();
  });

  it("uses DeepSeek text analysis when MiMo is not configured", async () => {
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "test-deepseek-key",
      model: "deepseek-chat",
    });

    vi.spyOn(resolveProviders, "resolveAiProvider").mockReturnValue({
      name: "deepseek",
      analyzeSample: vi.fn().mockResolvedValue(validStructure),
      generatePlan: vi.fn(),
    });

    const result = await runAnalyzeSampleRoute({
      sampleName: "sample.mp4",
      templateId: "local-life-record",
      uploadedFileName: "stored.mp4",
    });

    expect(result.analysisSource).toBe("deepseek");
    expect(result.explainabilityNotes[0]).toContain("DeepSeek");
  });

  it("falls back to DeepSeek when MiMo fails", async () => {
    setMiMoConfig({
      baseUrl: "https://api.example.com/v1",
      apiKey: "test-mimo-key",
      model: "mimo-v1",
      fps: 30,
      mediaResolution: "1080p",
    });
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "test-deepseek-key",
      model: "deepseek-chat",
    });
    process.env.PUBLIC_BASE_URL = "https://example.com";

    vi.spyOn(resolveProviders, "getMiMoProviderIfConfigured").mockReturnValue({
      name: "mimo",
      understandVideo: vi.fn().mockRejectedValue(new Error("MiMo down")),
      analyzeStructure: vi.fn(),
    });

    vi.spyOn(resolveProviders, "resolveAiProvider").mockReturnValue({
      name: "deepseek",
      analyzeSample: vi.fn().mockResolvedValue(validStructure),
      generatePlan: vi.fn(),
    });

    const result = await runAnalyzeSampleRoute({
      sampleName: "sample.mp4",
      templateId: "local-life-record",
      uploadedFileName: "stored.mp4",
    });

    expect(result.analysisSource).toBe("deepseek");
    expect(result.fallbackReason).toContain("MiMo 不可用");
  });
});
