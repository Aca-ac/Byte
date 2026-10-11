import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerIdempotency } from "../src/services/idempotency";

describe("request idempotency", () => {
  it("joins concurrent retries and rejects a changed payload", async () => {
    const app = Fastify();
    registerIdempotency(app);
    let executions = 0;
    app.post("/api/video/workflows", async () => {
      executions += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { jobId: "one-job" };
    });
    try {
      const input = {
        method: "POST" as const,
        url: "/api/video/workflows",
        headers: { "idempotency-key": "retry-1" },
        payload: { planId: "plan" },
      };
      const responses = await Promise.all([
        app.inject(input),
        app.inject(input),
      ]);
      expect(responses.map((response) => response.json())).toEqual([
        { jobId: "one-job" },
        { jobId: "one-job" },
      ]);
      expect(executions).toBe(1);
      const conflict = await app.inject({
        ...input,
        payload: { planId: "different" },
      });
      expect(conflict.statusCode).toBe(409);
    } finally {
      await app.close();
    }
  });
});
