import {
  GapReportSchema,
  GeneratedTimelineSchema,
  ViralStructureSchema,
} from "@bod/shared";
import type {
  AdjustPlanInput,
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
  GeneratePlanStreamChunk,
} from "./types";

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

function isTransient(status: number): boolean {
  return status === 429 || status >= 500;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  config: OpenAiCompatibleConfig,
): Promise<Response> {
  const maxRetries = config.maxRetries ?? 3;
  const timeoutMs = config.timeoutMs ?? 30_000;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });

      if (!response.ok && isTransient(response.status) && attempt < maxRetries) {
        const backoff = Math.min(1000 * 2 ** attempt, 8000);
        await delay(backoff);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        const backoff = Math.min(1000 * 2 ** attempt, 8000);
        await delay(backoff);
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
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
              "You are a video structure transfer engine. Return strict JSON only. Do not claim rendered video output.",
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

async function* requestStream(
  config: OpenAiCompatibleConfig,
  model: string,
  prompt: string,
): AsyncIterable<string> {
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
        stream: true,
        messages: [
          {
            role: "system",
            content:
              "You are a video structure transfer engine. Return strict JSON only.",
          },
          { role: "user", content: prompt },
        ],
      }),
    },
    config,
  );

  if (!response.ok || !response.body) {
    throw new Error(
      `Stream request failed: ${response.status} ${await response.text().catch(() => "")}`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") return;
        try {
          const parsed = JSON.parse(data) as ChatCompletionResponse;
          const chunk = parsed.choices?.[0]?.delta?.content;
          if (chunk) yield chunk;
        } catch {
          // skip malformed SSE lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ---- options guide ---------------------------------------------------------

function buildAdjustmentInstructions(
  adjustments: AdjustPlanInput["adjustments"],
): string {
  const lines: string[] = [];
  if (adjustments.hookStyle) {
    lines.push(`- HOOK: Change the opening approach to: "${adjustments.hookStyle}". Rewrite the hook scene's script and visual direction accordingly.`);
  }
  if (adjustments.sellingPointOrder && adjustments.sellingPointOrder.length > 0) {
    lines.push(`- SELLING POINTS: Reorder the development/proof scenes to emphasize: ${adjustments.sellingPointOrder.join(" → ")}.`);
  }
  if (adjustments.packagingStyle) {
    lines.push(`- PACKAGING: Apply "${adjustments.packagingStyle}" visual style to ALL scenes. Override every scene's packaging array.`);
  }
  if (adjustments.pacing) {
    lines.push(`- PACING: Change overall rhythm to "${adjustments.pacing}". Adjust scene durations and script lengths accordingly.`);
  }
  if (adjustments.endingExpression) {
    lines.push(`- ENDING: Change the CTA/ending to: "${adjustments.endingExpression}". Rewrite the final scene's script and visual direction.`);
  }
  if (lines.length === 0) {
    lines.push("- No specific adjustments requested. Keep the original plan unchanged.");
  }
  lines.push("- Preserve all schema invariants: each scene must reference sourceSlotIds, gapReport must align with timeline.");
  return lines.join("\n");
}

function buildOptionsGuide(
  options: GeneratePlanInput["options"],
): string {
  const lines: string[] = [];
  const label = options.versionLabel ?? "标准版";

  if (label.includes("节奏") || options.pacing === "fast") {
    lines.push(
      "- Style: HIGH-ENERGY. Short punchy scripts (≤25 chars). Fast cuts. Intense rhythm. Exclamatory tone.",
    );
  } else if (label.includes("共鸣") || options.pacing === "slow") {
    lines.push(
      "- Style: EMOTIONAL. Storytelling scripts. Slow pacing with pauses. Soft reflective tone. Leave breathing room.",
    );
  } else {
    lines.push(
      "- Style: BALANCED. Standard pacing and tone. Default approach.",
    );
  }

  if (options.subtitleDensity === "high") {
    lines.push("- Subtitles: HIGH density. Add text overlays to every scene. Use caption-heavy packaging (大字标题, 高密度字幕).");
  } else if (options.subtitleDensity === "low") {
    lines.push("- Subtitles: LOW density. Minimize text on screen. Let visuals speak. Avoid subtitle-heavy packaging.");
  } else {
    lines.push("- Subtitles: MEDIUM density. Default subtitle usage.");
  }

  lines.push(
    `- The versionLabel "${label}" is the creative direction. Make scenes, scripts, and packaging reflect this identity.`,
  );

  return lines.join("\n");
}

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
      const lines = [
        "Analyze this sample video metadata and return a ViralStructure JSON object.",
        `sampleName: ${input.sampleName}`,
        `templateId: ${input.templateId}`,
        `durationSeconds: ${input.durationSeconds ?? "unknown"}`,
      ];

      if (input.videoMetadata) {
        const m = input.videoMetadata;
        lines.push(
          `Video probe data:`,
          `- Duration: ${m.durationSeconds}s`,
          `- Resolution: ${m.width}x${m.height}`,
          `- FPS: ${m.fps}`,
          `- Codec: ${m.codec}`,
          `- Format: ${m.format}`,
        );
        if (input.sceneBoundaries && input.sceneBoundaries.length > 0) {
          lines.push(
            `Detected ${input.sceneBoundaries.length} scene boundaries at timestamps: ${input.sceneBoundaries.map((s) => `${s.startTimeSeconds}s-${s.endTimeSeconds}s`).join(", ")}`,
          );
        }
      }

      lines.push(
        "Required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots, pacing, style, explainabilityNotes.",
      );

      const prompt = lines.join("\n");

      return ViralStructureSchema.parse(
        await requestJson(config, config.visionModel, prompt),
      );
    },

    async generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput> {
      const optionsGuide = buildOptionsGuide(input.options);
      const prompt = [
        "Generate a short-video transfer plan from the following structure, brief, materials, and options.",
        "Return JSON with exactly two top-level keys: gapReport and timeline.",
        "",
        "CRITICAL — Version differentiation guide:",
        optionsGuide,
        "",
        "Input data:",
        JSON.stringify(input, null, 2),
      ].join("\n");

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
      const optionsGuide = buildOptionsGuide(input.options);
      const prompt = [
        "Generate a short-video transfer plan from the following structure, brief, materials, and options.",
        "Return JSON with exactly two top-level keys: gapReport and timeline.",
        "",
        "CRITICAL — Version differentiation guide:",
        optionsGuide,
        "",
        "Input data:",
        JSON.stringify(input, null, 2),
      ].join("\n");

      // accumulate streamed chunks and parse at the end
      let fullContent = "";
      try {
        for await (const chunk of requestStream(config, config.textModel, prompt)) {
          fullContent += chunk;
        }

        const parsed = extractJson(fullContent) as Record<string, unknown>;

        const gapReport = GapReportSchema.parse(parsed.gapReport);
        const timeline = GeneratedTimelineSchema.parse(parsed.timeline);

        yield { type: "gapReport", payload: gapReport };

        for (const scene of timeline.scenes) {
          await delay(50); // simulate streaming pacing
          yield { type: "scene", payload: scene };
        }

        yield { type: "timeline", payload: timeline };
        yield { type: "done" };
      } catch (error) {
        yield {
          type: "error",
          payload: error instanceof Error ? error.message : "Stream generation failed",
        };
      }
    },

    async adjustPlan(input: AdjustPlanInput): Promise<GeneratePlanOutput> {
      const adjustmentLines = buildAdjustmentInstructions(input.adjustments);
      const optionsGuide = buildOptionsGuide(input.options);
      const prompt = [
        "You are adjusting an existing short-video transfer plan. Apply the following adjustments to the original plan.",
        "Return JSON with exactly two top-level keys: gapReport and timeline.",
        "",
        "CRITICAL — Apply these specific adjustments:",
        adjustmentLines,
        "",
        "Version differentiation guide:",
        optionsGuide,
        "",
        "Original plan input:",
        JSON.stringify(
          {
            structure: input.structure,
            brief: input.brief,
            materials: input.materials,
            options: input.options,
          },
          null,
          2,
        ),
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
