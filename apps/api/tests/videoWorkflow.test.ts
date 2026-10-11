import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  SceneGenerationPlanSchema,
  WorkflowJobSchema,
  type GenerationRoute,
  type SceneGenerationPlan,
} from "@bod/shared";
import { renderFilm } from "@bod/renderer";
import { videoRoutes, resetSeedanceClipCache } from "../src/routes/video";
import { resetVideoJobStore } from "../src/services/videoJobStore";
import {
  createMockSeedanceProvider,
  resetMockSeedanceStore,
} from "../src/providers";
import type {
  SeedanceGenerationInput,
  SeedanceProvider,
  SeedanceTaskStatus,
} from "../src/providers/types";

// The multi-engine workflow stitches everything with renderFilm. We mock it to
// write a real MP4 so the *real* persistGeneratedVideo can copy + serve it.
vi.mock("@bod/renderer", () => ({
  renderTimeline: vi.fn(),
  renderFilm: vi.fn(
    async (input: {
      outputPath: string;
      onProgress?: (percent: number) => void;
    }) => {
      const { mkdir, writeFile } = await import("node:fs/promises");
      const { dirname } = await import("node:path");
      input.onProgress?.(25);
      input.onProgress?.(100);
      await mkdir(dirname(input.outputPath), { recursive: true });
      await writeFile(input.outputPath, "mock mp4");
      return { outputPath: input.outputPath, durationSeconds: 12 };
    },
  ),
}));

const NOW = new Date().toISOString();

function seedanceSuccess(taskId: string): SeedanceTaskStatus {
  return {
    taskId,
    status: "succeeded",
    resultUrl: "https://cdn.example.com/seedance-clip.mp4",
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function scenePlan(
  route: GenerationRoute,
  overrides: Partial<SceneGenerationPlan> = {},
): SceneGenerationPlan {
  const sceneId = overrides.sceneId ?? `scene-${route}`;
  return SceneGenerationPlanSchema.parse({
    sceneId,
    route,
    reason: `Use ${route} for this scene.`,
    inputAssets:
      route === "material-reuse" || route === "crop-zoom" ? ["asset-1"] : [],
    params:
      route === "hybrid"
        ? {
            subRoutes: [
              { route: "remotion-composite", reason: "base render" },
              { route: "subtitle-packaging", reason: "caption layer" },
            ],
          }
        : route === "hyperframes-html"
          ? { htmlTemplate: "text-card", copy: "HyperFrames copy" }
          : route === "seedance-video"
            ? {
                prompt: "Generate a cinematic coffee cart shot",
                visualDirection: "Cinematic coffee cart at dawn",
                durationSeconds: 5,
              }
            : { prompt: "Render the scene" },
    expectedOutput:
      route === "seedance-video"
        ? "generated-video"
        : route === "hyperframes-html"
          ? "html-render"
          : route === "material-reuse"
            ? "reused-asset"
            : route === "crop-zoom"
              ? "edited-clip"
              : route === "subtitle-packaging"
                ? "subtitle-track"
                : route === "dynamic-card"
                  ? "motion-card"
                  : route === "hybrid"
                    ? "hybrid-artifact"
                    : "rendered-composite",
    fallbackRoute: "remotion-composite",
    displayLabel: route,
    packagingAtoms: [],
    knowledgeCaseIds: [],
    ...overrides,
  });
}

function workflowPayload(overrides: Record<string, unknown> = {}) {
  return {
    planId: "plan-pro-03",
    mode: "full-video",
    scenePlans: [
      scenePlan("remotion-composite", { sceneId: "scene-1" }),
      scenePlan("hyperframes-html", { sceneId: "scene-2" }),
    ],
    versionVariant: "balanced",
    ...overrides,
  };
}

async function buildApp(opts: {
  seedance: SeedanceProvider;
  downloadClip?: (url: string, filepath: string) => Promise<void>;
}): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(videoRoutes, {
    seedance: opts.seedance,
    downloadClip: opts.downloadClip ?? (async () => {}),
    seedancePollIntervalMs: 5,
    seedancePollTimeoutMs: 500,
  });
  await app.ready();
  return app;
}

async function startWorkflow(
  app: FastifyInstance,
  payload: Record<string, unknown>,
) {
  return app.inject({ method: "POST", url: "/api/video/workflows", payload });
}

async function waitForTerminal(app: FastifyInstance, jobId: string) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const res = await app.inject({
      method: "GET",
      url: `/api/video/workflows/${jobId}`,
    });
    const job = WorkflowJobSchema.parse(res.json());
    if (["succeeded", "fallback", "failed"].includes(job.status.status))
      return job;
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
  throw new Error("workflow did not reach a terminal state");
}

