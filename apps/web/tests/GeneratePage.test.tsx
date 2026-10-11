import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type {
  ExecutablePlan,
  GeneratedTimeline,
  ProjectVersion,
  ProjectVideoJobSummary,
  WorkflowJob,
} from "@bod/shared";
import { I18nProvider } from "../src/contexts/I18nContext";
import { GeneratePage } from "../src/pages/GeneratePage";

const mocks = vi.hoisted(() => ({
  createWorkflowJob: vi.fn(),
  fetchWorkflowJob: vi.fn(),
  setActiveProjectId: vi.fn(),
  updateProjectStatus: vi.fn(),
  updateProject: vi.fn(),
  executablePlan: null as ExecutablePlan | null,
  projectVideoJobs: [] as ProjectVideoJobSummary[],
  projectVersions: [] as ProjectVersion[],
}));

vi.mock("../src/api/client", () => ({
  createWorkflowJob: mocks.createWorkflowJob,
  fetchWorkflowJob: mocks.fetchWorkflowJob,
}));

const activeTimeline: GeneratedTimeline = {
  id: "timeline-1",
  title: "Test Timeline",
  totalDurationSeconds: 8,
  scenes: [
    {
      id: "scene-1",
      startSeconds: 0,
      durationSeconds: 5,
      title: "Opening",
      script: "Show the storefront and product in one clean opening shot.",
      visualDirection: "Bright storefront, stable camera, product centered.",
      sourceSlotIds: ["slot-1"],
      materialAssetIds: [],
      packaging: ["large subtitle"],
      gapHandledBy: "aigc",
    },
    {
      id: "scene-2",
      startSeconds: 5,
      durationSeconds: 3,
      title: "Proof card",
      script: "One clean proof point.",
      visualDirection: "Simple text card.",
      sourceSlotIds: ["slot-2"],
      materialAssetIds: [],
      packaging: ["text card"],
      gapHandledBy: "copywriting",
    },
  ],
  packagingSummary: ["large subtitle"],
  validationNotes: [],
};

vi.mock("../src/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({
    status: "ready",
    activeTimeline,
    displayMaterials: [],
    executablePlan: mocks.executablePlan,
    storyboardDraft: null,
    materialDiagnosis: null,
  }),
}));

vi.mock("../src/contexts/ProjectContext", () => ({
  useProject: () => ({
    setActiveProjectId: mocks.setActiveProjectId,
    updateProjectStatus: mocks.updateProjectStatus,
    updateProject: mocks.updateProject,
    activeProject: {
      id: "project-1",
      name: "Project",
      videoJobs: mocks.projectVideoJobs,
      versions: mocks.projectVersions,
    },
  }),
}));

