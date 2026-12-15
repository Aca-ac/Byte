import { traceModel } from "../services/diagnostics";
import { fetchWithRetry, type HttpClientConfig } from "./httpClient";
import { ioQueue } from "../services/workQueue";
import { providerRequestContext } from "./requestContext";

/** 火山方舟 Seedance 官方 content 片段 */
export type ArkSeedanceContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ArkSeedanceCreateResponse {
  id: string;
  status?: string;
  created_at?: number | string;
}

export interface ArkSeedanceQueryResponse {
  id: string;
  status: string;
  content?: {
    video_url?: string;
  };
  error?: { message?: string; code?: string } | string;
  progress?: number;
  created_at?: number | string;
  updated_at?: number | string;
}

export interface BuildArkSeedancePromptOptions {
  durationSeconds: number;
  ratio: string;
  cameraFixed: boolean;
  watermark: boolean;
}

/** 将场景 prompt 与官方 CLI 风格参数拼入 text 字段 */
export function buildArkSeedancePrompt(
  prompt: string,
  options: BuildArkSeedancePromptOptions,
): string {
  const flags = [
    `--duration ${options.durationSeconds}`,
    `--ratio ${options.ratio}`,
    `--camerafixed ${String(options.cameraFixed)}`,
    `--watermark ${String(options.watermark)}`,
  ];
  return `${prompt.trim()}  ${flags.join(" ")}`;
}

export function mapArkSeedanceStatus(
  raw: string,
): "queued" | "running" | "succeeded" | "failed" {
  switch (raw.toLowerCase()) {
    case "pending":
    case "queued":
      return "queued";
    case "processing":
    case "running":
      return "running";
    case "completed":
    case "succeeded":
    case "success":
      return "succeeded";
    case "failed":
    case "error":
    case "expired":
    case "cancelled":
      return "failed";
    default:
      console.warn(
        `Ark Seedance: unrecognized API status "${raw}", treating as failed`,
      );
      return "failed";
  }
}

function toIsoTimestamp(value: number | string | undefined): string {
  if (value == null) return new Date().toISOString();
  if (typeof value === "number") {
    const ms = value < 1_000_000_000_000 ? value * 1000 : value;
    return new Date(ms).toISOString();
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed)
    ? new Date().toISOString()
    : new Date(parsed).toISOString();
}

function extractArkError(
  error: ArkSeedanceQueryResponse["error"],
): string | undefined {
  if (!error) return undefined;
  if (typeof error === "string") return error;
  return error.message ?? error.code;
}

export async function createArkSeedanceTask(
  http: HttpClientConfig,
  model: string,
  content: ArkSeedanceContentPart[],
): Promise<ArkSeedanceCreateResponse> {
  traceModel("seedance", model, JSON.stringify(content));
  const release = await ioQueue.acquire(
    providerRequestContext.getStore()?.signal,
  );
  try {
    const response = await fetchWithRetry(
      `${http.baseUrl.replace(/\/$/, "")}/contents/generations/tasks`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${http.apiKey}`,
        },
        body: JSON.stringify({ model, content }),
      },
      http,
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "(no body)");
      throw new Error(
        `Ark Seedance create task failed: ${response.status} ${body}`,
      );
    }

    return (await response.json()) as ArkSeedanceCreateResponse;
  } finally {
    release();
  }
}

export async function queryArkSeedanceTask(
  http: HttpClientConfig,
  taskId: string,
): Promise<ArkSeedanceQueryResponse> {
  const release = await ioQueue.acquire(
    providerRequestContext.getStore()?.signal,
  );
  try {
    const response = await fetchWithRetry(
      `${http.baseUrl.replace(/\/$/, "")}/contents/generations/tasks/${encodeURIComponent(taskId)}`,
      {
        method: "GET",
        headers: {
          authorization: `Bearer ${http.apiKey}`,
        },
      },
      http,
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "(no body)");
      throw new Error(
        `Ark Seedance poll task failed: ${response.status} ${body}`,
      );
    }

    return (await response.json()) as ArkSeedanceQueryResponse;
  } finally {
    release();
  }
}

export function toSeedanceTaskStatus(
  data: ArkSeedanceQueryResponse | ArkSeedanceCreateResponse,
) {
  const now = new Date().toISOString();
  return {
    taskId: data.id,
    status: mapArkSeedanceStatus(data.status ?? "queued"),
    progress: "progress" in data ? data.progress : undefined,
    resultUrl: "content" in data ? data.content?.video_url : undefined,
    error: "content" in data ? extractArkError(data.error) : undefined,
    createdAt: toIsoTimestamp(data.created_at),
    updatedAt:
      "updated_at" in data && data.updated_at != null
        ? toIsoTimestamp(data.updated_at)
        : (toIsoTimestamp(data.created_at) ?? now),
  };
}
