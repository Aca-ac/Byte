import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { SceneGenerationPlanSchema } from "@bod/shared";
import { RedisWorkflowRepository } from "../src/workflows/redisRepository";
import { DurableWorkflowQueue } from "../src/workflows/queue";
import { workflowConfig } from "../src/workflows/config";

describe.skipIf(!process.env.TEST_REDIS_URL)(
  "durable outbox publishing",
  () => {
    it("replays a reservation into one BullMQ job and survives repeated dispatch", async () => {
      const connection = new Redis(process.env.TEST_REDIS_URL!, {
        maxRetriesPerRequest: 1,
      });
      const config = {
        ...workflowConfig(),
        prefix: `bod:{queue-${randomUUID()}}`,
      };
      const repository = new RedisWorkflowRepository(connection, config);
      const queue = new DurableWorkflowQueue(repository, config);
      try {
        const job = await repository.submit(
          {
            planId: "outbox",
            mode: "full-video",
            scenePlans: [
              SceneGenerationPlanSchema.parse({
                sceneId: "card",
                route: "dynamic-card",
                reason: "test card",
                inputAssets: [],
                params: {},
                expectedOutput: "motion-card",
                fallbackRoute: "subtitle-packaging",
                displayLabel: "卡片",
              }),
            ],
          },
          "alice",
          "same",
        );
        await queue.dispatch();
        await connection.sadd(repository.key("outbox"), job.jobId);
        await queue.dispatch();
        expect(await repository.pending()).toEqual([]);
        expect((await queue.queue.getJob(job.jobId))?.data).toEqual({
          jobId: job.jobId,
        });
        expect(await queue.queue.getWaitingCount()).toBe(1);
      } finally {
        await queue.close();
        const keys = await connection.keys(`${config.prefix}:*`);
        if (keys.length) await connection.del(...keys);
        await connection.quit();
      }
    });
  },
);
