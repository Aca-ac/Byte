import {
  GapReportSchema,
  GeneratedTimelineSchema,
  ViralStructureSchema,
} from "@bod/shared";
import type {
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
} from "./types";

interface OpenAiCompatibleConfig {
  baseUrl: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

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

async function requestJson(
  config: OpenAiCompatibleConfig,
  model: string,
  prompt: string,
) {
  const response = await fetch(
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
              "You are a video structure transfer engine. Return strict JSON only. Do not claim rendered video output.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
      }),
    },
  );

  if (!response.ok) {
    throw new Error(
      `OpenAI-compatible request failed: ${response.status} ${await response.text()}`,
    );
  }

  const payload = (await response.json()) as ChatCompletionResponse;
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI-compatible response had no message content.");
  }

  return extractJson(content);
}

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
      const prompt = [
        "Analyze this sample video metadata and return a ViralStructure JSON object.",
        `sampleName: ${input.sampleName}`,
        `templateId: ${input.templateId}`,
        `durationSeconds: ${input.durationSeconds ?? "unknown"}`,
        "Required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots, pacing, style, explainabilityNotes.",
      ].join("\n");

      return ViralStructureSchema.parse(
        await requestJson(config, config.visionModel, prompt),
      );
    },
    async generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput> {
      const prompt = [
        "Generate a short-video transfer plan from the following structure, brief, materials, and options.",
        "Return JSON with exactly two top-level keys: gapReport and timeline.",
        JSON.stringify(input, null, 2),
      ].join("\n");
      const payload = await requestJson(config, config.textModel, prompt);
      const objectPayload = payload as Record<string, unknown>;
      return {
        gapReport: GapReportSchema.parse(objectPayload.gapReport),
        timeline: GeneratedTimelineSchema.parse(objectPayload.timeline),
      };
    },
  };
}
