import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ProjectRecord,
  SceneGenerationPlan,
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

const workflowJob: WorkflowJob = {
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
  });

  it("fetches projects for an encoded username", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ username: "Vincent Ctrl", projects: [project] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchUserProjects("Vincent Ctrl");

    expect(fetchMock).toHaveBeenCalledWith("/api/users/Vincent%20Ctrl/projects");
    expect(result.projects).toHaveLength(1);
  });

  it("saves a project with POST for new projects and PUT for existing projects", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ username: "Vincent", project }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await saveUserProject("Vincent", project, { create: true });
    await saveUserProject("Vincent", project);

    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/users/Vincent/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ project }),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/users/Vincent/projects/project-alpha", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ project }),
    });
  });

  it("deletes a user project", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ username: "Vincent", projectId: "project-alpha", deleted: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await deleteUserProject("Vincent", "project-alpha");

    expect(fetchMock).toHaveBeenCalledWith("/api/users/Vincent/projects/project-alpha", {
      method: "DELETE",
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
      headers: { "content-type": "application/json" },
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

    expect(fetchMock).toHaveBeenCalledWith("/api/video/workflows/job%2Fworkflow");
    expect(result.status.status).toBe("succeeded");
  });
});
