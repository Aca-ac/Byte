import {
  GapReportSchema,
  GeneratedTimelineSchema,
  ViralStructureSchema,
} from "@bod/shared";
import {
  OPENAI_COMPAT_SYSTEM_PROMPT,
  buildOpenAiAnalyzePrompt,
  buildOpenAiGeneratePrompt,
  buildOpenAiAdjustPrompt,
} from "../prompts";
import type {
  AdjustPlanInput,
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
  GeneratePlanStreamChunk,
} from "./types";
import {
  requestJson as requestSharedJson,
  requestTextStream,
} from "./httpClient";
import { parsePlanStream } from "./planStreaming";

// ---- configuration --------------------------------------------------------

export interface OpenAiCompatibleConfig {
  baseUrl: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
  /** Request timeout in ms (default 30s) */
  timeoutMs?: number;
  /** Max retries for transient failures (default 3) */
  maxRetries?: number;
}

// ---- low-level fetch with retry & timeout --------------------------------

// ---- JSON parsing ---------------------------------------------------------

// ---- request helpers ------------------------------------------------------

async function requestJson(
  config: OpenAiCompatibleConfig,
  model: string,
  prompt: string,
) {
  return requestSharedJson(config, model, OPENAI_COMPAT_SYSTEM_PROMPT, prompt);
}

// ---- streaming ------------------------------------------------------------

// ---- provider factory -----------------------------------------------------

export function createOpenAiCompatibleProvider(
  config: OpenAiCompatibleConfig,
): AiProvider {
  if (!config.apiKey) {
    throw new Error(
      "OPENAI_COMPAT_API_KEY is required when AI_PROVIDER=openai-compatible.",
    );
  }

  return {
    name: "openai-compatible",

    async analyzeSample(input: AnalyzeSampleInput) {
      const prompt = buildOpenAiAnalyzePrompt(
        input.sampleName,
        input.templateId,
        input.durationSeconds,
        input.videoMetadata,
        input.sceneBoundaries,
      );

      return ViralStructureSchema.parse(
        await requestJson(config, config.visionModel, prompt),
      );
    },

    async generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput> {
      const prompt = buildOpenAiGeneratePrompt(input);

      const payload = await requestJson(config, config.textModel, prompt);
      const objectPayload = payload as Record<string, unknown>;
      return {
        gapReport: GapReportSchema.parse(objectPayload.gapReport),
        timeline: GeneratedTimelineSchema.parse(objectPayload.timeline),
      };
    },

    async *generatePlanStream(
      input: GeneratePlanInput,
    ): AsyncIterable<GeneratePlanStreamChunk> {
      const prompt = buildOpenAiGeneratePrompt(input);

      try {
        const ndjson =
          'Output NDJSON events, one strict JSON object per line: {"type":"gapReport","payload":GapReport}, each {"type":"scene","payload":TimelineScene}, finally {"type":"timeline","payload":GeneratedTimeline}. Final scenes must exactly match streamed scenes; contiguous timing from zero; total duration equals scene duration sum. No Markdown or done event.';
        yield* parsePlanStream(
          requestTextStream(
            config,
            config.textModel,
            ndjson,
            `${prompt}\n${ndjson}`,
          ),
          input.structure,
          input.materials,
        );
      } catch (error) {
        yield {
          type: "error",
          payload:
            error instanceof Error ? error.message : "Stream generation failed",
        };
      }
    },

    async adjustPlan(input: AdjustPlanInput): Promise<GeneratePlanOutput> {
      const { adjustments, ...rest } = input;
      const prompt = buildOpenAiAdjustPrompt(rest, adjustments);

      const payload = await requestJson(config, config.textModel, prompt);
      const objectPayload = payload as Record<string, unknown>;
      return {
        gapReport: GapReportSchema.parse(objectPayload.gapReport),
        timeline: GeneratedTimelineSchema.parse(objectPayload.timeline),
      };
    },
  };
}
