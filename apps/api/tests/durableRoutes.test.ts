import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { Redis } from "ioredis";
import { SceneGenerationPlanSchema } from "@bod/shared";
import { createApp } from "../src/app";
import { RedisWorkflowRepository } from "../src/workflows/redisRepository";
import { workflowConfig } from "../src/workflows/config";

describe.skipIf(!process.env.TEST_REDIS_URL)("durable workflow API", () => {
  it("accepts 202, persists across API restart and preserves idempotency and ownership", async () => {
    const prefix = `bod:{route-${randomUUID()}}`;
    vi.stubEnv("WORKFLOW_BACKEND", "redis");
    vi.stubEnv("REDIS_URL", process.env.TEST_REDIS_URL!);
    vi.stubEnv("WORKFLOW_REDIS_PREFIX", prefix);
    const input = {
      planId: "durable",
      mode: "full-video",
      scenePlans: [
        SceneGenerationPlanSchema.parse({
          sceneId: "scene",
          route: "dynamic-card",
          reason: "test scene",
          params: {},
          inputAssets: [],
          expectedOutput: "motion-card",
          fallbackRoute: "subtitle-packaging",
          displayLabel: "卡片",
        }),
      ],
    };
    let app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    const redis = new Redis(process.env.TEST_REDIS_URL!);
    try {
      const request = {
        method: "POST" as const,
        url: "/api/video/workflows",
        headers: { "x-user-id": "alice", "idempotency-key": "persist" },
        payload: input,
      };
      const first = await app.inject(request);
      expect(first.statusCode).toBe(202);
      const jobId = first.json().jobId;
      await app.close();
      app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
      expect((await app.inject(request)).json().jobId).toBe(jobId);
      expect(
        (
          await app.inject({
            url: `/api/video/workflows/${jobId}`,
            headers: { "x-user-id": "alice" },
          })
        ).json().status.status,
      ).toBe("queued");
      expect(
        (
          await app.inject({
            url: `/api/video/workflows/${jobId}`,
            headers: { "x-user-id": "bob" },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            ...request,
            payload: { ...input, planId: "changed" },
          })
        ).statusCode,
      ).toBe(409);
      const repository = new RedisWorkflowRepository(redis, workflowConfig());
      await repository.claim(jobId, "fixture");
      await repository.update(
        jobId,
        "fixture",
        {
          status: {
            status: "succeeded",
            progress: 100,
            updatedAt: new Date().toISOString(),
          },
        },
        "fixture done",
      );
      const events = await app.inject({
        url: `/api/video/workflows/${jobId}/events`,
        headers: { "x-user-id": "alice", "last-event-id": "2" },
      });
      expect(events.headers["content-type"]).toBe("text/event-stream");
      expect(events.body).toContain("id: 3\n");
      expect(events.body).not.toContain("id: 1\n");
      expect(events.body).toContain("fixture done");
      expect(
        (
          await app.inject({
            url: `/api/video/workflows/${jobId}/events`,
            headers: { "x-user-id": "bob" },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            url: `/api/video/workflows/${jobId}/events`,
            headers: { "x-user-id": "alice", "last-event-id": "bad" },
          })
        ).statusCode,
      ).toBe(400);
    } finally {
      await app.close();
      const keys = await redis.keys(`${prefix}:*`);
      if (keys.length) await redis.del(...keys);
      await redis.quit();
      vi.unstubAllEnvs();
    }
  });
});