const renderFilmMock = vi.mocked(renderFilm);

function renderFilmScenes() {
  const call = renderFilmMock.mock.calls.at(-1)?.[0] as
    | { scenes: Array<{ id: string; kind: string; mediaUrl?: string }> }
    | undefined;
  return call?.scenes ?? [];
}

function cleanupGeneratedFiles() {
  for (const dir of [
    join(process.cwd(), "renders"),
    join(process.cwd(), "data", "generated-videos"),
  ]) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (/^(job|clip)-/.test(file)) {
        try {
          rmSync(join(dir, file));
        } catch {
          /* ok */
        }
      }
    }
  }
}

describe("Video workflow jobs (async multi-engine)", () => {
  it("joins identical Seedance clips across concurrent workflows", async () => {
    let creations = 0;
    const seedance: SeedanceProvider = {
      name: "concurrent-seedance",
      async createTask() {
        creations += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return seedanceSuccess("one-task");
      },
      async pollTask() {
        return seedanceSuccess("one-task");
      },
    };
    const app = await buildApp({ seedance });
    try {
      const payload = workflowPayload({
        scenePlans: [scenePlan("seedance-video")],
      });
      const responses = await Promise.all([
        startWorkflow(app, payload),
        startWorkflow(app, payload),
      ]);
      const jobs = await Promise.all(
        responses.map((response) =>
          waitForTerminal(app, response.json().jobId),
        ),
      );
      expect(jobs.every((job) => job.status.status === "succeeded")).toBe(true);
      expect(creations).toBe(1);
    } finally {
      await app.close();
    }
  });

  afterEach(() => {
    resetVideoJobStore();
    resetMockSeedanceStore();
    resetSeedanceClipCache();
    renderFilmMock.mockClear();
  });

  afterAll(() => {
    cleanupGeneratedFiles();
  });

  it("returns immediately as queued, then completes with preview + download artifacts", async () => {
    const app = await buildApp({ seedance: createMockSeedanceProvider() });
    try {
      const res = await startWorkflow(app, workflowPayload());
      expect(res.statusCode).toBe(200);
      const created = WorkflowJobSchema.parse(res.json());
      expect(created.mode).toBe("full-video");
      // The background worker runs after the response — the front end polls.
      expect(created.status.status).toBe("queued");

      const job = await waitForTerminal(app, created.jobId);
      expect(job.status.status).toBe("succeeded");
      expect(job.status.progress).toBe(100);
      expect(job.artifacts.map((artifact) => artifact.type)).toEqual(
        expect.arrayContaining(["preview", "download"]),
      );

      const sceneIds = renderFilmScenes().map((scene) => scene.id);
      expect(sceneIds).toEqual(expect.arrayContaining(["scene-1", "scene-2"]));
    } finally {
      await app.close();
    }
  });

  it("regenerates only the requested scene", async () => {
    const app = await buildApp({ seedance: createMockSeedanceProvider() });
    try {
      const res = await startWorkflow(
        app,
        workflowPayload({
          mode: "scene-regeneration",
          targetSceneId: "scene-2",
        }),
      );
      expect(res.statusCode).toBe(200);
      const created = WorkflowJobSchema.parse(res.json());
      expect(created.mode).toBe("scene-regeneration");
      expect(created.targetSceneId).toBe("scene-2");
      expect(created.scenePlans.map((plan) => plan.sceneId)).toEqual([
        "scene-2",
      ]);

      await waitForTerminal(app, created.jobId);
      expect(renderFilmScenes().map((scene) => scene.id)).toEqual(["scene-2"]);
    } finally {
      await app.close();
    }
  });

  it("rejects scene regeneration when targetSceneId is unknown", async () => {
    const app = await buildApp({ seedance: createMockSeedanceProvider() });
    try {
      const res = await startWorkflow(
        app,
        workflowPayload({
          mode: "scene-regeneration",
          targetSceneId: "missing-scene",
        }),
      );
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: "ZOD_VALIDATION_ERROR" });
    } finally {
      await app.close();
    }
  });

  it("generates a real Seedance clip and stitches it as a video scene", async () => {
    const downloadClip = vi.fn(async () => {});
    const seedance: SeedanceProvider = {
      name: "succeeding-seedance",
      async createTask() {
        return seedanceSuccess("seedance-real-task");
      },
      async pollTask() {
        return seedanceSuccess("seedance-real-task");
      },
    };
    const app = await buildApp({ seedance, downloadClip });
    try {
      const res = await startWorkflow(app, {
        ...workflowPayload(),
        scenePlans: [scenePlan("seedance-video", { sceneId: "scene-ai" })],
      });
      const job = await waitForTerminal(
        app,
        WorkflowJobSchema.parse(res.json()).jobId,
      );

      expect(job.status.status).toBe("succeeded");
      expect(downloadClip).toHaveBeenCalledTimes(1);

      const aiScene = renderFilmScenes().find(
        (scene) => scene.id === "scene-ai",
      );
      expect(aiScene?.kind).toBe("clip");
      expect(aiScene?.mediaUrl).toContain("/api/renders/clip-");

      // Provenance: a metadata artifact records the real Seedance task.
      expect(
        job.artifacts.some(
          (artifact) =>
            artifact.type === "metadata" &&
            artifact.label.includes("Seedance task"),
        ),
      ).toBe(true);
    } finally {
      await app.close();
    }
  });

  it("does not regenerate identical Seedance segments (dedupe)", async () => {
    let createCount = 0;
    const downloadClip = vi.fn(async () => {});
    const seedance: SeedanceProvider = {
      name: "counting-seedance",
      async createTask() {
        createCount += 1;
        return seedanceSuccess(`seedance-task-${createCount}`);
      },
      async pollTask() {
        return seedanceSuccess("seedance-task");
      },
    };
    const app = await buildApp({ seedance, downloadClip });
    try {
      const res = await startWorkflow(app, {
        ...workflowPayload(),
        scenePlans: [
          scenePlan("seedance-video", {
            sceneId: "scene-ai-1",
            params: { seedancePrompt: "城市夜景 霓虹流光", durationSeconds: 5 },
          }),
          scenePlan("seedance-video", {
            sceneId: "scene-ai-2",
            params: { seedancePrompt: "城市夜景 霓虹流光", durationSeconds: 5 },
          }),
        ],
      });
      const job = await waitForTerminal(
        app,
        WorkflowJobSchema.parse(res.json()).jobId,
      );

      expect(job.status.status).toBe("succeeded");
      // Identical prompt/duration → generated once, reused for the duplicate.
      expect(createCount).toBe(1);
      expect(downloadClip).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it("sends a concise visual-only prompt to Seedance", async () => {
    const calls: SeedanceGenerationInput[] = [];
    const seedance: SeedanceProvider = {
      name: "capturing-seedance",
      async createTask(input) {
        calls.push(input);
        return seedanceSuccess("seedance-task");
      },
      async pollTask() {
        return seedanceSuccess("seedance-task");
      },
    };
    const app = await buildApp({
      seedance,
      downloadClip: vi.fn(async () => {}),
    });
    try {
      const res = await startWorkflow(app, {
        ...workflowPayload(),
        scenePlans: [
          scenePlan("seedance-video", {
            sceneId: "scene-ai",
            params: {
              visualDirection: "城市清晨的街道，行人匆匆，暖色阳光洒落",
              script: "字幕：欢迎收看本期内容，记得点赞关注",
              durationSeconds: 5,
            },
          }),
        ],
      });
      await waitForTerminal(app, WorkflowJobSchema.parse(res.json()).jobId);

      expect(calls).toHaveLength(1);
      expect(calls[0].prompt).toContain("城市清晨");
      // Subtitle copy must never leak into the visual prompt.
      expect(calls[0].prompt).not.toContain("字幕");
      expect(calls[0].prompt.length).toBeLessThanOrEqual(120);
    } finally {
      await app.close();
    }
  });

  it("falls back to a subtitle card when Seedance generation fails", async () => {
    const seedance: SeedanceProvider = {
      name: "failing-seedance",
      async createTask() {
        throw new Error("Seedance unavailable");
      },
      async pollTask() {
        throw new Error("Seedance unavailable");
      },
    };
    const app = await buildApp({ seedance });
    try {
      const res = await startWorkflow(app, {
        ...workflowPayload(),
        scenePlans: [scenePlan("seedance-video", { sceneId: "scene-ai" })],
      });
      const job = await waitForTerminal(
        app,
        WorkflowJobSchema.parse(res.json()).jobId,
      );

      // The whole job still completes — it just falls back for that scene.
      expect(job.status.status).toBe("fallback");
      expect(job.status.failureReason).toContain(
        "AI video generation unavailable",
      );
      expect(job.status.fallbackLabel).toBeTruthy();
      expect(
        renderFilmScenes().find((scene) => scene.id === "scene-ai")?.kind,
      ).toBe("card");
    } finally {
      await app.close();
    }
  });

  it("labels an unconfigured Seedance key as a configuration fallback", async () => {
    const seedance: SeedanceProvider = {
      name: "unconfigured-seedance",
      async createTask() {
        throw new Error("SEEDANCE_API_KEY (ARK API Key) is required");
      },
      async pollTask() {
        throw new Error("SEEDANCE_API_KEY (ARK API Key) is required");
      },
    };
    const app = await buildApp({ seedance });
    try {
      const res = await startWorkflow(app, {
        ...workflowPayload(),
        scenePlans: [scenePlan("seedance-video", { sceneId: "scene-ai" })],
      });
      const job = await waitForTerminal(
        app,
        WorkflowJobSchema.parse(res.json()).jobId,
      );

      expect(job.status.status).toBe("fallback");
      expect(job.status.failureReason).toContain(
        "AI video generation is not configured",
      );
    } finally {
      await app.close();
    }
  });

  it("falls back to a card instead of pretending material reuse works without assets", async () => {
    const app = await buildApp({ seedance: createMockSeedanceProvider() });
    try {
      const res = await startWorkflow(app, {
        ...workflowPayload(),
        scenePlans: [
          scenePlan("material-reuse", {
            sceneId: "scene-missing-asset",
            inputAssets: [],
          }),
        ],
      });
      const job = await waitForTerminal(
        app,
        WorkflowJobSchema.parse(res.json()).jobId,
      );

      expect(job.status.status).toBe("fallback");
      expect(job.status.failureReason).toContain("缺少可用素材");
      expect(
        renderFilmScenes().find((scene) => scene.id === "scene-missing-asset")
          ?.kind,
      ).toBe("card");
    } finally {
      await app.close();
    }
  });

  it("ties preview and download artifact URLs to the persistent job filename", async () => {
    const app = await buildApp({ seedance: createMockSeedanceProvider() });
    try {
      const res = await startWorkflow(app, workflowPayload());
      const job = await waitForTerminal(
        app,
        WorkflowJobSchema.parse(res.json()).jobId,
      );

      const mediaUrls = job.artifacts
        .filter(
          (artifact) =>
            artifact.type === "preview" || artifact.type === "download",
        )
        .map((artifact) => artifact.url);
      expect(mediaUrls).toEqual([
        `/api/generated-videos/${job.jobId}.mp4`,
        `/api/generated-videos/${job.jobId}.mp4`,
      ]);
    } finally {
      await app.close();
    }
  });

  it("serves persisted workflow videos after the job record is reloaded", async () => {
    const app = await buildApp({ seedance: createMockSeedanceProvider() });
    try {
      const res = await startWorkflow(app, workflowPayload());
      const job = await waitForTerminal(
        app,
        WorkflowJobSchema.parse(res.json()).jobId,
      );
      // The job record is volatile; the persisted MP4 on disk is the durable record.
      resetVideoJobStore();

      const download = await app.inject({
        method: "GET",
        url: `/api/generated-videos/${job.jobId}.mp4`,
      });
      expect(download.statusCode).toBe(200);
      expect(download.headers["content-type"]).toContain("video/mp4");
      expect(download.body).toContain("mock mp4");
    } finally {
      await app.close();
    }
  });

  it("streams stored workflow job events as SSE data frames", async () => {
    const app = await buildApp({ seedance: createMockSeedanceProvider() });
    try {
      const res = await startWorkflow(app, workflowPayload());
      const { jobId } = WorkflowJobSchema.parse(res.json());
      await waitForTerminal(app, jobId);

      const events = await app.inject({
        method: "GET",
        url: `/api/video/workflows/${jobId}/events`,
      });
      expect(events.statusCode).toBe(200);
      expect(events.headers["content-type"]).toContain("text/event-stream");
      expect(events.body).toContain("data: ");
      expect(events.body).toContain('"status":"queued"');
      expect(events.body).toContain('"status":"succeeded"');
    } finally {
      await app.close();
    }
  });
});
