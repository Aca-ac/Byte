import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import {
  WorkflowJobSchema,
  type JobStatus,
  type WorkflowJob,
} from "@bod/shared";
import type {
  VideoJob,
  VideoJobStatusResponse,
  SeedanceGenerationInput,
  SeedanceTaskStatus,
} from "../providers/types";
import { VideoJobStatusResponseSchema } from "../providers/types";
import { InMemoryStore, type LocalStore } from "./localStore";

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

const jobStore: LocalStore<VideoJob> = new InMemoryStore<VideoJob>();
const workflowJobStore: LocalStore<WorkflowJob> =
  new InMemoryStore<WorkflowJob>();
const workflowEventStore = new Map<string, WorkflowJobEvent[]>();
const workflowEvents = new EventEmitter();
const terminal = new Set(["succeeded", "failed", "fallback"]);

export type WorkflowJobEvent = {
  jobId: string;
  status: JobStatus["status"];
  progress: number;
  message: string;
  createdAt: string;
};

// ── 清理 ─────────────────────────────────────────────────────────

const STALE_MS = 60 * 60 * 1000; // 1 小时

function cleanupStale() {
  const now = Date.now();
  for (const [id, job] of jobStore) {
    const createdAt = new Date(job.createdAt).getTime();
    if (terminal.has(job.status) && now - createdAt > STALE_MS) {
      jobStore.delete(id);
    }
  }
  for (const [id, job] of workflowJobStore) {
    const createdAt = new Date(job.createdAt).getTime();
    if (terminal.has(job.status.status) && now - createdAt > STALE_MS) {
      workflowJobStore.delete(id);
      workflowEventStore.delete(id);
    }
  }
}

// ── CRUD ─────────────────────────────────────────────────────────

/** 创建新 job */
export function createVideoJob(
  input: SeedanceGenerationInput,
  ownerId = "demo",
): VideoJob {
  cleanupStale();

  const now = new Date().toISOString();
  const job: VideoJob = {
    ownerId,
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

export function createWorkflowJob(input: {
  ownerId?: string;
  planId: string;
  mode: WorkflowJob["mode"];
  targetSceneId?: string;
  scenePlans: WorkflowJob["scenePlans"];
  versionVariant?: WorkflowJob["versionVariant"];
}): WorkflowJob {
  cleanupStale();

  const now = new Date().toISOString();
  const job = WorkflowJobSchema.parse({
    ownerId: input.ownerId ?? "demo",
    jobId: `job-${randomUUID()}`,
    planId: input.planId,
    mode: input.mode,
    targetSceneId: input.targetSceneId,
    status: {
      status: "queued",
      progress: 0,
      updatedAt: now,
    },
    versionVariant: input.versionVariant ?? "balanced",
    scenePlans: input.scenePlans,
    artifacts: [],
    createdAt: now,
    updatedAt: now,
  });

  workflowJobStore.set(job.jobId, job);
  appendWorkflowJobEvent(job.jobId, {
    status: "queued",
    progress: 0,
    message: "Workflow job queued",
  });
  return job;
}

/** 根据 jobId 查询 job */
export function getVideoJob(
  jobId: string,
  ownerId?: string,
): VideoJob | undefined {
  const job = jobStore.get(jobId);
  return ownerId === undefined || job?.ownerId === ownerId ? job : undefined;
}

export function getWorkflowJob(
  jobId: string,
  ownerId?: string,
): WorkflowJob | undefined {
  const job = workflowJobStore.get(jobId);
  return ownerId === undefined || job?.ownerId === ownerId ? job : undefined;
}

/** 更新 job 状态 */
export function updateVideoJob(
  jobId: string,
  updates: Partial<
    Pick<
      VideoJob,
      | "status"
      | "resultUrl"
      | "error"
      | "fallbackUsed"
      | "seedanceTaskId"
      | "updatedAt"
    >
  >,
): VideoJob | undefined {
  const job = jobStore.get(jobId);
  if (!job) return undefined;
  if (terminal.has(job.status)) return job;

  Object.assign(job, updates, { updatedAt: new Date().toISOString() });
  jobStore.set(jobId, job);
  return job;
}

export function updateWorkflowJob(
  jobId: string,
  updates: Partial<Pick<WorkflowJob, "status" | "artifacts" | "updatedAt">>,
): WorkflowJob | undefined {
  const snapshot = workflowJobStore.read(jobId);
  if (!snapshot) return undefined;
  const current = snapshot.value;
  if (terminal.has(current.status.status)) return current;

  const next = WorkflowJobSchema.parse({
    ...current,
    ...updates,
    updatedAt: updates.updatedAt ?? new Date().toISOString(),
  });
  return workflowJobStore.compareAndSwap(jobId, snapshot.version, next)
    ? next
    : workflowJobStore.get(jobId);
}

export function appendWorkflowJobEvent(
  jobId: string,
  event: Omit<WorkflowJobEvent, "jobId" | "createdAt">,
): WorkflowJobEvent {
  const next = {
    jobId,
    createdAt: new Date().toISOString(),
    ...event,
  };
  const events = workflowEventStore.get(jobId) ?? [];
  events.push(next);
  if (events.length > 1000) events.shift();
  workflowEventStore.set(jobId, events);
  workflowEvents.emit(jobId, next);
  return next;
}

export function listWorkflowJobEvents(jobId: string): WorkflowJobEvent[] {
  return workflowEventStore.get(jobId) ?? [];
}

export function subscribeWorkflowJob(
  jobId: string,
  listener: (event: WorkflowJobEvent) => void,
): () => void {
  if (workflowEvents.listenerCount(jobId) >= 20)
    throw new Error("Too many job subscribers");
  workflowEvents.on(jobId, listener);
  return () => {
    workflowEvents.off(jobId, listener);
  };
}

/** 删除 job */
export function deleteVideoJob(jobId: string): boolean {
  return jobStore.delete(jobId);
}

/** 列出所有 job（用于调试） */
export function listVideoJobs(ownerId?: string): VideoJob[] {
  return Array.from(jobStore.values()).filter(
    (job) => ownerId === undefined || job.ownerId === ownerId,
  );
}

/** 将 Seedance 任务状态合并到 job */
export function syncSeedanceStatus(
  job: VideoJob,
  seedanceStatus: SeedanceTaskStatus,
): VideoJobStatusResponse {
  // 防止终态被非终态覆盖（并发 GET 竞争保护）
  const terminalStatuses: VideoJob["status"][] = [
    "succeeded",
    "failed",
    "fallback",
  ];
  if (terminalStatuses.includes(job.status)) {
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
        ? (seedanceStatus.progress ?? 50)
        : seedanceStatus.status === "queued"
          ? (seedanceStatus.progress ?? 0)
          : (seedanceStatus.progress ?? 0); // 保留已上报的 progress，而不是丢弃为 0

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
  workflowJobStore.clear();
  workflowEventStore.clear();
  workflowEvents.removeAllListeners();
}
