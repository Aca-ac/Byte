// ── 共享 HTTP 客户端工具 ──────────────────────────────────────
// 被 MiMo、DeepSeek 等真实 provider 复用。
// 提供指数退避重试、超时控制、JSON 解析。
//
// 与 openAiCompatibleProvider 中的 fetchWithRetry 逻辑一致，
// 抽取为独立模块以避免各 provider 重复实现。

// ---- types ----------------------------------------------------------------

export interface HttpClientConfig {
  baseUrl: string;
  apiKey: string;
  /** Request timeout in ms (default 30s) */
  timeoutMs?: number;
  /** Max retries for transient failures (default 3) */
  maxRetries?: number;
}

export interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: string };
    delta?: { content?: string };
  }>;
}

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "video_url"; video_url: { url: string } };

export interface RequestJsonOptions {
  userContent?: ChatContentPart[];
}

// ---- utilities ------------------------------------------------------------

function isTransient(status: number): boolean {
  return status === 429 || status >= 500;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---- fetch with retry & timeout -------------------------------------------

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  config: HttpClientConfig,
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

export function extractJson(content: string): unknown {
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

// ---- JSON request helper (non-streaming) ----------------------------------

export async function requestJson(
  config: HttpClientConfig,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  options?: RequestJsonOptions,
): Promise<unknown> {
  const userMessageContent =
    options?.userContent && options.userContent.length > 0
      ? options.userContent
      : userPrompt;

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
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessageContent },
        ],
      }),
    },
    config,
  );

  if (!response.ok) {
    const body = await response.text().catch(() => "(no body)");
    throw new Error(
      `Provider request failed: ${response.status} ${body}`,
    );
  }

  const payload = (await response.json()) as ChatCompletionResponse;
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Provider response had no message content.");
  }

  return extractJson(content);
}
