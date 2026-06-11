import { ViralStructureSchema } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { getMiMoConfig } from "../config/runtimeConfigStore";
import {
  getSystemPrompt,
  buildVideoUnderstandingPrompt,
  buildStructureAnalysisPrompt,
} from "../prompts";
import { resolveRuntimePrompt } from "../prompts/runtimePrompt";
import { resolveMiMoVideoUrl } from "../utils/mimoVideoPayload";
import { extractJson } from "./httpClient";
import { unwrapModelPayload } from "./mimoJsonUtils";
import { buildViralStructureFromVideoUnderstanding } from "./mimoStructureFallback";
import { normalizeVideoUnderstandingOutput } from "./mimoVideoUnderstanding";
import {
  normalizeMiMoFps,
  normalizeMiMoMediaResolution,
  requestMimoCompletion,
  type MiMoRequestConfig,
} from "./mimoHttpClient";
import type {
  MiMoProvider,
  StructureAnalysisInput,
  VideoUnderstandingInput,
  VideoUnderstandingOutput,
} from "./types";
import { VideoUnderstandingOutputSchema } from "./types";

// ── MiMo Provider（小米官方 API）────────────────────────────────
// 文档：https://api.xiaomimimo.com — 视频 URL 或 Base64 多模态理解
// 认证头：api-key（非 Bearer）

function buildConfig(): MiMoRequestConfig & { model: string } {
  const config = getMiMoConfig();
  return {
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: 120_000,
    maxRetries: 2,
    model: config.model,
    fps: normalizeMiMoFps(config.fps),
    mediaResolution: normalizeMiMoMediaResolution(config.mediaResolution),
  };
}

function parseModelJson(content: string): unknown {
  try {
    return unwrapModelPayload(extractJson(content));
  } catch {
    return unwrapModelPayload(content);
  }
}

export function createMiMoProvider(): MiMoProvider {
  return {
    name: "mimo",

    async understandVideo(
      input: VideoUnderstandingInput,
    ): Promise<VideoUnderstandingOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      const videoPayloadUrl = await resolveMiMoVideoUrl(
        input.videoUrl,
        input.videoFilePath,
      );

      const fallbackPrompt = buildVideoUnderstandingPrompt(input);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "mimo",
        step: "understandVideo",
        fallbackSystemPrompt: getSystemPrompt("mimo", "understandVideo"),
        fallbackUserPrompt: fallbackPrompt,
        input,
      });

      // 官方示例：video_url 在前，text 在后；fps / media_resolution 与 type 同级
      const content = await requestMimoCompletion(
        config,
        config.model,
        runtimePrompt.systemPrompt,
        [
          {
            type: "video_url",
            video_url: { url: videoPayloadUrl },
            fps: config.fps,
            media_resolution: config.mediaResolution,
          },
          {
            type: "text",
            text: runtimePrompt.userPrompt,
          },
        ],
        { jsonObject: true, maxCompletionTokens: 4096 },
      );

      const result = parseModelJson(content);
      const normalized = normalizeVideoUnderstandingOutput(result, input);
      const parsed = VideoUnderstandingOutputSchema.safeParse(normalized);
      if (parsed.success) {
        return parsed.data;
      }

      const narrativeFallback = normalizeVideoUnderstandingOutput(
        typeof content === "string" ? { content } : {},
        input,
      );
      return VideoUnderstandingOutputSchema.parse(narrativeFallback);
    },

    async analyzeStructure(
      input: StructureAnalysisInput,
    ): Promise<ViralStructure> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      const fallbackPrompt = buildStructureAnalysisPrompt(input);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "mimo",
        step: "analyzeStructure",
        fallbackSystemPrompt: getSystemPrompt("mimo", "analyzeStructure"),
        fallbackUserPrompt: fallbackPrompt,
        input,
      });

      try {
        const content = await requestMimoCompletion(
          config,
          config.model,
          runtimePrompt.systemPrompt,
          [{ type: "text", text: runtimePrompt.userPrompt }],
          { jsonObject: true, maxCompletionTokens: 4096 },
        );

        const result = parseModelJson(content);
        const parsed = ViralStructureSchema.safeParse(result);
        if (parsed.success) {
          return parsed.data;
        }
      } catch {
        // fall through to template-based structure from video understanding
      }

      return buildViralStructureFromVideoUnderstanding(input);
    },
  };
}