function renderGeneratePage() {
  return render(
    <MemoryRouter initialEntries={["/projects/project-1/generate"]}>
      <I18nProvider>
        <Routes>
          <Route path="/projects/:id/generate" element={<GeneratePage />} />
          <Route
            path="/projects/:id/editor"
            element={<div data-testid="editor-route" />}
          />
          <Route
            path="/projects/:id/plan"
            element={<div data-testid="plan-route" />}
          />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

function workflowJob(overrides: Partial<WorkflowJob> = {}): WorkflowJob {
  return {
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
    scenePlans: [],
    artifacts: [
      {
        id: "job-workflow-1-preview",
        type: "preview",
        url: "/api/generated-videos/job-workflow-1.mp4",
        label: "Preview MP4",
        mimeType: "video/mp4",
      },
      {
        id: "job-workflow-1-download",
        type: "download",
        url: "/api/generated-videos/job-workflow-1.mp4",
        label: "Download MP4",
        mimeType: "video/mp4",
      },
    ],
    createdAt: "2026-06-09T00:00:00.000Z",
    updatedAt: "2026-06-09T00:01:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // Default: polling resolves to a succeeded job. Tests that need a different
  // terminal state override mocks.fetchWorkflowJob explicitly.
  mocks.fetchWorkflowJob.mockResolvedValue(workflowJob());
  mocks.executablePlan = null;
  mocks.projectVideoJobs = [];
  mocks.projectVersions = [];
  activeTimeline.totalDurationSeconds = 8;
  activeTimeline.scenes = [
    {
      id: "scene-1",
      startSeconds: 0,
      durationSeconds: 5,
      title: "Opening",
      script: "Show the storefront and product in one clean opening shot.",
      visualDirection: "Bright storefront, stable camera, product centered.",
      sourceSlotIds: ["slot-1"],
      materialAssetIds: [],
      packaging: ["large subtitle"],
      gapHandledBy: "aigc",
    },
    {
      id: "scene-2",
      startSeconds: 5,
      durationSeconds: 3,
      title: "Proof card",
      script: "One clean proof point.",
      visualDirection: "Simple text card.",
      sourceSlotIds: ["slot-2"],
      materialAssetIds: [],
      packaging: ["text card"],
      gapHandledBy: "copywriting",
    },
  ];
});

describe("GeneratePage workflow video jobs", () => {
  it("creates one workflow job from the full timeline and exposes workflow artifacts", async () => {
    mocks.createWorkflowJob.mockResolvedValue(workflowJob());

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(mocks.createWorkflowJob).toHaveBeenCalledWith(
        expect.objectContaining({
          planId: "timeline-1",
          mode: "full-video",
          scenePlans: [
            expect.objectContaining({
              sceneId: "scene-1",
              route: "seedance-video",
              params: expect.objectContaining({
                durationSeconds: 5,
                prompt: expect.stringContaining("Show the storefront"),
              }),
            }),
            expect.objectContaining({
              sceneId: "scene-2",
              route: "dynamic-card",
              params: expect.objectContaining({
                durationSeconds: 4,
              }),
            }),
          ],
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("generate-success")).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: /下载视频/ })).toHaveAttribute(
      "href",
      "/api/generated-videos/job-workflow-1.mp4",
    );
    expect(mocks.updateProject).toHaveBeenCalledWith(
      "project-1",
      expect.objectContaining({
        videoJobs: [
          expect.objectContaining({
            jobId: "job-workflow-1",
            status: "succeeded",
            previewUrl: "/api/generated-videos/job-workflow-1.mp4",
            downloadUrl: "/api/generated-videos/job-workflow-1.mp4",
          }),
        ],
        versions: [
          expect.objectContaining({
            id: "version-job-workflow-1",
            videoJobs: [expect.objectContaining({ jobId: "job-workflow-1" })],
          }),
        ],
      }),
    );
    expect(mocks.updateProjectStatus).toHaveBeenLastCalledWith(
      "project-1",
      "exported",
    );
  });

  it("shows failed status when the workflow job fails", async () => {
    const failedJob = workflowJob({
      status: {
        status: "failed",
        progress: 0,
        failureReason: "Seedance task failed",
        updatedAt: "2026-06-09T00:01:00.000Z",
      },
      artifacts: [],
    });
    mocks.createWorkflowJob.mockResolvedValue(failedJob);
    mocks.fetchWorkflowJob.mockResolvedValue(failedJob);

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(screen.getByTestId("generate-error")).toHaveTextContent(
        /真实视频生成 task failed/,
      );
      expect(screen.getByTestId("generate-error")).not.toHaveTextContent(
        /Seedance|Remotion/i,
      );
    });
    expect(mocks.updateProjectStatus).toHaveBeenLastCalledWith(
      "project-1",
      "failed",
    );
  });

  it("marks workflow fallback as visible but still downloadable", async () => {
    const fallbackJob = workflowJob({
      status: {
        status: "fallback",
        progress: 100,
        fallbackLabel: "Remotion fallback",
        failureReason: "AI video generation is not configured",
        updatedAt: "2026-06-09T00:01:00.000Z",
      },
    });
    mocks.createWorkflowJob.mockResolvedValue(fallbackJob);
    mocks.fetchWorkflowJob.mockResolvedValue(fallbackJob);

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(screen.getByTestId("generate-success")).toBeInTheDocument();
    });
    expect(screen.getByText(/本地备用方案/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /下载视频/ })).toHaveAttribute(
      "href",
      "/api/generated-videos/job-workflow-1.mp4",
    );
  });

  it("uses executable plan workflow routes instead of deriving routes from old gap flags", async () => {
    mocks.executablePlan = {
      id: "plan-ai-1",
      storyboardId: "storyboard-1",
      diagnosisId: "diagnosis-1",
      timeline: activeTimeline,
      generationRoutes: [
        {
          sceneId: "scene-1",
          route: "remotion-composite",
          reason: "用户主题是校园夜市，优先合成素材和字幕。",
          inputAssets: [],
          params: {
            title: "入口钩子",
            script: "学校旁边这条夜市，最像放学后的家。",
            visualDirection: "入口照片加轻微推进，叠加地点标题条。",
            durationSeconds: 5,
          },
          expectedOutput: "rendered-composite",
          fallbackRoute: "remotion-composite",
          displayLabel: "成片拼接",
          packagingAtoms: [],
          knowledgeCaseIds: [],
        },
        {
          sceneId: "scene-2",
          route: "dynamic-card",
          reason: "缺少路线视频，用文字卡补足叙事。",
          inputAssets: [],
          params: {
            title: "路线补全",
            script: "从旧操场拐出来，第一眼看到的不是摊位，是人慢下来的样子。",
            visualDirection: "动态文字和地图箭头。",
            durationSeconds: 4,
          },
          expectedOutput: "motion-card",
          fallbackRoute: "dynamic-card",
          displayLabel: "动态卡片",
          packagingAtoms: [],
          knowledgeCaseIds: [],
        },
      ],
      status: "ready",
    };
    mocks.createWorkflowJob.mockResolvedValue(
      workflowJob({
        planId: "plan-ai-1",
        scenePlans: mocks.executablePlan
          .generationRoutes as WorkflowJob["scenePlans"],
      }),
    );

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(mocks.createWorkflowJob).toHaveBeenCalledWith(
        expect.objectContaining({
          planId: "plan-ai-1",
          scenePlans: [
            expect.objectContaining({
              sceneId: "scene-1",
              route: "remotion-composite",
              params: expect.objectContaining({
                script: "学校旁边这条夜市，最像放学后的家。",
              }),
            }),
            expect.objectContaining({
              sceneId: "scene-2",
              route: "dynamic-card",
            }),
          ],
        }),
      );
    });
  });

  it("restores the finished video after a refresh instead of showing 'Not Started'", async () => {
    // A persisted, downloadable job stands in for the state after a page reload.
    mocks.projectVideoJobs = [
      {
        jobId: "job-old",
        status: "succeeded",
        previewUrl: "/api/generated-videos/job-old.mp4",
        downloadUrl: "/api/generated-videos/job-old.mp4",
        createdAt: "2026-06-08T00:00:00.000Z",
        updatedAt: "2026-06-08T00:01:00.000Z",
      },
    ];

    renderGeneratePage();

    // The page rehydrates straight into the success panel with the video shown,
    // rather than reverting to the "Not Started" start panel.
    expect(await screen.findByTestId("generate-success")).toBeInTheDocument();
    expect(screen.queryByTestId("generate-start")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /下载视频/ })).toHaveAttribute(
      "href",
      "/api/generated-videos/job-old.mp4",
    );
  });

  it("appends new generated versions instead of replacing existing downloads", async () => {
    mocks.projectVideoJobs = [
      {
        jobId: "job-old",
        status: "succeeded",
        previewUrl: "/api/generated-videos/job-old.mp4",
        downloadUrl: "/api/generated-videos/job-old.mp4",
        createdAt: "2026-06-08T00:00:00.000Z",
        updatedAt: "2026-06-08T00:01:00.000Z",
      },
    ];
    mocks.createWorkflowJob.mockResolvedValue(workflowJob());

    const user = userEvent.setup();
    renderGeneratePage();

    // With a prior job present the page mounts restored, so we regenerate.
    await user.click(await screen.findByTestId("generate-restart"));

    await waitFor(() => {
      expect(mocks.updateProject).toHaveBeenCalledWith(
        "project-1",
        expect.objectContaining({
          videoJobs: [
            expect.objectContaining({ jobId: "job-workflow-1" }),
            expect.objectContaining({ jobId: "job-old" }),
          ],
          versions: [
            expect.objectContaining({
              id: "version-job-workflow-1",
              videoJobs: [expect.objectContaining({ jobId: "job-workflow-1" })],
            }),
          ],
        }),
      );
    });
  });

  it("clamps short scenes to the workflow route minimum duration", async () => {
    activeTimeline.scenes[0].durationSeconds = 2;
    activeTimeline.totalDurationSeconds = 2;
    mocks.createWorkflowJob.mockResolvedValue(workflowJob());

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(mocks.createWorkflowJob).toHaveBeenCalledWith(
        expect.objectContaining({
          scenePlans: expect.arrayContaining([
            expect.objectContaining({
              sceneId: "scene-1",
              params: expect.objectContaining({ durationSeconds: 4 }),
            }),
          ]),
        }),
      );
    });
  });

  it("clamps long scenes to the workflow route maximum duration", async () => {
    activeTimeline.scenes[0].durationSeconds = 20;
    activeTimeline.totalDurationSeconds = 20;
    mocks.createWorkflowJob.mockResolvedValue(workflowJob());

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(mocks.createWorkflowJob).toHaveBeenCalledWith(
        expect.objectContaining({
          scenePlans: expect.arrayContaining([
            expect.objectContaining({
              sceneId: "scene-1",
              params: expect.objectContaining({ durationSeconds: 12 }),
            }),
          ]),
        }),
      );
    });
  });
});
