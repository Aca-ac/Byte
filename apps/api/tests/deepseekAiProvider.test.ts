import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoCases } from "@bod/shared";
import { DEEPSEEK_SYSTEM_PROMPT, rankKnowledgeCases } from "@bod/shared";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
  setDeepSeekConfig,
} from "../src/config/runtimeConfigStore";
import * as httpClient from "../src/providers/httpClient";
import { createDeepSeekAiProvider } from "../src/providers/deepseekAiProvider";
import { loadKnowledgeCases } from "../src/services/knowledgeCaseStore";

vi.mock("../src/providers/httpClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/providers/httpClient")>();
  return {
    ...actual,
    requestJson: vi.fn(),
  };
});

describe("createDeepSeekAiProvider analyzeSample", () => {
  beforeEach(() => {
    resetRuntimeConfig();
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.test/v1",
      apiKey: "test-deepseek-key",
      model: "deepseek-chat",
    });
  });

  afterEach(async () => {
    vi.mocked(httpClient.requestJson).mockReset();
    resetRuntimeConfig();
    await flushRuntimeConfigStore();
  });

  it("injects upstream video understanding into the text analysis prompt", async () => {
    const structure = {
      ...demoCases[0].structure,
      id: "structure-from-deepseek",
      sampleSummary: "Night market structure from deep text analysis",
    };
    vi.mocked(httpClient.requestJson).mockResolvedValue(structure);

    const result = await createDeepSeekAiProvider().analyzeSample({
      sampleName: "sample.mp4",
      templateId: "local-life-record",
      durationSeconds: 12,
      videoUnderstanding: {
        id: "vu-night-market",
        sampleName: "sample.mp4",
        analyzedAt: "2026-06-11T00:00:00.000Z",
        durationSeconds: 12,
        scenes: [
          {
            sceneIndex: 0,
            startTimeSeconds: 0,
            endTimeSeconds: 4,
            description:
              "Night market storefront with a long queue and handheld push-in.",
            objects: ["storefront", "queue"],
            actions: ["walking", "showing queue"],
            onScreenText: ["Hidden local snack shop"],
            shotType: "motion",
          },
        ],
        overallSummary:
          "Night market storefront video with a visible queue and food stall details.",
        styleNotes: ["warm neon colors", "handheld local-life pacing"],
        detectedStructure: {
          estimatedPhases: ["hook", "setup", "development", "proof", "cta"],
          rhythmPattern: "balanced",
          dominantShotTypes: ["motion", "detail"],
        },
        processingNotes: ["test video understanding"],
      },
    });

    expect(result.id).toBe("structure-from-deepseek");

    const userPrompt = vi.mocked(httpClient.requestJson).mock.calls[0][3];

    expect(userPrompt).toContain("Upstream video understanding");
    expect(userPrompt).toContain("Night market storefront video");
    expect(userPrompt).toContain("Night market storefront with a long queue");
    expect(userPrompt).toContain("Do not replace this with a generic template");
  });

  it("injects ffmpeg metadata and matched knowledge cases into the structure prompt", async () => {
    vi.mocked(httpClient.requestJson).mockResolvedValue({
      ...demoCases[0].structure,
      id: "structure-with-knowledge",
    });
    const knowledgeMatches = rankKnowledgeCases(await loadKnowledgeCases(), {
      templateId: "local-life-record",
      contentTags: ["night market", "queue", "local snack", "storefront"],
      materialTypes: ["video"],
      limit: 2,
    });

    await createDeepSeekAiProvider().analyzeSample({
      sampleName: "night-market.mp4",
      templateId: "local-life-record",
      durationSeconds: 12,
      videoMetadata: {
        durationSeconds: 12,
        width: 1080,
        height: 1920,
        fps: 30,
        codec: "h264",
        format: "mp4",
      },
      sceneBoundaries: [
        { startTimeSeconds: 0, endTimeSeconds: 3 },
        { startTimeSeconds: 3, endTimeSeconds: 8 },
      ],
      knowledgeMatches,
    });

    const systemPrompt = vi.mocked(httpClient.requestJson).mock.calls[0][2];
    const userPrompt = vi.mocked(httpClient.requestJson).mock.calls[0][3];

    expect(systemPrompt).toBe(DEEPSEEK_SYSTEM_PROMPT);
    expect(userPrompt).toContain("1080x1920");
    expect(userPrompt).toContain("0s-3s");
    expect(userPrompt).toContain("Human-curated knowledge cases");
    expect(userPrompt).toContain("not RAG");
    expect(userPrompt).toContain(knowledgeMatches[0].case.id);
    expect(userPrompt).toContain(knowledgeMatches[0].reason);
  });
});
