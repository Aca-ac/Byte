import { ViralStructureSchema } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { getMiMoConfig } from "../config/runtimeConfigStore";
import {
  getSystemPrompt,
  buildStructureAnalysisPrompt,
} from "../prompts";
import { resolveRuntimePrompt } from "../prompts/runtimePrompt";
import { resolveMiMoVideoUrl } from "../utils/mimoVideoPayload";
import { extractJson } from "./httpClient";
import { unwrapModelPayload } from "./mimoJsonUtils";
import {
  buildMiMoNarrativeVideoPrompt,
  MIMO_NARRATIVE_SYSTEM_PROMPT,
} from "./mimoNarrativePrompt";
import { buildViralStructureFromVideoUnderstanding } from "./mimoStructureFallback";
import {
  isMiMoPlaceholderSummary,
  normalizeVideoUnderstandingOutput,
} from "./mimoVideoUnderstanding";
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

      const narrativePrompt = buildMiMoNarrativeVideoPrompt(input);

      // 官方文档示例为自然语言描述，不用 response_format=json_object
      const content = await requestMimoCompletion(
        config,
        config.model,
        MIMO_NARRATIVE_SYSTEM_PROMPT,
        [
          {
            type: "video_url",
            video_url: { url: videoPayloadUrl },
            fps: config.fps,
            media_resolution: config.mediaResolution,
          },
          {
            type: "text",
            text: narrativePrompt,
          },
        ],
        { maxCompletionTokens: 2048 },
      );

      const result = parseModelJson(content);
      const normalized = normalizeVideoUnderstandingOutput(result, input);
      const parsed = VideoUnderstandingOutputSchema.safeParse(normalized);
      const output = parsed.success
        ? parsed.data
        : VideoUnderstandingOutputSchema.parse(
            normalizeVideoUnderstandingOutput(
              typeof content === "string" ? { content } : {},
              input,
            ),
          );

      if (isMiMoPlaceholderSummary(output.overallSummary)) {
        throw new Error(
          "MiMo returned an empty or unusable video description. Check API key, video URL accessibility, and video format.",
        );
      }

      return output;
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
