import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  SceneGenerationPlanSchema,
  WorkflowJobSchema,
  type GenerationRoute,
  type SceneGenerationPlan,
} from "@bod/shared";
import { createApp } from "../src/app";
import { resetVideoJobStore } from "../src/services/videoJobStore";
import { createMockSeedanceProvider, resetMockSeedanceStore } from "../src/providers";
import type {
  SeedanceGenerationInput,
  SeedanceProvider,
  SeedanceTaskStatus,
} from "../src/providers/types";

vi.mock("@bod/renderer", () => ({
  renderTimeline: vi.fn(async (input) => {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const { dirname } = await import("node:path");
    input.onProgress?.(25);
    input.onProgress?.(100);
    await mkdir(dirname(input.outputPath), { recursive: true });
    await writeFile(input.outputPath, "mock mp4");
    return {
      outputPath: input.outputPath,
      durationSeconds: input.timeline.totalDurationSeconds,
    };
  }),
}));

const fastSeedance = createMockSeedanceProvider({
  runningDelayMs: 10,
  completeDelayMs: 20,
});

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
      route === "material-reuse" || route === "crop-zoom"
        ? ["asset-1"]
        : [],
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
            ? { prompt: "Generate a cinematic coffee cart shot" }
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

describe("Video workflow jobs", () => {
  const app = createApp({ seedanceProvider: fastSeedance });

  beforeAll(async () => {
    await app.ready();
  });

  afterEach(() => {
    resetVideoJobStore();
    resetMockSeedanceStore();
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it("creates a full workflow job with preview and download artifacts", async () => {
    const renderer = await import("@bod/renderer");
    const res = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload(),
    });

    expect(res.statusCode).toBe(200);
    const job = WorkflowJobSchema.parse(res.json());
    expect(job.mode).toBe("full-video");
    expect(job.status.status).toBe("succeeded");
    expect(job.status.progress).toBe(100);
    expect(job.artifacts.map((artifact) => artifact.type)).toEqual(
      expect.arrayContaining(["preview", "download", "metadata"]),
    );
    expect(job.artifacts.some((artifact) => artifact.label.includes("HyperFrames"))).toBe(true);
    expect(renderer.renderTimeline).toHaveBeenCalledWith(
      expect.objectContaining({
        timeline: expect.objectContaining({
          scenes: expect.arrayContaining([
            expect.objectContaining({ id: "scene-1" }),
            expect.objectContaining({ id: "scene-2" }),
          ]),
        }),
      }),
    );
  });

  it("regenerates only the requested scene", async () => {
    const renderer = await import("@bod/renderer");
    const res = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload({
        mode: "scene-regeneration",
        targetSceneId: "scene-2",
      }),
    });

    expect(res.statusCode).toBe(200);
    const job = WorkflowJobSchema.parse(res.json());
    expect(job.mode).toBe("scene-regeneration");
    expect(job.targetSceneId).toBe("scene-2");
    expect(job.scenePlans.map((plan) => plan.sceneId)).toEqual(["scene-2"]);
    expect(renderer.renderTimeline).toHaveBeenCalledWith(
      expect.objectContaining({
        timeline: expect.objectContaining({
          scenes: [expect.objectContaining({ id: "scene-2" })],
        }),
      }),
    );
  });

  it("rejects scene regeneration when targetSceneId is unknown", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload({
        mode: "scene-regeneration",
        targetSceneId: "missing-scene",
      }),
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "ZOD_VALIDATION_ERROR" });
  });

  it("falls back transparently when Seedance route creation fails", async () => {
    const failingSeedance: SeedanceProvider = {
      name: "failing-seedance",
      async createTask(_input: SeedanceGenerationInput): Promise<SeedanceTaskStatus> {
        throw new Error("Seedance unavailable");
      },
      async pollTask(_taskId: string): Promise<SeedanceTaskStatus> {
        throw new Error("Seedance unavailable");
      },
    };
    const fallbackApp = createApp({ seedanceProvider: failingSeedance });
    await fallbackApp.ready();

    try {
      const res = await fallbackApp.inject({
        method: "POST",
        url: "/api/video/workflows",
        payload: workflowPayload({
          scenePlans: [scenePlan("seedance-video", { sceneId: "scene-ai" })],
        }),
      });

      expect(res.statusCode).toBe(200);
      const job = WorkflowJobSchema.parse(res.json());
      expect(job.status.status).toBe("fallback");
      expect(job.status.failureReason).toContain("AI video generation unavailable");
      expect(job.status.fallbackLabel).toContain("Remotion");
    } finally {
      resetVideoJobStore();
      await fallbackApp.close();
    }
  });

  it("keeps Seedance task success separate from the Remotion preview artifact", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload({
        scenePlans: [scenePlan("seedance-video", { sceneId: "scene-ai" })],
      }),
    });

    expect(res.statusCode).toBe(200);
    const job = WorkflowJobSchema.parse(res.json());
    expect(job.status.status).toBe("fallback");
    expect(job.status.failureReason).toContain("clip stitching is not enabled");
    expect(job.status.fallbackLabel).toBe("Remotion preview fallback");
    expect(job.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "metadata",
          label: expect.stringContaining("Seedance task"),
        }),
        expect.objectContaining({
          type: "preview",
          label: expect.stringContaining("preview"),
        }),
      ]),
    );
  });

  it("records unconfigured AI video generation as fallback with a Remotion label", async () => {
    const unconfiguredSeedance: SeedanceProvider = {
      name: "unconfigured-seedance",
      async createTask(_input: SeedanceGenerationInput): Promise<SeedanceTaskStatus> {
        throw new Error("SEEDANCE_API_KEY (ARK API Key) is required");
      },
      async pollTask(_taskId: string): Promise<SeedanceTaskStatus> {
        throw new Error("SEEDANCE_API_KEY (ARK API Key) is required");
      },
    };
    const fallbackApp = createApp({ seedanceProvider: unconfiguredSeedance });
    await fallbackApp.ready();

    try {
      const res = await fallbackApp.inject({
        method: "POST",
        url: "/api/video/workflows",
        payload: workflowPayload({
          scenePlans: [scenePlan("seedance-video", { sceneId: "scene-ai" })],
        }),
      });

      expect(res.statusCode).toBe(200);
      const job = WorkflowJobSchema.parse(res.json());
      expect(job.status.status).toBe("fallback");
      expect(job.status.failureReason).toContain(
        "AI video generation is not configured",
      );
      expect(job.status.fallbackLabel).toBe("Remotion fallback");
    } finally {
      resetVideoJobStore();
      await fallbackApp.close();
    }
  });

  it("records fallback instead of pretending material reuse works without assets", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload({
        scenePlans: [
          scenePlan("material-reuse", {
            sceneId: "scene-missing-asset",
            inputAssets: [],
          }),
        ],
      }),
    });

    expect(res.statusCode).toBe(200);
    const job = WorkflowJobSchema.parse(res.json());
    expect(job.status.status).toBe("fallback");
    expect(job.status.failureReason).toContain("requires at least one input asset");
  });

  it("records fallback when crop and zoom lacks required source assets", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload({
        scenePlans: [
          scenePlan("crop-zoom", {
            sceneId: "scene-insufficient-asset",
            inputAssets: [],
          }),
        ],
      }),
    });

    expect(res.statusCode).toBe(200);
    const job = WorkflowJobSchema.parse(res.json());
    expect(job.status.status).toBe("fallback");
    expect(job.status.failureReason).toContain("requires at least one input asset");
  });

  it("keeps preview and download artifact URLs tied to the persistent workflow job filename", async () => {
    const renderer = await import("@bod/renderer");
    const renderTimeline = renderer.renderTimeline as ReturnType<typeof vi.fn>;
    renderTimeline.mockImplementationOnce(
      async (input: {
        outputPath: string;
        timeline: { totalDurationSeconds: number };
        onProgress?: (percent: number) => void;
      }) => {
        const { mkdir, writeFile } = await import("node:fs/promises");
        const { dirname } = await import("node:path");
        input.onProgress?.(100);
        await mkdir(dirname(input.outputPath), { recursive: true });
        await writeFile(input.outputPath, "mock mp4");
        return {
          outputPath: "../unsafe-name.mp4",
          durationSeconds: input.timeline.totalDurationSeconds,
        };
      },
    );

    const res = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload(),
    });

    expect(res.statusCode).toBe(200);
    const job = WorkflowJobSchema.parse(res.json());
    const mediaArtifactUrls = job.artifacts
      .filter((artifact) => artifact.type === "preview" || artifact.type === "download")
      .map((artifact) => artifact.url);

    expect(mediaArtifactUrls).toEqual([
      `/api/generated-videos/${job.jobId}.mp4`,
      `/api/generated-videos/${job.jobId}.mp4`,
    ]);
    expect(mediaArtifactUrls.join(" ")).not.toContain("unsafe-name");
  });

  it("serves persisted workflow videos after the job record is reloaded", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload(),
    });
    const job = WorkflowJobSchema.parse(create.json());
    resetVideoJobStore();

    const download = await app.inject({
      method: "GET",
      url: `/api/generated-videos/${job.jobId}.mp4`,
    });

    expect(download.statusCode).toBe(200);
    expect(download.headers["content-type"]).toContain("video/mp4");
    expect(download.body).toContain("mock mp4");
  });

  it("streams stored workflow job events as SSE data frames", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      payload: workflowPayload(),
    });
    const { jobId } = WorkflowJobSchema.parse(create.json());

    const res = await app.inject({
      method: "GET",
      url: `/api/video/workflows/${jobId}/events`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.body).toContain("data: ");
    expect(res.body).toContain("\"status\":\"queued\"");
    expect(res.body).toContain("\"status\":\"succeeded\"");
  });
});
