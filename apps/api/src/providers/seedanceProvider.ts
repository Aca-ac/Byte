import { getSeedanceConfig } from "../config/runtimeConfigStore";
import {
  fetchWithRetry,
  type HttpClientConfig,
} from "./httpClient";
import type {
  SeedanceProvider,
  SeedanceGenerationInput,
  SeedanceTaskStatus,
} from "./types";
import { SeedanceTaskStatusSchema } from "./types";

// ── Seedance Provider（真实 API）─────────────────────────────────
// 调用 Volcengine Seedance API 进行 AI 视频生成。
// 使用异步任务模式：创建任务 → 轮询状态 → 获取结果。
// API key 从 runtimeConfigStore 读取（支持运行时动态配置）。

// ── Seedance API 请求/响应类型 ──────────────────────────────────

/** Seedance 创建任务的请求体 */
interface SeedanceCreateRequest {
  model: string;
  prompt: string;
  duration: number;
  ratio: string;
}

/** Seedance 创建任务的响应体 */
interface SeedanceCreateResponse {
  id: string;
  status: string;
  created_at?: string;
}

/** Seedance 查询任务的响应体 */
interface SeedanceQueryResponse {
  id: string;
  status: string;
  progress?: number;
  output?: {
    video_url?: string;
  };
  error?: {
    message?: string;
  };
  created_at: string;
  updated_at?: string;
}

// ── 状态映射 ────────────────────────────────────────────────────

function mapSeedanceStatus(raw: string): SeedanceTaskStatus["status"] {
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
      return "failed";
    default:
      // 未知状态视为失败，避免任务永远卡在非终态
      console.warn(`Seedance: unrecognized API status "${raw}", treating as failed`);
      return "failed";
  }
}

// ── 配置 ────────────────────────────────────────────────────────

function buildConfig(): { http: HttpClientConfig; model: string; duration: number; ratio: string } {
  const config = getSeedanceConfig();
  return {
    http: {
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      timeoutMs: 90_000,
      maxRetries: 3,
    },
    model: config.model,
    duration: config.duration,
    ratio: config.ratio,
  };
}

// ── Seedance Provider 工厂 ──────────────────────────────────────

export function createSeedanceProvider(): SeedanceProvider {
  return {
    name: "seedance",

    async createTask(
      input: SeedanceGenerationInput,
    ): Promise<SeedanceTaskStatus> {
      const { http, model, duration, ratio } = buildConfig();

      if (!http.apiKey) {
        throw new Error(
          "SEEDANCE_API_KEY is required for real Seedance provider. Set it in .env or via Admin API.",
        );
      }

      const createPayload: SeedanceCreateRequest = {
        model,
        prompt: input.prompt,
        duration: input.durationSeconds ?? duration,
        ratio: input.ratio || ratio,
      };

      const response = await fetchWithRetry(
        `${http.baseUrl.replace(/\/$/, "")}/video/generations`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${http.apiKey}`,
          },
          body: JSON.stringify(createPayload),
        },
        http,
      );

      if (!response.ok) {
        const body = await response.text().catch(() => "(no body)");
        throw new Error(
          `Seedance create task failed: ${response.status} ${body}`,
        );
      }

      const data = (await response.json()) as SeedanceCreateResponse;
      const now = new Date().toISOString();

      return SeedanceTaskStatusSchema.parse({
        taskId: data.id,
        status: mapSeedanceStatus(data.status),
        createdAt: data.created_at ?? now,
        updatedAt: now,
      });
    },

    async pollTask(taskId: string): Promise<SeedanceTaskStatus> {
      const { http } = buildConfig();

      if (!http.apiKey) {
        throw new Error(
          "SEEDANCE_API_KEY is required for real Seedance provider. Set it in .env or via Admin API.",
        );
      }

      const response = await fetchWithRetry(
        `${http.baseUrl.replace(/\/$/, "")}/video/generations/${taskId}`,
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
          `Seedance poll task failed: ${response.status} ${body}`,
        );
      }

      const data = (await response.json()) as SeedanceQueryResponse;

      const now = new Date().toISOString();
      return SeedanceTaskStatusSchema.parse({
        taskId: data.id,
        status: mapSeedanceStatus(data.status),
        progress: data.progress,
        resultUrl: data.output?.video_url,
        error: data.error?.message,
        createdAt: data.created_at ?? now,
        updatedAt: data.updated_at ?? data.created_at ?? now,
      });
    },
  };
}
