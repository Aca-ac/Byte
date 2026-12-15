import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { afterEach, describe, expect, it } from "vitest";
import { SceneGenerationPlanSchema } from "@bod/shared";
import { RedisWorkflowRepository } from "../src/workflows/redisRepository";

const redisUrl = process.env.TEST_REDIS_URL;
const clients: Redis[] = [];
const prefixes: string[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) {
    for (const prefix of prefixes) {
      const keys = await client.keys(`${prefix}:*`);
      if (keys.length) await client.del(...keys);
    }
    await client.quit();
  }
  prefixes.length = 0;
});

function repository(capacity = 10, burst = 20) {
  const client = new Redis(redisUrl!, { maxRetriesPerRequest: 1 });
  clients.push(client);
  const prefix = `bod:{test-${randomUUID()}}`;
  prefixes.push(prefix);
  return new RedisWorkflowRepository(client, {
    prefix,
    capacity,
    burst,
    refillPerSecond: 1,
    retentionSeconds: 3600,
  });
}

const input = {
  planId: "durable-plan",
  mode: "full-video" as const,
  scenePlans: [
    SceneGenerationPlanSchema.parse({
      sceneId: "scene-1",
      route: "dynamic-card",
      reason: "Test a queued scene",
      inputAssets: [],
      params: {},
      expectedOutput: "motion-card",
      fallbackRoute: "subtitle-packaging",
      displayLabel: "测试卡片",
    }),
  ],
};

describe.skipIf(!redisUrl)("real Redis workflow repository", () => {
  it("rejects writes and claims when the actual BullMQ lease has expired", async () => {
    const store = repository();
    const job = await store.submit(input, "alice");
    const lease = {
      key: store.key(`video:${job.jobId}:lock`),
      token: "bull-token",
    };
    await store.redis.set(lease.key, lease.token);
    await store.claim(job.jobId, "worker", lease);
    await store.redis.del(lease.key);
    await expect(store.update(job.jobId, "worker", {}, "late")).rejects.toThrow(
      /lease/i,
    );
    await expect(store.claim(job.jobId, "replacement", lease)).rejects.toThrow(
      /lease/i,
    );
  });
  it("joins racing idempotent requests, rejects conflicts and separates owners", async () => {
    const store = repository();
    const jobs = await Promise.all(
      Array.from({ length: 20 }, () => store.submit(input, "alice", "one-key")),
    );
    expect(new Set(jobs.map((job) => job.jobId)).size).toBe(1);
    expect(await store.outstanding()).toBe(1);
    await expect(
      store.submit({ ...input, planId: "other" }, "alice", "one-key"),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(await store.get(jobs[0].jobId, "bob")).toBeUndefined();
    expect((await store.submit(input, "bob", "one-key")).jobId).not.toBe(
      jobs[0].jobId,
    );
  });

  it("enforces atomic capacity and owner rate budgets without charging replays", async () => {
    const store = repository(2, 20);
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, index) =>
        store.submit(input, "alice", `key-${index}`),
      ),
    );
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(2);
    expect(await store.outstanding()).toBe(2);
    const limited = repository(10, 1);
    const first = await limited.submit(input, "alice", "same");
    expect((await limited.submit(input, "alice", "same")).jobId).toBe(
      first.jobId,
    );
    await expect(
      limited.submit(input, "alice", "different"),
    ).rejects.toMatchObject({ statusCode: 429 });
  });

  it("persists outbox/events/checkpoints and fences stale workers and terminal writes", async () => {
    const store = repository();
    const job = await store.submit(input, "alice", "recovery");
    expect(await store.pending()).toContain(job.jobId);
    await store.claim(job.jobId, "old-worker");
    await store.saveCheckpoint(job.jobId, "old-worker", "scene-1", {
      state: "submitted",
      inputHash: "hash",
      taskId: "supplier-task",
      startedAt: new Date().toISOString(),
    });
    await store.claim(job.jobId, "new-worker");
    await expect(
      store.update(job.jobId, "old-worker", {}, "late"),
    ).rejects.toThrow(/fenced/i);
    expect((await store.read(job.jobId))?.checkpoints["scene-1"]).toMatchObject(
      { taskId: "supplier-task" },
    );
    await store.update(
      job.jobId,
      "new-worker",
      {
        status: {
          status: "succeeded",
          progress: 100,
          updatedAt: new Date().toISOString(),
        },
      },
      "finished",
    );
    await expect(
      store.update(job.jobId, "new-worker", {}, "late"),
    ).rejects.toThrow(/terminal/i);
    expect(await store.outstanding()).toBe(0);
    const events = await store.events(job.jobId, "alice", 0);
    expect(events.at(-1)?.status).toBe("succeeded");
    expect(await store.events(job.jobId, "bob", 0)).toEqual([]);
  });
});
