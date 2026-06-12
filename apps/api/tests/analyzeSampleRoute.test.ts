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

const usefulVideoUnderstanding = {
  id: "vu-night-market",
  sampleName: "sample.mp4",
  analyzedAt: "2026-06-11T00:00:00.000Z",
  durationSeconds: 12,
  scenes: [
    {
      sceneIndex: 0,
      startTimeSeconds: 0,
      endTimeSeconds: 4,
      description: "Night market storefront with a long queue and moving handheld shot.",
      objects: ["storefront", "queue", "food stall"],
      actions: ["walking toward storefront", "showing queue"],
      onScreenText: ["Hidden local snack shop"],
      shotType: "motion" as const,
    },
  ],
  overallSummary:
    "Night market storefront video with a visible queue, handheld push-in, food stall details, and neon sign ending.",
  styleNotes: ["handheld local-life pacing", "warm neon night colors"],
  detectedStructure: {
    estimatedPhases: ["hook", "setup", "development", "proof", "cta"],
    rhythmPattern: "balanced" as const,
    dominantShotTypes: ["motion", "detail"],
  },
  processingNotes: ["test video understanding"],
};

function visibleAnalysisText(result: {
  fallbackReason?: string;
  explainabilityNotes: string[];
}): string {
  return [result.fallbackReason, ...result.explainabilityNotes]
    .filter(Boolean)
    .join("\n");
}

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

  it("uses generic text analysis wording when video analysis is not configured", async () => {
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
    expect(result.explainabilityNotes[0]).toContain("文本辅助解析");
    expect(visibleAnalysisText(result)).not.toMatch(/MiMo|DeepSeek/i);
  });

  it("falls back to text analysis with generic wording when video analysis fails", async () => {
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
    expect(result.fallbackReason).toContain("视频解析不可用");
    expect(visibleAnalysisText(result)).not.toMatch(/MiMo|DeepSeek/i);
  });

  it("passes successful video understanding into text deep analysis", async () => {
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

    const understandVideo = vi.fn().mockResolvedValue(usefulVideoUnderstanding);
    const analyzeStructure = vi.fn().mockResolvedValue(validStructure);
    vi.spyOn(resolveProviders, "getMiMoProviderIfConfigured").mockReturnValue({
      name: "mimo",
      understandVideo,
      analyzeStructure,
    });

    const analyzeSample = vi.fn().mockResolvedValue({
      ...validStructure,
      sampleSummary: "Deep text analysis structure summary",
      explainabilityNotes: ["deep text analysis note"],
    });
    vi.spyOn(resolveProviders, "resolveAiProvider").mockReturnValue({
      name: "deepseek",
      analyzeSample,
      generatePlan: vi.fn(),
    });

    const result = await runAnalyzeSampleRoute({
      sampleName: "sample.mp4",
      templateId: "local-life-record",
      uploadedFileName: "stored.mp4",
    });

    expect(understandVideo).toHaveBeenCalled();
    expect(analyzeSample).toHaveBeenCalledWith(
      expect.objectContaining({
        videoUnderstanding: usefulVideoUnderstanding,
      }),
    );
    expect(analyzeStructure).not.toHaveBeenCalled();
    expect(result.analysisSource).toBe("deepseek");
    expect(result.sampleSummary).toContain("Night market storefront");
    expect(visibleAnalysisText(result)).toContain("Night market storefront");
  });

  it("passes matched knowledge cases into text deep analysis", async () => {
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "test-deepseek-key",
      model: "deepseek-chat",
    });

    const analyzeSample = vi.fn().mockResolvedValue(validStructure);
    vi.spyOn(resolveProviders, "resolveAiProvider").mockReturnValue({
      name: "deepseek",
      analyzeSample,
      generatePlan: vi.fn(),
    });

    await runAnalyzeSampleRoute({
      sampleName: "night-market-local-snack.mp4",
      templateId: "local-life-record",
      uploadedFileName: "stored.mp4",
    });

    expect(analyzeSample).toHaveBeenCalledWith(
      expect.objectContaining({
        knowledgeMatches: expect.arrayContaining([
          expect.objectContaining({
            case: expect.objectContaining({ templateId: "local-life-record" }),
            reason: expect.any(String),
          }),
        ]),
      }),
    );
  });

  it("does not expose optional text analysis failure when MiMo structure analysis succeeds", async () => {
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

    const analyzeStructure = vi.fn().mockResolvedValue(validStructure);
    vi.spyOn(resolveProviders, "getMiMoProviderIfConfigured").mockReturnValue({
      name: "mimo",
      understandVideo: vi.fn().mockResolvedValue(usefulVideoUnderstanding),
      analyzeStructure,
    });

    vi.spyOn(resolveProviders, "resolveAiProvider").mockReturnValue({
      name: "deepseek",
      analyzeSample: vi.fn().mockResolvedValue({
        id: "bad-shape",
        title: "Bad shape",
        templateId: "local-life-record",
        sourceVideoName: "sample.mp4",
        sampleSummary: "bad output with incomplete slots",
        durationSeconds: 12,
        slots: [{ id: "slot-1", phase: "opening" }],
        pacing: "fast",
        style: { subtitleDensity: "dense" },
        explainabilityNotes: "bad",
      }),
      generatePlan: vi.fn(),
    });

    const result = await runAnalyzeSampleRoute({
      sampleName: "sample.mp4",
      templateId: "local-life-record",
      uploadedFileName: "stored.mp4",
    });

    expect(analyzeStructure).toHaveBeenCalled();
    expect(result.analysisSource).toBe("mimo");
    expect(result.fallbackReason).toBeUndefined();
    expect(visibleAnalysisText(result)).not.toContain(
      "backup text analysis returned invalid structure JSON",
    );
  });

  it("uses readable generic fallback reason when video and text analysis both fail", async () => {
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
      understandVideo: vi.fn().mockRejectedValue(
        new Error(
          'MiMo request failed: 400 {"error":{"message":"Multimodal data is corrupted or cannot be processed."}}',
        ),
      ),
      analyzeStructure: vi.fn(),
    });

    vi.spyOn(resolveProviders, "resolveAiProvider").mockReturnValue({
      name: "deepseek",
      analyzeSample: vi.fn().mockResolvedValue({
        id: "bad-shape",
        title: "Bad shape",
        templateId: "local-life-record",
        sourceVideoName: "sample.mp4",
        sampleSummary: "bad output with incomplete slots",
        durationSeconds: 12,
        slots: [{ id: "slot-1", phase: "opening" }],
        pacing: "fast",
        style: { subtitleDensity: "dense" },
        explainabilityNotes: "bad",
      }),
      generatePlan: vi.fn(),
    });

    const result = await runAnalyzeSampleRoute({
      sampleName: "sample.mp4",
      templateId: "local-life-record",
      uploadedFileName: "stored.mp4",
    });

    expect(result.analysisSource).toBe("mock");
    expect(result.fallbackReason).toContain("视频解析服务无法处理该视频");
    expect(result.fallbackReason).toContain("backup text analysis returned invalid structure JSON");
    expect(result.fallbackReason).not.toContain("invalid_type");
    expect(result.fallbackReason).not.toContain("Multimodal data is corrupted");
    expect(visibleAnalysisText(result)).not.toMatch(/MiMo|DeepSeek/i);
  });
});
