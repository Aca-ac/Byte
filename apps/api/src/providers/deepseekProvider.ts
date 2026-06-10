import {
  GapReportSchema,
  GeneratedTimelineSchema,
} from "@bod/shared";
import { getDeepSeekConfig } from "../config/runtimeConfigStore";
import {
  getSystemPrompt,
  buildMaterialUnderstandingPrompt,
  buildTransferPlanningPrompt,
} from "../prompts";
import { resolveRuntimePrompt } from "../prompts/runtimePrompt";
import {
  requestJson,
  type HttpClientConfig,
} from "./httpClient";
import type {
  DeepSeekProvider,
  MaterialUnderstandingInput,
  MaterialUnderstandingOutput,
  TransferPlanningInput,
  TransferPlanningOutput,
} from "./types";
import { MaterialUnderstandingOutputSchema } from "./types";

// ── DeepSeek Provider（真实 API）─────────────────────────────────
// 调用 DeepSeek API（OpenAI-compatible 格式）进行推理和规划。
// API key 从 runtimeConfigStore 读取（支持运行时动态配置）。
// Prompt 模板从 ../prompts 集中管理。

function buildConfig(): HttpClientConfig {
  const config = getDeepSeekConfig();
  return {
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: 60_000,
    maxRetries: 3,
  };
}

// ── DeepSeek Provider 工厂 ──────────────────────────────────────

export function createDeepSeekProvider(): DeepSeekProvider {
  return {
    name: "deepseek",

    async understandMaterials(
      input: MaterialUnderstandingInput,
    ): Promise<MaterialUnderstandingOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "DEEPSEEK_API_KEY is required for real DeepSeek provider. Set it in .env or via Admin API.",
        );
      }

      const fallbackPrompt = buildMaterialUnderstandingPrompt(input);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "deepseek",
        step: "understandMaterials",
        fallbackSystemPrompt: getSystemPrompt("deepseek", "understandMaterials"),
        fallbackUserPrompt: fallbackPrompt,
        input,
      });
      const result = await requestJson(
        config,
        getDeepSeekConfig().model,
        runtimePrompt.systemPrompt,
        runtimePrompt.userPrompt,
      );
      return MaterialUnderstandingOutputSchema.parse(result);
    },

    async planTransfer(
      input: TransferPlanningInput,
    ): Promise<TransferPlanningOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "DEEPSEEK_API_KEY is required for real DeepSeek provider. Set it in .env or via Admin API.",
        );
      }

      const fallbackPrompt = buildTransferPlanningPrompt(input);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "deepseek",
        step: "planTransfer",
        fallbackSystemPrompt: getSystemPrompt("deepseek", "planTransfer"),
        fallbackUserPrompt: fallbackPrompt,
        input,
      });
      const result = await requestJson(
        config,
        getDeepSeekConfig().model,
        runtimePrompt.systemPrompt,
        runtimePrompt.userPrompt,
      );
      const objectPayload = result as Record<string, unknown>;
      return {
        gapReport: GapReportSchema.parse(objectPayload.gapReport),
        timeline: GeneratedTimelineSchema.parse(objectPayload.timeline),
      };
    },
  };
}
