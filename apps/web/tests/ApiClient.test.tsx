import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  CreativeRun,
  ExecutablePlan,
  MaterialDiagnosis,
  ProjectRecord,
  SceneGenerationPlan,
  StoryboardDraft,
  VideoGenerateRequest,
  WorkflowJob,
} from "@bod/shared";
import {
  createWorkflowJob,
  createVideoJob,
  deleteUserProject,
  fetchWorkflowJob,
  fetchUserProjects,
  fetchVideoJob,
  runCreativePipeline,
  saveUserProject,
  videoJobDownloadUrl,
} from "../src/api/client";

const project: ProjectRecord = {
  id: "project-alpha",
  name: "校园夜市改编",
  status: "draft",
  templateId: "local-life-record",
  referenceVideo: null,
  structure: null,
  brief: null,
  materials: [],
  gapReport: null,
  timeline: null,
  videoJobs: [],
  createdAt: "2026-06-09T00:00:00.000Z",
  updatedAt: "2026-06-09T00:00:00.000Z",
};

const videoInput: VideoGenerateRequest = {
  sceneId: "scene-1",
  prompt: "A bright storefront opening shot with clear product packaging",
  durationSeconds: 5,
  ratio: "16:9",
};

const scenePlan: SceneGenerationPlan = {
  sceneId: "scene-1",
  route: "seedance-video",
  reason: "Need a generated opening shot",
  inputAssets: [],
  params: { prompt: "A bright storefront opening shot", durationSeconds: 5 },
  expectedOutput: "generated-video",
  fallbackRoute: "remotion-composite",
  displayLabel: "AI 生成镜头",
  packagingAtoms: [],
  knowledgeCaseIds: [],
};

const storyboard: StoryboardDraft = {
  id: "storyboard-1",
  title: "Storyboard",
  totalDurationSeconds: 15,
  scenes: [
    {
      id: "scene-1",
      purpose: "Opening",
      startSeconds: 0,
      durationSeconds: 5,
      visualDirection: "Show the storefront.",
      subtitleDraft: "Opening copy",
      requiredAssetTypes: ["image"],
      referenceSource: "Reference hook",
      sourceSlotIds: ["slot-1"],
      knowledgeCaseIds: [],
    },
  ],
  knowledgeMatches: [],
  assumptions: [],
};

const diagnosis: MaterialDiagnosis = {
  id: "diagnosis-1",
  storyboardId: "storyboard-1",
  coverageScore: 0,
  items: [
    {
      sceneId: "scene-1",
      status: "missing",
      impact: "Missing opening visual.",
      recommendedActions: ["aigc"],
      materialAssetIds: [],
    },
  ],
};

const executablePlan: ExecutablePlan = {
  id: "plan-1",
  storyboardId: "storyboard-1",
  diagnosisId: "diagnosis-1",
  timeline: {
    id: "timeline-1",
    title: "Timeline",
    totalDurationSeconds: 15,
    scenes: [
      {
        id: "scene-1",
        startSeconds: 0,
        durationSeconds: 5,
        title: "Opening",
        script: "Opening copy",
        visualDirection: "Show the storefront.",
        sourceSlotIds: ["slot-1"],
        materialAssetIds: [],
        packaging: ["subtitle"],
        gapHandledBy: "aigc",
      },
    ],
    packagingSummary: ["subtitle"],
    validationNotes: [],
  },
  generationRoutes: [scenePlan],
  status: "ready",
};

const creativeRun: CreativeRun = {
  id: "creative-run-1",
  status: "fallback",
  createdAt: "2026-06-09T00:00:00.000Z",
  updatedAt: "2026-06-09T00:01:00.000Z",
  fallbackUsed: true,
  fallbackReason: "AI planning service unavailable",
  stages: [
    {
      id: "creative-run-1-diagnosis",
      stage: "asset-diagnosis",
      status: "fallback",
      provider: "deterministic",
      inputHash: "hash-diagnosis",
      createdAt: "2026-06-09T00:00:00.000Z",
      updatedAt: "2026-06-09T00:01:00.000Z",
      fallbackUsed: true,
      fallbackReason: "AI planning service unavailable",
    },
  ],
  storyboard,
  diagnosis,
  executablePlan,
};

const workflowJob: WorkflowJob = {
  ownerId: "demo",
  jobId: "job-workflow-1",
  planId: "timeline-1",
  mode: "full-video",
  status: {
    status: "succeeded",
    progress: 100,
    updatedAt: "2026-06-09T00:01:00.000Z",
  },
  versionVariant: "balanced",
  scenePlans: [scenePlan],
  artifacts: [
    {
      id: "job-workflow-1-preview",
      type: "preview",
      url: "/api/renders/job-workflow-1.mp4",
      label: "Preview MP4",
      mimeType: "video/mp4",
    },
    {
      id: "job-workflow-1-download",
      type: "download",
      url: "/api/renders/job-workflow-1.mp4",
      label: "Download MP4",
      mimeType: "video/mp4",
    },
  ],
  createdAt: "2026-06-09T00:00:00.000Z",
  updatedAt: "2026-06-09T00:01:00.000Z",
};

