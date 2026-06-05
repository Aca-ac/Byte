import { randomUUID } from "node:crypto";
import type {
  VideoJob,
  VideoJobStatusResponse,
  SeedanceGenerationInput,
  SeedanceTaskStatus,
} from "../providers/types";
import { VideoJobStatusResponseSchema } from "../providers/types";

// ── Video Job Store ──────────────────────────────────────────────
// 服务端内存视频生成任务存储（适合 Demo 部署）。
//
// 每个 job 记录:
//   - jobId: 唯一标识
//   - status: queued → running → succeeded / failed / fallback
//   - seedanceTaskId: 对应的 Seedance 异步任务 ID
//   - resultUrl: 生成的 MP4 地址
//
// 服务重启后所有未完成的任务将丢失。

// ── Store ────────────────────────────────────────────────────────

const jobStore = new Map<string, VideoJob>();

// ── 清理 ─────────────────────────────────────────────────────────

const STALE_MS = 60 * 60 * 1000; // 1 小时

function cleanupStale() {
  const now = Date.now();
  for (const [id, job] of jobStore) {
    const createdAt = new Date(job.createdAt).getTime();
    if (now - createdAt > STALE_MS) {
      jobStore.delete(id);
    }
  }
}

// ── CRUD ─────────────────────────────────────────────────────────

/** 创建新 job */
export function createVideoJob(input: SeedanceGenerationInput): VideoJob {
  cleanupStale();

  const now = new Date().toISOString();
  const job: VideoJob = {
    jobId: `job-${randomUUID()}`,
    status: "queued",
    input,
    createdAt: now,
    updatedAt: now,
    fallbackUsed: false,
  };

  jobStore.set(job.jobId, job);
  return job;
}

/** 根据 jobId 查询 job */
export function getVideoJob(jobId: string): VideoJob | undefined {
  return jobStore.get(jobId);
}

/** 更新 job 状态 */
export function updateVideoJob(
  jobId: string,
  updates: Partial<Pick<VideoJob, "status" | "resultUrl" | "error" | "fallbackUsed" | "seedanceTaskId" | "updatedAt">>,
): VideoJob | undefined {
  const job = jobStore.get(jobId);
  if (!job) return undefined;

  Object.assign(job, updates, { updatedAt: new Date().toISOString() });
  return job;
}

/** 删除 job */
export function deleteVideoJob(jobId: string): boolean {
  return jobStore.delete(jobId);
}

/** 列出所有 job（用于调试） */
export function listVideoJobs(): VideoJob[] {
  return Array.from(jobStore.values());
}

/** 将 Seedance 任务状态合并到 job */
export function syncSeedanceStatus(
  job: VideoJob,
  seedanceStatus: SeedanceTaskStatus,
): VideoJobStatusResponse {
  // 防止终态被非终态覆盖（并发 GET 竞争保护）
  const terminalStatuses: VideoJob["status"][] = ["succeeded", "failed", "fallback"];
  if (terminalStatuses.includes(job.status) && seedanceStatus.status === "running") {
    // 返回当前终态，拒绝回退到 running
    return {
      jobId: job.jobId,
      status: job.status,
      input: job.input,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      progress: 100,
      resultUrl: job.resultUrl,
      error: job.error,
      fallbackUsed: job.fallbackUsed,
    };
  }

  const progress =
    seedanceStatus.status === "succeeded"
      ? 100
      : seedanceStatus.status === "running"
        ? seedanceStatus.progress ?? 50
        : seedanceStatus.status === "queued"
          ? seedanceStatus.progress ?? 0
          : seedanceStatus.progress ?? 0; // 保留已上报的 progress，而不是丢弃为 0

  // 构建响应对象（先于 store 修改）
  const nextStatus = seedanceStatus.status as VideoJob["status"];
  const response: VideoJobStatusResponse = {
    jobId: job.jobId,
    status: nextStatus,
    input: job.input,
    createdAt: job.createdAt,
    updatedAt: seedanceStatus.updatedAt,
    progress,
    resultUrl: seedanceStatus.resultUrl ?? job.resultUrl,
    error: seedanceStatus.error ?? job.error,
    fallbackUsed: job.fallbackUsed,
  };

  // 在修改 store 之前先校验响应
  const validated = VideoJobStatusResponseSchema.parse(response);

  // 更新 job 状态以匹配 Seedance 状态（校验通过后才执行副作用）
  if (seedanceStatus.status === "succeeded") {
    updateVideoJob(job.jobId, {
      status: "succeeded",
      resultUrl: seedanceStatus.resultUrl,
      updatedAt: seedanceStatus.updatedAt,
    });
  } else if (seedanceStatus.status === "failed") {
    updateVideoJob(job.jobId, {
      status: "failed",
      error: seedanceStatus.error ?? "Seedance task failed",
      updatedAt: seedanceStatus.updatedAt,
    });
  } else if (seedanceStatus.status === "running") {
    updateVideoJob(job.jobId, {
      status: "running",
      updatedAt: seedanceStatus.updatedAt,
    });
  }

  return validated;
}

/** 清空所有 job（仅用于测试） */
export function resetVideoJobStore(): void {
  jobStore.clear();
}
