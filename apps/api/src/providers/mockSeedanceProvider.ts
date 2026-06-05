import type {
  SeedanceProvider,
  SeedanceGenerationInput,
  SeedanceTaskStatus,
} from "./types";
import { SeedanceTaskStatusSchema } from "./types";

// ── Mock Seedance Provider ──────────────────────────────────────
// 确定性 mock 实现，用于本地开发和测试。
// 不调用任何外部 API，而是模拟异步任务生命周期。
//
// 任务创建后立即返回 "queued"，内部使用 setTimeout 模拟
// Seedance 的异步处理过程。任务在可配置的延迟后自动完成。
//
// 模拟行为:
//   - createTask: 立即返回 queued 状态
//   - pollTask:  根据 taskId 前缀模拟进度推进
//     - "success-" 前缀: 始终成功
//     - "fail-" 前缀: 始终失败
//     - 其他: 基于时间推进

// ── 配置选项 ────────────────────────────────────────────────────

export interface MockSeedanceOptions {
  /** 进入 running 状态的延迟（毫秒），默认 1500 */
  runningDelayMs?: number;
  /** 进入 succeeded 状态的延迟（毫秒），默认 3000 */
  completeDelayMs?: number;
}

// ── 内部任务追踪 ────────────────────────────────────────────────

interface MockTask {
  taskId: string;
  status: "queued" | "running" | "succeeded" | "failed";
  progress: number;
  createdAt: number;
  updatedAt: number;
  resultUrl?: string;
  error?: string;
}

const mockTaskStore = new Map<string, MockTask>();
const pendingTimers = new Set<ReturnType<typeof setTimeout>>();

// ── 清理旧任务（超过 10 分钟）──────────────────────────────────

function cleanupStaleTasks() {
  const now = Date.now();
  const tenMinutes = 10 * 60 * 1000;
  for (const [id, task] of mockTaskStore) {
    if (now - task.createdAt > tenMinutes) {
      mockTaskStore.delete(id);
    }
  }
}

/** 清空所有 mock 任务和定时器（用于测试清理） */
export function resetMockSeedanceStore(): void {
  for (const timer of pendingTimers) {
    clearTimeout(timer);
  }
  pendingTimers.clear();
  mockTaskStore.clear();
}

// ── Provider 工厂 ────────────────────────────────────────────────

export function createMockSeedanceProvider(
  options: MockSeedanceOptions = {},
): SeedanceProvider {
  const { runningDelayMs = 1500, completeDelayMs = 3000 } = options;

  return {
    name: "mock-seedance",

    async createTask(
      _input: SeedanceGenerationInput,
    ): Promise<SeedanceTaskStatus> {
      cleanupStaleTasks();

      const taskId = `seedance-mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const now = Date.now();
      const iso = new Date(now).toISOString();

      const task: MockTask = {
        taskId,
        status: "queued",
        progress: 0,
        createdAt: now,
        updatedAt: now,
      };

      mockTaskStore.set(taskId, task);

      // 模拟异步处理
      if (runningDelayMs >= 0) {
        const runningTimer = setTimeout(() => {
          pendingTimers.delete(runningTimer);
          const t = mockTaskStore.get(taskId);
          if (t && t.status === "queued") {
            t.status = "running";
            t.progress = 30;
            t.updatedAt = Date.now();
          }
        }, runningDelayMs);
        pendingTimers.add(runningTimer);
      }

      if (completeDelayMs >= 0) {
        const completeTimer = setTimeout(() => {
          pendingTimers.delete(completeTimer);
          const t = mockTaskStore.get(taskId);
          if (t && t.status === "running") {
            t.status = "succeeded";
            t.progress = 100;
            t.resultUrl = `/media/${taskId}.mp4`;
            t.updatedAt = Date.now();
          }
        }, completeDelayMs);
        pendingTimers.add(completeTimer);
      }

      return SeedanceTaskStatusSchema.parse({
        taskId,
        status: "queued",
        createdAt: iso,
        updatedAt: iso,
      });
    },

    async pollTask(taskId: string): Promise<SeedanceTaskStatus> {
      const task = mockTaskStore.get(taskId);

      if (!task) {
        // 支持特殊测试 ID
        if (taskId.startsWith("seedance-mock-fail-")) {
          return SeedanceTaskStatusSchema.parse({
            taskId,
            status: "failed",
            progress: 0,
            error: "Mock Seedance task failed: simulated error",
            createdAt: new Date(Date.now() - 60000).toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }

        if (taskId.startsWith("seedance-mock-success-")) {
          return SeedanceTaskStatusSchema.parse({
            taskId,
            status: "succeeded",
            progress: 100,
            resultUrl: `/media/${taskId}.mp4`,
            createdAt: new Date(Date.now() - 60000).toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }

        throw new Error(`Seedance task not found: ${taskId}`);
      }

      return SeedanceTaskStatusSchema.parse({
        taskId: task.taskId,
        status: task.status,
        progress: task.progress,
        resultUrl: task.resultUrl,
        error: task.error,
        createdAt: new Date(task.createdAt).toISOString(),
        updatedAt: new Date(task.updatedAt).toISOString(),
      });
    },
  };
}
