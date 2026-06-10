import { ViralStructureSchema } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { getMiMoConfig } from "../config/runtimeConfigStore";
import {
  getSystemPrompt,
  buildVideoUnderstandingPrompt,
  buildStructureAnalysisPrompt,
} from "../prompts";
import { resolveRuntimePrompt } from "../prompts/runtimePrompt";
import {
  requestJson,
  type HttpClientConfig,
} from "./httpClient";
import type {
  MiMoProvider,
  StructureAnalysisInput,
  VideoUnderstandingInput,
  VideoUnderstandingOutput,
} from "./types";
import { VideoUnderstandingOutputSchema } from "./types";

// ── MiMo Provider（真实 API）────────────────────────────────────
// 调用 Volcengine MiMo API（OpenAI-compatible 格式）进行视频理解。
// API key 从 runtimeConfigStore 读取（支持运行时动态配置）。
// Prompt 模板从 ../prompts 集中管理。

// ── 请求封装 ────────────────────────────────────────────────────

function buildConfig(): { http: HttpClientConfig; model: string } {
  const config = getMiMoConfig();
  return {
    http: {
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      timeoutMs: 60_000,
      maxRetries: 3,
    },
    model: config.model,
  };
}

// ── MiMo Provider 工厂 ──────────────────────────────────────────

export function createMiMoProvider(): MiMoProvider {
  return {
    name: "mimo",

    async understandVideo(
      input: VideoUnderstandingInput,
    ): Promise<VideoUnderstandingOutput> {
      const { http, model } = buildConfig();

      if (!http.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      const fallbackPrompt = buildVideoUnderstandingPrompt(input);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "mimo",
        step: "understandVideo",
        fallbackSystemPrompt: getSystemPrompt("mimo", "understandVideo"),
        fallbackUserPrompt: fallbackPrompt,
        input,
      });
      const userContent = input.videoUrl
        ? [
            { type: "text" as const, text: runtimePrompt.userPrompt },
            { type: "video_url" as const, video_url: { url: input.videoUrl } },
          ]
        : undefined;

      const result = await requestJson(
        http,
        model,
        runtimePrompt.systemPrompt,
        runtimePrompt.userPrompt,
        { userContent },
      );
      return VideoUnderstandingOutputSchema.parse(result);
    },

    async analyzeStructure(
      input: StructureAnalysisInput,
    ): Promise<ViralStructure> {
      const { http, model } = buildConfig();

      if (!http.apiKey) {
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
      const result = await requestJson(http, model, runtimePrompt.systemPrompt, runtimePrompt.userPrompt);
      return ViralStructureSchema.parse(result);
    },
  };
}