describe("project API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem("bod-username");
  });

  it("fetches projects for an encoded username", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ username: "Vincent Ctrl", projects: [project] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchUserProjects("Vincent Ctrl");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/users/Vincent%20Ctrl/projects",
    );
    expect(result.projects).toHaveLength(1);
  });
  it("carries a Chinese demo identity as safe HTTP header bytes", async () => {
    localStorage.setItem("bod-username", "张三");
    const fetchMock = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({ username: "张三", projects: [] }),
      });
    vi.stubGlobal("fetch", fetchMock);
    await fetchUserProjects("张三");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/users/%E5%BC%A0%E4%B8%89/projects",
      { headers: { "x-user-id": "%E5%BC%A0%E4%B8%89" } },
    );
  });

  it("saves a project with POST for new projects and PUT for existing projects", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ username: "Vincent", project }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await saveUserProject("Vincent", project, { create: true });
    await saveUserProject("Vincent", project);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/users/Vincent/projects",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project }),
      },
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/users/Vincent/projects/project-alpha",
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project }),
      },
    );
  });

  it("deletes a user project", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        username: "Vincent",
        projectId: "project-alpha",
        deleted: true,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await deleteUserProject("Vincent", "project-alpha");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/users/Vincent/projects/project-alpha",
      {
        method: "DELETE",
      },
    );
  });
});

describe("creative run API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("preserves the canonical run metadata returned by the creative pipeline", async () => {
    const input = {
      structure: {
        id: "structure-1",
        title: "Reference",
        templateId: "local-life-record" as const,
        sourceVideoName: "reference.mp4",
        sampleSummary: "Reference summary",
        durationSeconds: 15,
        slots: [
          {
            id: "slot-1",
            phase: "hook" as const,
            role: "Hook",
            beat: "Open with storefront",
            targetDurationSeconds: 5,
            visualNeed: "Storefront visual",
            requiredAssetTypes: ["image" as const],
            packaging: ["subtitle"],
            confidence: 0.8,
          },
          {
            id: "slot-2",
            phase: "setup" as const,
            role: "Setup",
            beat: "Explain route",
            targetDurationSeconds: 5,
            visualNeed: "Route visual",
            requiredAssetTypes: ["text" as const],
            packaging: ["subtitle"],
            confidence: 0.8,
          },
          {
            id: "slot-3",
            phase: "cta" as const,
            role: "CTA",
            beat: "Invite visit",
            targetDurationSeconds: 5,
            visualNeed: "CTA visual",
            requiredAssetTypes: ["text" as const],
            packaging: ["subtitle"],
            confidence: 0.8,
          },
        ],
        pacing: {
          averageShotSeconds: 3,
          rhythmCurve: [
            { atSecond: 0, intensity: 0.7, note: "start" },
            { atSecond: 10, intensity: 0.5, note: "end" },
          ],
        },
        style: {
          toneKeywords: ["real"],
          subtitleDensity: "medium" as const,
          packagingTags: ["subtitle"],
        },
        explainabilityNotes: ["note"],
      },
      brief: {
        id: "brief-1",
        templateId: "local-life-record" as const,
        title: "Brief",
        audience: "Students",
        goal: "Visit",
        keyMessage: "Worth stopping by",
        sourceText: "Storefront",
        constraints: [],
      },
      materials: [],
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        storyboard,
        diagnosis,
        executablePlan,
        run: creativeRun,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runCreativePipeline(input);

    expect(fetchMock).toHaveBeenCalledWith("/api/creative/pipeline", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    expect(result.run.status).toBe("fallback");
    expect(result.run.stages[0]).toMatchObject({
      stage: "asset-diagnosis",
      fallbackUsed: true,
    });
  });
});

describe("video job API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a video generation job", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        jobId: "job-1",
        status: "queued",
        createdAt: "2026-06-09T00:00:00.000Z",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await createVideoJob(videoInput);

    expect(fetchMock).toHaveBeenCalledWith("/api/video/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(videoInput),
    });
    expect(result.jobId).toBe("job-1");
  });

  it("fetches video job status with encoded job id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        jobId: "job/1",
        status: "succeeded",
        input: videoInput,
        createdAt: "2026-06-09T00:00:00.000Z",
        updatedAt: "2026-06-09T00:01:00.000Z",
        progress: 100,
        resultUrl: "https://example.com/video.mp4",
        fallbackUsed: false,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchVideoJob("job/1");

    expect(fetchMock).toHaveBeenCalledWith("/api/video/jobs/job%2F1");
    expect(result.status).toBe("succeeded");
  });

  it("builds an encoded video job download URL", () => {
    expect(videoJobDownloadUrl("job/1")).toBe(
      "/api/video/jobs/job%2F1/download",
    );
  });

  it("creates a workflow video job from scene generation plans", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => workflowJob,
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await createWorkflowJob({
      planId: "timeline-1",
      mode: "full-video",
      scenePlans: [scenePlan],
      versionVariant: "balanced",
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/video/workflows", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": expect.any(String),
      },
      body: JSON.stringify({
        planId: "timeline-1",
        mode: "full-video",
        scenePlans: [scenePlan],
        versionVariant: "balanced",
      }),
    });
    expect(result.jobId).toBe("job-workflow-1");
  });

  it("fetches workflow video job status with encoded job id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => workflowJob,
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchWorkflowJob("job/workflow");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/video/workflows/job%2Fworkflow",
    );
    expect(result.status.status).toBe("succeeded");
  });
});
