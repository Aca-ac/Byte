import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { SceneGenerationPlanSchema } from "@bod/shared";
import { RedisWorkflowRepository } from "../src/workflows/redisRepository";
import { DurableWorkflowQueue } from "../src/workflows/queue";
import { workflowConfig } from "../src/workflows/config";
import { startWorkflowWorker } from "../src/workflows/worker";
import { createMockSeedanceProvider } from "../src/providers";

vi.mock("@bod/renderer", () => ({
  renderTimeline: vi.fn(),
  renderFilm: vi.fn(
    async (input: {
      outputPath: string;
      onProgress: (progress: number) => void;
    }) => {
      const { writeFile } = await import("node:fs/promises");
      input.onProgress(100);
      await writeFile(input.outputPath, "synthetic fixture, not a real MP4");
    },
  ),
}));

describe.skipIf(!process.env.TEST_REDIS_URL)("durable workflow worker", () => {
  it("keeps a failed queue entry when replaying an already failed repository job", async () => {
    const connection = new Redis(process.env.TEST_REDIS_URL!, {
      maxRetriesPerRequest: null,
    });
    const config = {
      ...workflowConfig(),
      prefix: `bod:{terminal-${randomUUID()}}`,
    };
    const repository = new RedisWorkflowRepository(connection, config);
    const queue = new DurableWorkflowQueue(repository, config);
    const worker = await startWorkflowWorker({
      repository,
      config,
      seedance: createMockSeedanceProvider(),
      onError: () => undefined,
    });
    try {
      const job = await repository.submit(
        {
          planId: "failed-replay",
          mode: "full-video",
          scenePlans: [
            SceneGenerationPlanSchema.parse({
              sceneId: "card",
              route: "dynamic-card",
              reason: "test",
              params: {},
              inputAssets: [],
              expectedOutput: "motion-card",
              fallbackRoute: "subtitle-packaging",
              displayLabel: "卡片",
            }),
          ],
        },
        "alice",
      );
      await repository.claim(job.jobId, "fixture");
      await repository.update(
        job.jobId,
        "fixture",
        {
          status: {
            status: "failed",
            progress: 0,
            failureReason: "Before BullMQ completion",
            updatedAt: new Date().toISOString(),
          },
        },
        "failed",
      );
      await queue.dispatch();
      const queued = await queue.queue.getJob(job.jobId);
      await expect.poll(() => queued!.getState()).toBe("failed");
      expect((await repository.read(job.jobId))?.job.status.status).toBe(
        "failed",
      );
    } finally {
      await worker.close();
      await queue.close();
      const keys = await connection.keys(`${config.prefix}:*`);
      if (keys.length) await connection.del(...keys);
      await connection.quit();
    }
  }, 15000);
  it("shares global concurrency across workers and retains exhausted failures", async () => {
    const connection = new Redis(process.env.TEST_REDIS_URL!, {
      maxRetriesPerRequest: null,
    });
    const config = {
      ...workflowConfig(),
      prefix: `bod:{global-${randomUUID()}}`,
      concurrency: 2,
      startsPerSecond: 100,
      attempts: 2,
    };
    const repository = new RedisWorkflowRepository(connection, config);
    const queue = new DurableWorkflowQueue(repository, config);
    let running = 0;
    let maximum = 0;
    const attempts = new Map<string, number>();
    const execute = async (
      job: import("@bod/shared").WorkflowJob,
      context: import("../src/routes/video").WorkflowExecContext,
    ) => {
      attempts.set(job.jobId, (attempts.get(job.jobId) ?? 0) + 1);
      running += 1;
      maximum = Math.max(maximum, running);
      try {
        await delay(60);
        if (job.planId === "failure")
          throw new Error("Synthetic permanent render failure");
        await context.notify!(
          {
            status: {
              status: "succeeded",
              progress: 100,
              updatedAt: new Date().toISOString(),
            },
          },
          "finished",
        );
      } finally {
        running -= 1;
      }
    };
    const workers = [];
    try {
      await queue.start(() => undefined);
      for (let index = 0; index < 2; index += 1)
        workers.push(
          await startWorkflowWorker({
            repository,
            config,
            seedance: createMockSeedanceProvider(),
            onError: () => undefined,
            execute,
          }),
        );
      const scenePlans = [
        SceneGenerationPlanSchema.parse({
          sceneId: "card",
          route: "dynamic-card",
          reason: "test",
          inputAssets: [],
          params: {},
          expectedOutput: "motion-card",
          fallbackRoute: "subtitle-packaging",
          displayLabel: "卡片",
        }),
      ];
      const jobs = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          repository.submit(
            {
              planId: index === 0 ? "failure" : "success",
              mode: "full-video",
              scenePlans,
            },
            "alice",
          ),
        ),
      );
      await queue.dispatch();
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline && (await repository.outstanding()))
        await delay(25);
      expect(await repository.outstanding()).toBe(0);
      expect(maximum).toBe(2);
      expect(attempts.get(jobs[0].jobId)).toBe(2);
      expect((await repository.read(jobs[0].jobId))?.job.status.status).toBe(
        "failed",
      );
      const failedJob = await queue.queue.getJob(jobs[0].jobId);
      await expect.poll(() => failedJob!.getState()).toBe("failed");
      for (const job of jobs.slice(1))
        expect((await repository.read(job.jobId))?.job.status.status).toBe(
          "succeeded",
        );
    } finally {
      for (const worker of workers) await worker.close();
      await queue.close();
      const keys = await connection.keys(`${config.prefix}:*`);
      if (keys.length) await connection.del(...keys);
      await connection.quit();
    }
  }, 15000);
  it("executes the existing renderer pipeline and releases capacity", async () => {
    const connection = new Redis(process.env.TEST_REDIS_URL!, {
      maxRetriesPerRequest: null,
    });
    const config = {
      ...workflowConfig(),
      prefix: `bod:{worker-${randomUUID()}}`,
      startsPerSecond: 100,
    };
    const repository = new RedisWorkflowRepository(connection, config);
    const queue = new DurableWorkflowQueue(repository, config);
    const errors: unknown[] = [];
    const worker = await startWorkflowWorker({
      repository,
      config,
      seedance: createMockSeedanceProvider(),
      onError: (error) => errors.push(error),
    });
    try {
      const job = await repository.submit(
        {
          planId: "worker",
          mode: "full-video",
          scenePlans: [
            SceneGenerationPlanSchema.parse({
              sceneId: "card",
              route: "dynamic-card",
              reason: "test scene",
              params: {},
              inputAssets: [],
              expectedOutput: "motion-card",
              fallbackRoute: "subtitle-packaging",
              displayLabel: "卡片",
            }),
          ],
        },
        "alice",
      );
      await queue.dispatch();
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline && (await repository.outstanding()) !== 0)
        await delay(25);
      const result = await repository.read(job.jobId);
      expect(result?.job.status.status).toBe("succeeded");
      expect(result?.job.artifacts).toHaveLength(2);
      expect(await repository.outstanding()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await worker.close();
      await queue.close();
      const keys = await connection.keys(`${config.prefix}:*`);
      if (keys.length) await connection.del(...keys);
      await connection.quit();
    }
  });
});
