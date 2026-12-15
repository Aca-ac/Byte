import { traceModel } from "../services/diagnostics";
// ── 共享 HTTP 客户端工具 ──────────────────────────────────────
// 被 MiMo、DeepSeek 等真实 provider 复用。
// 提供指数退避重试、超时控制、JSON 解析。
//
// 与 openAiCompatibleProvider 中的 fetchWithRetry 逻辑一致，
// 抽取为独立模块以避免各 provider 重复实现。

// ---- types ----------------------------------------------------------------

import {
  incrementMetric,
  measureOperation,
  recordUsage,
  beginOperation,
} from "../services/observability";
import { ioQueue } from "../services/workQueue";
import { providerRequestContext } from "./requestContext";

export interface HttpClientConfig {
  provider?: "deepseek" | "openai-compatible";
  baseUrl: string;
  apiKey: string;
  /** Request timeout in ms (default 30s) */
  timeoutMs?: number;
  /** Max retries for transient failures (default 3) */
  maxRetries?: number;
  idleTimeoutMs?: number;
  totalTimeoutMs?: number;
  onRetry?: (event: {
    attempt: number;
    delayMs: number;
    status?: number;
  }) => void;
}

export interface ChatCompletionResponse {
  usage?: unknown;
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

export function abortableDelay(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function retryDelay(response: Response | undefined, attempt: number): number {
  const header = response?.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    const milliseconds = Number.isFinite(seconds)
      ? seconds * 1000
      : Date.parse(header) - Date.now();
    if (Number.isFinite(milliseconds) && milliseconds >= 0) return milliseconds;
  }
  return Math.floor(Math.random() * Math.min(1000 * 2 ** attempt, 8000));
}

function managedResponse(
  response: Response,
  controller: AbortController,
  cleanup: () => void,
  idleTimeoutMs: number,
): Response {
  if (!response.body) {
    cleanup();
    return response;
  }
  const reader = response.body.getReader();
  let idleTimer: ReturnType<typeof setTimeout>;
  let finished = false;
  let streamController: ReadableStreamDefaultController<Uint8Array>;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(idleTimer);
    controller.signal.removeEventListener("abort", abort);
    cleanup();
  };
  const abort = () => {
    if (finished) return;
    streamController.error(controller.signal.reason);
    finish();
    void reader.cancel(controller.signal.reason).catch(() => undefined);
  };
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(
      () => controller.abort(new Error("Response idle timeout")),
      idleTimeoutMs,
    );
  };
  const body = new ReadableStream<Uint8Array>({
    start(current) {
      streamController = current;
      controller.signal.addEventListener("abort", abort, { once: true });
      resetIdle();
      if (controller.signal.aborted) abort();
    },
    async pull(current) {
      if (finished) return;
      try {
        const chunk = await reader.read();
        if (finished) return;
        if (chunk.done) {
          finish();
          current.close();
          reader.releaseLock();
        } else {
          resetIdle();
          current.enqueue(chunk.value);
        }
      } catch (error) {
        if (!finished) {
          finish();
          current.error(error);
        }
      }
    },
    async cancel(reason) {
      finish();
      await reader.cancel(reason);
    },
  });
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

// ---- fetch with retry & timeout -------------------------------------------

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  config: HttpClientConfig,
): Promise<Response> {
  init = {
    ...init,
    signal: init.signal ?? providerRequestContext.getStore()?.signal,
  };
  const maxRetries = providerRequestContext.getStore()?.disableRetries
    ? 0
    : (config.maxRetries ?? 3);
  const timeoutMs = config.timeoutMs ?? 30_000;
  const deadline =
    Date.now() +
    (config.totalTimeoutMs ?? timeoutMs * (maxRetries + 1) + 30_000);
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    init.signal?.throwIfAborted();
    if (Date.now() >= deadline) throw new Error("Request total timeout");
    const controller = new AbortController();
    const callerAbort = () => controller.abort(init.signal?.reason);
    init.signal?.addEventListener("abort", callerAbort, { once: true });
    const timer = setTimeout(
      () => controller.abort(new Error("Request timeout")),
      Math.min(timeoutMs, deadline - Date.now()),
    );
    const cleanup = () => {
      clearTimeout(timer);
      init.signal?.removeEventListener("abort", callerAbort);
    };
    let response: Response | undefined;

    try {
      response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });

      if (
        !response.ok &&
        isTransient(response.status) &&
        attempt < maxRetries
      ) {
        await response.body?.cancel();
      } else {
        return managedResponse(
          response,
          controller,
          cleanup,
          config.idleTimeoutMs ?? timeoutMs,
        );
      }
    } catch (error) {
      lastError = error;
      cleanup();
      init.signal?.throwIfAborted();
      if (attempt >= maxRetries) throw error;
    }
    cleanup();
    const backoff = retryDelay(response, attempt);
    if (backoff >= deadline - Date.now())
      throw new Error("Retry exceeds request total timeout");
    config.onRetry?.({
      attempt: attempt + 1,
      delayMs: backoff,
      status: response?.status,
    });
    incrementMetric("retries");
    await abortableDelay(backoff, init.signal ?? undefined);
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

async function requestJsonInner(
  config: HttpClientConfig,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  options?: RequestJsonOptions,
): Promise<unknown> {
  traceModel(config.provider ?? "openai-compatible", model, systemPrompt);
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
    throw new Error(`Provider request failed: ${response.status} ${body}`);
  }

  const payload = (await response.json()) as ChatCompletionResponse;
  recordUsage(payload.usage);
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Provider response had no message content.");
  }

  return extractJson(content);
}

export function requestJson(
  ...args: Parameters<typeof requestJsonInner>
): Promise<unknown> {
  return ioQueue.run(
    () => measureOperation("llm-json", () => requestJsonInner(...args)),
    providerRequestContext.getStore()?.signal,
  );
}

export async function* requestTextStream(
  config: HttpClientConfig,
  model: string,
  systemPrompt: string,
  userPrompt: string,
): AsyncIterable<string> {
  const release = await ioQueue.acquire(
    providerRequestContext.getStore()?.signal,
  );
  traceModel(config.provider ?? "openai-compatible", model, systemPrompt);
  const finish = beginOperation("llm-stream");
  let succeeded = false;
  try {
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
          stream: true,
          stream_options: { include_usage: true },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      },
      config,
    );
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(`Streaming provider failed: ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const parse = (line: string): string | null => {
      if (!line.startsWith("data:")) return null;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return null;
      const payload = JSON.parse(data) as ChatCompletionResponse;
      recordUsage(payload.usage);
      return payload.choices?.[0]?.delta?.content ?? null;
    };
    try {
      for (;;) {
        const item = await reader.read();
        if (item.done) break;
        buffer += decoder.decode(item.value, { stream: true });
        if (buffer.length > 1_000_000)
          throw new Error("Provider frame too large");
        let newline: number;
        while ((newline = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (line === "data: [DONE]") {
            succeeded = true;
            return;
          }
          const content = parse(line);
          if (content) yield content;
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        const content = parse(buffer.trim());
        if (content) yield content;
      }
      succeeded = true;
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  } finally {
    finish(succeeded);
    release();
  }
}
