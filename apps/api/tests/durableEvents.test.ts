import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { serveDurableEvents } from "../src/workflows/events";
import type { RedisWorkflowRepository } from "../src/workflows/redisRepository";

describe("durable event completion", () => {
  it("emits the terminal event from the same snapshot that closes the stream", async () => {
    const createdAt = new Date().toISOString();
    const queued = {
      id: 1,
      jobId: "job",
      status: "queued",
      progress: 0,
      message: "queued",
      createdAt,
    };
    const succeeded = {
      ...queued,
      id: 2,
      status: "succeeded",
      progress: 100,
      message: "completed",
    };
    const repository = {
      get: vi
        .fn()
        .mockResolvedValueOnce({ status: { status: "queued" } })
        .mockResolvedValue({ status: { status: "succeeded" } }),
      events: vi
        .fn()
        .mockResolvedValueOnce([queued])
        .mockResolvedValue([succeeded]),
      read: vi
        .fn()
        .mockResolvedValueOnce({
          job: { ownerId: "alice", status: { status: "queued" } },
          events: [queued],
        })
        .mockResolvedValue({
          job: { ownerId: "alice", status: { status: "succeeded" } },
          events: [queued, succeeded],
        }),
    };
    const app = Fastify();
    app.get("/events", (request, reply) =>
      serveDurableEvents(
        repository as unknown as RedisWorkflowRepository,
        "job",
        "alice",
        request,
        reply,
        new Set(),
      ),
    );
    try {
      const response = await app.inject("/events");
      expect(response.body).toContain("id: 2\n");
      expect(response.body).toContain('"status":"succeeded"');
    } finally {
      await app.close();
    }
  });
});
