import { traceModel } from "../services/diagnostics";
import { fetchWithRetry, type HttpClientConfig } from "./httpClient";
import { measureOperation, recordUsage } from "../services/observability";
import { ioQueue } from "../services/workQueue";

export type MiMoMediaResolution = "default" | "max";

export interface MiMoVideoContentPart {
  type: "video_url";
  video_url: { url: string };
  fps: number;
  media_resolution: MiMoMediaResolution;
}

export interface MiMoImageContentPart {
  type: "image_url";
  image_url: { url: string };
}

export interface MiMoTextContentPart {
  type: "text";
  text: string;
}

export type MiMoUserContentPart =
  | MiMoVideoContentPart
  | MiMoImageContentPart
  | MiMoTextContentPart;

interface ChatCompletionResponse {
  usage?: unknown;
  choices?: Array<{
    message?: { content?: string };
  }>;
}

export interface MiMoRequestConfig extends HttpClientConfig {
  fps: number;
  mediaResolution: MiMoMediaResolution;
}

/** Normalize legacy Admin values (e.g. fps=30, mediaResolution=1080p). */
export function normalizeMiMoFps(fps: number): number {
  if (!Number.isFinite(fps) || fps > 10) return 2;
  return Math.max(0.1, fps);
}

export function normalizeMiMoMediaResolution(
  value: string,
): MiMoMediaResolution {
  return value === "max" ? "max" : "default";
}

export function buildMiMoAuthHeaders(apiKey: string): Record<string, string> {
  return {
    "content-type": "application/json",
    "api-key": apiKey,
  };
}

async function requestMimoCompletionInner(
  config: MiMoRequestConfig,
  model: string,
  systemPrompt: string,
  userContent: MiMoUserContentPart[],
  options?: { jsonObject?: boolean; maxCompletionTokens?: number },
): Promise<string> {
  traceModel("mimo", model, systemPrompt);
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    max_completion_tokens: options?.maxCompletionTokens ?? 4096,
  };

  if (options?.jsonObject) {
    body.response_format = { type: "json_object" };
  }

  const response = await fetchWithRetry(
    `${config.baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: buildMiMoAuthHeaders(config.apiKey),
      body: JSON.stringify(body),
    },
    config,
  );

  if (!response.ok) {
    const responseBody = await response.text().catch(() => "(no body)");
    throw new Error(`MiMo request failed: ${response.status} ${responseBody}`);
  }

  const payload = (await response.json()) as ChatCompletionResponse;
  recordUsage(payload.usage);
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("MiMo response had no message content.");
  }

  return content;
}

export function requestMimoCompletion(
  ...args: Parameters<typeof requestMimoCompletionInner>
): Promise<string> {
  return ioQueue.run(
    () => measureOperation("mimo", () => requestMimoCompletionInner(...args)),
    providerRequestContext.getStore()?.signal,
  );
}
import { providerRequestContext } from "./requestContext";
