import { afterEach, describe, expect, it } from "vitest";
import {
  createVideoJob,
  getVideoJob,
  resetVideoJobStore,
  syncSeedanceStatus,
  updateVideoJob,
} from "../src/services/videoJobStore";
import { createApp } from "../src/app";

afterEach(resetVideoJobStore);

describe("autonomous job lifecycle", () => {
  it("preserves terminal status against queued and conflicting final responses", () => {
    const job = createVideoJob({
      sceneId: "scene",
      prompt: "prompt",
      durationSeconds: 5,
      ratio: "16:9",
    });
    updateVideoJob(job.jobId, {
      status: "succeeded",
      resultUrl: "https://example.com/result.mp4",
    });
    for (const status of ["queued", "failed"] as const) {
      const result = syncSeedanceStatus(job, {
        taskId: "task",
        status,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        error: status === "failed" ? "late failure" : undefined,
      });
      expect(result.status).toBe("succeeded");
    }
  });
  it("advances legacy tasks without client GET polling", async () => {
    const app = createApp({
      seedanceProvider: {
        name: "autonomous",
        async createTask() {
          const now = new Date().toISOString();
          return {
            taskId: "task",
            status: "queued",
            createdAt: now,
            updatedAt: now,
          };
        },
        async pollTask() {
          const now = new Date().toISOString();
          return {
            taskId: "task",
            status: "succeeded",
            resultUrl: "https://example.com/video.mp4",
            createdAt: now,
            updatedAt: now,
          };
        },
      },
    });
    try {
      const result = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: { sceneId: "scene", prompt: "prompt", durationSeconds: 5 },
      });
      const id = result.json().jobId;
      for (
        let attempt = 0;
        attempt < 30 && getVideoJob(id)?.status !== "succeeded";
        attempt += 1
      )
        await new Promise((resolve) => setTimeout(resolve, 10));
      expect(getVideoJob(id)?.status).toBe("succeeded");
    } finally {
      await app.close();
    }
  });
});
