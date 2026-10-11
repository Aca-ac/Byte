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
import { fetchWithRetry, requestTextStream } from "./httpClient";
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

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: string };
    delta?: { content?: string };
  }>;
}

// ---- JSON parsing ---------------------------------------------------------

function extractJson(content: string): unknown {
  const trimmed = content.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed);
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced?.[1]) {
    return JSON.parse(fenced[1]);
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
  }

  throw new Error("Model response did not contain JSON.");
}

// ---- request helpers ------------------------------------------------------

async function requestJson(
  config: OpenAiCompatibleConfig,
  model: string,
  prompt: string,
) {
  const response = await fetchWithRetry(
    `${config.baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              OPENAI_COMPAT_SYSTEM_PROMPT,
          },
          { role: "user", content: prompt },
        ],
      }),
    },
    config,
  );

  if (!response.ok) {
    const body = await response.text().catch(() => "(no body)");
    throw new Error(
      `OpenAI-compatible request failed: ${response.status} ${body}`,
    );
  }

  const payload = (await response.json()) as ChatCompletionResponse;
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI-compatible response had no message content.");
  }

  return extractJson(content);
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
        const ndjson = 'Output NDJSON events, one strict JSON object per line: {"type":"gapReport","payload":GapReport}, each {"type":"scene","payload":TimelineScene}, finally {"type":"timeline","payload":GeneratedTimeline}. Final scenes must exactly match streamed scenes; contiguous timing from zero; total duration equals scene duration sum. No Markdown or done event.';
        yield* parsePlanStream(requestTextStream(config, config.textModel, ndjson, `${prompt}\n${ndjson}`), input.structure, input.materials);
      } catch (error) {
        yield {
          type: "error",
          payload: error instanceof Error ? error.message : "Stream generation failed",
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
