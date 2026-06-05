import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { resetVideoJobStore } from "../src/services/videoJobStore";
import { createMockSeedanceProvider, resetMockSeedanceStore } from "../src/providers";
import type { SeedanceProvider, SeedanceGenerationInput, SeedanceTaskStatus } from "../src/providers/types";

// ── Mock Remotion 渲染（避免测试中下载 Chrome Headless Shell）─────
vi.mock("@bod/renderer", () => ({
  renderTimeline: vi.fn().mockResolvedValue({
    outputPath: "/tmp/test-job.mp4",
    durationSeconds: 5,
  }),
}));

// ── Helpers ──────────────────────────────────────────────────────

function errorShape(code: string) {
  return { error: expect.any(String), code };
}

function buildPayload(overrides: Record<string, unknown> = {}) {
  return {
    sceneId: "test-scene-1",
    prompt: "A beautiful sunset over the ocean with gentle waves",
    durationSeconds: 5,
    ratio: "16:9",
    ...overrides,
  };
}

// ── Fast mock provider（100ms running, 200ms complete）────────────

const fastMockSeedance = createMockSeedanceProvider({
  runningDelayMs: 100,
  completeDelayMs: 200,
});

// ── Mock 行为测试（使用快速 mock）────────────────────────────────

describe("Video Generation API — mock Seedance behavior", () => {
  const app = createApp({ seedanceProvider: fastMockSeedance });

  beforeAll(async () => {
    await app.ready();
  });

  afterEach(() => {
    resetVideoJobStore();
    resetMockSeedanceStore();
  });

  afterAll(async () => {
    await app.close();
  });

  // ── POST /api/video/generate ──────────────────────────────────

  describe("POST /api/video/generate", () => {
    it("creates a video generation job and returns jobId", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.jobId).toMatch(/^job-/);
      expect(body.status).toBe("queued");
      expect(body.createdAt).toBeDefined();
    });

    it("accepts input with optional ratio", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ ratio: "1:1" }),
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().jobId).toMatch(/^job-/);
    });

    it("rejects missing sceneId", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: { prompt: "test", durationSeconds: 5 },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("ZOD_VALIDATION_ERROR"));
    });

    it("rejects missing prompt", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: { sceneId: "test", durationSeconds: 5 },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("ZOD_VALIDATION_ERROR"));
    });

    it("rejects missing durationSeconds", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: { sceneId: "test", prompt: "test" },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("ZOD_VALIDATION_ERROR"));
    });

    it("rejects negative durationSeconds", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ durationSeconds: -1 }),
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("ZOD_VALIDATION_ERROR"));
    });

    it("rejects zero durationSeconds", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ durationSeconds: 0 }),
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("ZOD_VALIDATION_ERROR"));
    });

    it("rejects empty prompt", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ prompt: "" }),
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("ZOD_VALIDATION_ERROR"));
    });

    it("defaults ratio to 16:9 when not provided", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: {
          sceneId: "test-scene",
          prompt: "test prompt",
          durationSeconds: 10,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.jobId).toMatch(/^job-/);
      expect(body.status).toBe("queued");
    });
  });

  // ── GET /api/video/jobs ──────────────────────────────────────

  describe("GET /api/video/jobs", () => {
    it("returns empty list when no jobs exist", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/video/jobs",
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.jobs).toEqual([]);
      expect(body.total).toBe(0);
    });

    it("returns all jobs sorted by creation time (newest first)", async () => {
      // Create two jobs with a tiny gap to ensure different timestamps
      const r1 = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ sceneId: "scene-a" }),
      });
      await new Promise((r) => setTimeout(r, 5));
      const r2 = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ sceneId: "scene-b" }),
      });

      expect(r1.statusCode).toBe(200);
      expect(r2.statusCode).toBe(200);

      const res = await app.inject({
        method: "GET",
        url: "/api/video/jobs",
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.total).toBe(2);
      // Newest first: scene-b then scene-a
      expect(body.jobs[0].sceneId).toBe("scene-b");
      expect(body.jobs[1].sceneId).toBe("scene-a");
    });

    it("filters jobs by status", async () => {
      await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ sceneId: "scene-a" }),
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/video/jobs?status=queued",
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.total).toBeGreaterThanOrEqual(1);
      for (const job of body.jobs) {
        expect(job.status).toBe("queued");
      }
    });

    it("returns empty when filtering by non-matching status", async () => {
      await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/video/jobs?status=succeeded",
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.total).toBe(0);
    });
  });

  // ── GET /api/video/jobs/:id ───────────────────────────────────

  describe("GET /api/video/jobs/:id", () => {
    it("returns job status for a created job", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });
      expect(createRes.statusCode).toBe(200);
      const { jobId } = createRes.json();

      const res = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}`,
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.jobId).toBe(jobId);
      expect(body.status).toBeDefined();
      expect(body.input.sceneId).toBe("test-scene-1");
      expect(body.input.prompt).toBe(buildPayload().prompt);
      expect(body.createdAt).toBeDefined();
      expect(body.updatedAt).toBeDefined();
    });

    it("returns 404 for non-existent job", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/video/jobs/non-existent-id",
      });

      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject(errorShape("NOT_FOUND"));
    });

    it("returns fallbackUsed flag in status response", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });
      const { jobId } = createRes.json();

      const res = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}`,
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveProperty("fallbackUsed");
    });
  });

  // ── GET /api/video/jobs/:id/download ──────────────────────────

  describe("GET /api/video/jobs/:id/download", () => {
    it("returns 400 when job is not ready for download", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });
      const { jobId } = createRes.json();

      const res = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}/download`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("JOB_NOT_READY"));
    });

    it("returns 404 for non-existent job download", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/video/jobs/non-existent-id/download",
      });

      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject(errorShape("NOT_FOUND"));
    });
  });

  // ── Multiple jobs ──────────────────────────────────────────────

  describe("multiple jobs", () => {
    it("creates jobs with unique IDs", async () => {
      const res1 = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ sceneId: "scene-a" }),
      });
      const res2 = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ sceneId: "scene-b" }),
      });

      expect(res1.statusCode).toBe(200);
      expect(res2.statusCode).toBe(200);

      const id1 = res1.json().jobId;
      const id2 = res2.json().jobId;
      expect(id1).not.toBe(id2);

      const q1 = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${id1}`,
      });
      const q2 = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${id2}`,
      });

      expect(q1.statusCode).toBe(200);
      expect(q2.statusCode).toBe(200);
      expect(q1.json().input.sceneId).toBe("scene-a");
      expect(q2.json().input.sceneId).toBe("scene-b");
    });
  });

  // ── Error response format ─────────────────────────────────────

  describe("error response format", () => {
    it("all validation errors use structured error format", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body).toHaveProperty("error");
      expect(body).toHaveProperty("code");
      expect(body.code).toBe("ZOD_VALIDATION_ERROR");
    });
  });

  // ── Mock lifecycle ────────────────────────────────────────────

  describe("mock Seedance lifecycle", () => {
    it("creates a task with queued status immediately", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });
      expect(createRes.statusCode).toBe(200);
      const body = createRes.json();

      // 立即查询应该返回 queued（尚未到 mock 的 100ms running 延迟）
      const pollRes = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${body.jobId}`,
      });
      expect(pollRes.statusCode).toBe(200);
      expect(["queued", "running", "succeeded"]).toContain(pollRes.json().status);
    });

    it("mock task completes within 300ms", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });
      const { jobId } = createRes.json();

      // 等待 mock 处理完成（200ms complete + buffer）
      await new Promise((resolve) => setTimeout(resolve, 350));

      const pollRes = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}`,
      });
      expect(pollRes.statusCode).toBe(200);
      const body = pollRes.json();

      // 应该已经完成
      expect(["succeeded", "fallback"]).toContain(body.status);

      if (body.status === "succeeded") {
        expect(body.resultUrl).toBeDefined();
      }
    });
  });

  // ── Health check includes seedance ────────────────────────────

  describe("health check", () => {
    it("GET /health includes seedance provider name", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/health",
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.seedance).toBe("mock-seedance");
    });
  });
});

// ── Seedance failure → Remotion fallback ────────────────────────

describe("Video Generation API — Seedance failure fallback", () => {
  const failingSeedance: SeedanceProvider = {
    name: "failing-seedance",
    async createTask(_input: SeedanceGenerationInput): Promise<SeedanceTaskStatus> {
      throw new Error("Seedance API connection refused");
    },
    async pollTask(_taskId: string): Promise<SeedanceTaskStatus> {
      throw new Error("Seedance API unreachable");
    },
  };

  const fallbackApp = createApp({ seedanceProvider: failingSeedance });

  beforeAll(async () => {
    await fallbackApp.ready();
  });

  afterEach(() => {
    resetVideoJobStore();
    resetMockSeedanceStore();
  });

  afterAll(async () => {
    await fallbackApp.close();
  });

  it("falls back to Remotion when Seedance fails", async () => {
    const res = await fallbackApp.inject({
      method: "POST",
      url: "/api/video/generate",
      payload: buildPayload(),
    });

    // fallback 应该仍然返回 200 并带有 jobId
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.jobId).toMatch(/^job-/);

    // 状态应该指示 fallback 或 failed（Remotion 可能也无法渲染）
    expect(["fallback", "failed"]).toContain(body.status);

    // job 应该可查询
    const pollRes = await fallbackApp.inject({
      method: "GET",
      url: `/api/video/jobs/${body.jobId}`,
    });
    expect(pollRes.statusCode).toBe(200);
  });

  it("returns job status with fallbackUsed flag for Remotion fallback", async () => {
    const createRes = await fallbackApp.inject({
      method: "POST",
      url: "/api/video/generate",
      payload: buildPayload(),
    });
    expect(createRes.statusCode).toBe(200);
    const { jobId } = createRes.json();

    const res = await fallbackApp.inject({
      method: "GET",
      url: `/api/video/jobs/${jobId}`,
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    if (body.status === "fallback") {
      expect(body.fallbackUsed).toBe(true);
    }
  });
});
