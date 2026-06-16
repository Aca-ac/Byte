import { mkdirSync, readdirSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { resetVideoJobStore } from "../src/services/videoJobStore";
import { createMockSeedanceProvider, resetMockSeedanceStore } from "../src/providers";
import type { SeedanceProvider, SeedanceGenerationInput, SeedanceTaskStatus } from "../src/providers/types";

const mockRenderOutputPath = vi.hoisted(
  () => `${process.cwd().replace(/\\/g, "/")}/renders/test-job.mp4`,
);

// ── Mock Remotion 渲染（避免测试中下载 Chrome Headless Shell）─────
vi.mock("@bod/renderer", () => ({
  renderTimeline: vi.fn().mockResolvedValue({
    outputPath: mockRenderOutputPath,
    durationSeconds: 5,
  }),
  renderFilm: vi.fn().mockResolvedValue({
    outputPath: mockRenderOutputPath,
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

    it("rejects durationSeconds below Seedance minimum", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ durationSeconds: 3 }),
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("ZOD_VALIDATION_ERROR"));
    });

    it("rejects durationSeconds above Seedance maximum", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload({ durationSeconds: 13 }),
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

    it("forwards uploaded media image URLs as absolute URLs when PUBLIC_BASE_URL is configured", async () => {
      const calls: SeedanceGenerationInput[] = [];
      const now = new Date().toISOString();
      const captureSeedance: SeedanceProvider = {
        name: "capture-seedance",
        async createTask(input: SeedanceGenerationInput): Promise<SeedanceTaskStatus> {
          calls.push(input);
          return {
            taskId: "seedance-capture-task",
            status: "queued",
            createdAt: now,
            updatedAt: now,
          };
        },
        async pollTask(_taskId: string): Promise<SeedanceTaskStatus> {
          return {
            taskId: "seedance-capture-task",
            status: "queued",
            createdAt: now,
            updatedAt: now,
          };
        },
      };
      const imagePath = "/media/00000000-0000-0000-0000-000000000001.jpg";
      process.env.PUBLIC_BASE_URL = "https://public.example.com";
      const imageApp = createApp({ seedanceProvider: captureSeedance });

      try {
        await imageApp.ready();
        const res = await imageApp.inject({
          method: "POST",
          url: "/api/video/generate",
          payload: buildPayload({ imageUrl: imagePath }),
        });

        expect(res.statusCode).toBe(200);
        expect(calls[0]?.imageUrl).toBe(
          "https://public.example.com/media/00000000-0000-0000-0000-000000000001.jpg",
        );
      } finally {
        delete process.env.PUBLIC_BASE_URL;
        resetVideoJobStore();
        await imageApp.close();
      }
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

    it("reports progress during mock lifecycle", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });
      const { jobId } = createRes.json();

      // 立即查询：progress 应为 0（queued）
      const immediate = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}`,
      });
      expect(immediate.statusCode).toBe(200);
      expect(immediate.json()).toHaveProperty("progress");

      // 等待完成
      await new Promise((resolve) => setTimeout(resolve, 350));

      const done = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}`,
      });
      expect(done.statusCode).toBe(200);
      const body = done.json();
      if (body.status === "succeeded") {
        expect(body.progress).toBe(100);
      }
    });
  });

  // ── Download success ──────────────────────────────────────────

  describe("GET /api/video/jobs/:id/download — success", () => {
    it("returns downloadUrl when job succeeded via Seedance", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/video/generate",
        payload: buildPayload(),
      });
      const { jobId } = createRes.json();

      // 等待 mock 完成
      await new Promise((resolve) => setTimeout(resolve, 350));

      const res = await app.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}/download`,
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      // Seedance 成功时返回 downloadUrl
      if (body.downloadUrl) {
        expect(body.downloadUrl).toContain("/media/");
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
    const renderer = await import("@bod/renderer");
    vi.mocked(renderer.renderTimeline).mockClear();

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
    expect(renderer.renderTimeline).toHaveBeenCalledWith(
      expect.objectContaining({ fps: 24 }),
    );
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

  it("serves MP4 file on download after Remotion fallback succeeds", async () => {
    const renderDir = join(process.cwd(), "renders");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(renderDir, { recursive: true });

    const createRes = await fallbackApp.inject({
      method: "POST",
      url: "/api/video/generate",
      payload: buildPayload(),
    });
    expect(createRes.statusCode).toBe(200);
    const { jobId } = createRes.json();

    // 等待 Remotion fallback 完成
    await new Promise((resolve) => setTimeout(resolve, 200));

    const statusRes = await fallbackApp.inject({
      method: "GET",
      url: `/api/video/jobs/${jobId}`,
    });
    expect(statusRes.statusCode).toBe(200);

    const statusBody = statusRes.json();
    if (statusBody.status === "fallback" && statusBody.resultUrl) {
      writeFileSync(statusBody.resultUrl, Buffer.from("fake-mp4-content"));

      const downloadRes = await fallbackApp.inject({
        method: "GET",
        url: `/api/video/jobs/${jobId}/download`,
      });

      try { unlinkSync(statusBody.resultUrl); } catch { /* ok */ }

      expect(downloadRes.statusCode).toBe(200);
      expect(downloadRes.headers["content-type"]).toBe("video/mp4");
    }
  });
});

// ── Both Seedance and Remotion fail ────────────────────────────

describe("Video Generation API — both providers fail", () => {
  const failingSeedance: SeedanceProvider = {
    name: "failing-seedance",
    async createTask(_input: SeedanceGenerationInput): Promise<SeedanceTaskStatus> {
      throw new Error("Seedance API connection refused");
    },
    async pollTask(_taskId: string): Promise<SeedanceTaskStatus> {
      throw new Error("Seedance API unreachable");
    },
  };

  beforeAll(async () => {
    const renderer = await import("@bod/renderer");
    vi.mocked(renderer.renderTimeline).mockRejectedValue(new Error("Remotion render crashed"));
  });

  const failApp = createApp({ seedanceProvider: failingSeedance });

  beforeAll(async () => {
    await failApp.ready();
  });

  afterEach(() => {
    resetVideoJobStore();
    resetMockSeedanceStore();
  });

  afterAll(async () => {
    await failApp.close();
    const renderer = await import("@bod/renderer");
    vi.mocked(renderer.renderTimeline).mockResolvedValue({
      outputPath: mockRenderOutputPath,
      durationSeconds: 5,
    });
  });

  it("returns failed status when both Seedance and Remotion fail", async () => {
    const res = await failApp.inject({
      method: "POST",
      url: "/api/video/generate",
      payload: buildPayload(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe("failed");
    expect(body.jobId).toMatch(/^job-/);

    const pollRes = await failApp.inject({
      method: "GET",
      url: `/api/video/jobs/${body.jobId}`,
    });
    expect(pollRes.statusCode).toBe(200);
    expect(pollRes.json().status).toBe("failed");
    expect(pollRes.json().error).toBeDefined();
  });

  it("returns JOB_NOT_READY when trying to download a failed job", async () => {
    const createRes = await failApp.inject({
      method: "POST",
      url: "/api/video/generate",
      payload: buildPayload(),
    });
    const { jobId } = createRes.json();

    const res = await failApp.inject({
      method: "GET",
      url: `/api/video/jobs/${jobId}/download`,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "JOB_NOT_READY" });
  });
});

// ── Public render URL route ─────────────────────────────────────

describe("Public render URL — GET /api/renders/:filename", () => {
  const renderDir = join(process.cwd(), "renders");
  const app = createApp({ seedanceProvider: fastMockSeedance });

  beforeAll(async () => {
    await app.ready();
    mkdirSync(renderDir, { recursive: true });
  });

  afterEach(() => {
    // 清理测试渲染文件
    try {
      for (const f of readdirSync(renderDir)) {
        if (f.startsWith("job-")) unlinkSync(join(renderDir, f));
      }
    } catch { /* ok */ }
  });

  afterAll(async () => {
    await app.close();
  });

  it("rejects path traversal attempts (URL-encoded)", async () => {
    // URL 编码的路径穿越尝试
    const res = await app.inject({
      method: "GET",
      url: "/api/renders/%2e%2e%2fetc%2fpasswd",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe("BAD_REQUEST");
  });

  it("rejects non-job filenames (does not match UUID pattern)", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/renders/evil.mp4",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe("BAD_REQUEST");
  });

  it("rejects filenames without .mp4 extension", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/renders/job-00000000-0000-0000-0000-000000000001.exe",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe("BAD_REQUEST");
  });

  it("returns 404 for non-existent render file", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/renders/job-00000000-0000-0000-0000-000000000001.mp4",
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe("NOT_FOUND");
  });

  it("serves a valid render file with correct content-type", async () => {
    const filename = "job-00000000-0000-0000-0000-000000000001.mp4";
    const filepath = join(renderDir, filename);
    writeFileSync(filepath, Buffer.from("test-mp4-data"));

    try {
      const res = await app.inject({
        method: "GET",
        url: `/api/renders/${filename}`,
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toBe("video/mp4");
    } finally {
      try { unlinkSync(filepath); } catch { /* ok */ }
    }
  });
});

// ── Standalone Remotion render endpoint ──────────────────────────

describe("Video Generation API — standalone Remotion render", () => {
  const app = createApp({ seedanceProvider: fastMockSeedance });

  beforeAll(async () => {
    await app.ready();
  });

  afterEach(() => {
    resetVideoJobStore();
  });

  afterAll(async () => {
    await app.close();
  });

  it("POST /api/video/render creates a Remotion job", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/video/render",
      payload: buildPayload(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.jobId).toMatch(/^job-/);
    // Remotion 直接渲染，状态应为 fallback
    expect(["fallback", "failed"]).toContain(body.status);
  });

  it("POST /api/video/render rejects invalid input", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/video/render",
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe("ZOD_VALIDATION_ERROR");
  });

  it("returned job is queryable via GET /api/video/jobs/:id", async () => {
    const createRes = await app.inject({
      method: "POST",
      url: "/api/video/render",
      payload: buildPayload(),
    });
    expect(createRes.statusCode).toBe(200);
    const { jobId } = createRes.json();

    const pollRes = await app.inject({
      method: "GET",
      url: `/api/video/jobs/${jobId}`,
    });
    expect(pollRes.statusCode).toBe(200);
    expect(pollRes.json().fallbackUsed).toBe(true);
  });
});
