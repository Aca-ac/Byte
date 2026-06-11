import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { GeneratedTimeline, VideoJobStatusResponse } from "@bod/shared";
import { I18nProvider } from "../src/contexts/I18nContext";
import { GeneratePage } from "../src/pages/GeneratePage";

const mocks = vi.hoisted(() => ({
  createVideoJob: vi.fn(),
  fetchVideoJob: vi.fn(),
  videoJobDownloadUrl: vi.fn((jobId: string) => `/api/video/jobs/${jobId}/download`),
  setActiveProjectId: vi.fn(),
  updateProjectStatus: vi.fn(),
  updateProject: vi.fn(),
}));

vi.mock("../src/api/client", () => ({
  createVideoJob: mocks.createVideoJob,
  fetchVideoJob: mocks.fetchVideoJob,
  videoJobDownloadUrl: mocks.videoJobDownloadUrl,
}));

const activeTimeline: GeneratedTimeline = {
  id: "timeline-1",
  title: "Test Timeline",
  totalDurationSeconds: 5,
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
  ],
  packagingSummary: ["large subtitle"],
  validationNotes: [],
};

vi.mock("../src/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({
    status: "ready",
    activeTimeline,
    displayMaterials: [],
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
      videoJobs: [],
    },
  }),
}));

function renderGeneratePage() {
  return render(
    <MemoryRouter initialEntries={["/projects/project-1/generate"]}>
      <I18nProvider>
        <Routes>
          <Route path="/projects/:id/generate" element={<GeneratePage />} />
          <Route path="/projects/:id/editor" element={<div data-testid="editor-route" />} />
          <Route path="/projects/:id/plan" element={<div data-testid="plan-route" />} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

function jobStatus(
  overrides: Partial<VideoJobStatusResponse>,
): VideoJobStatusResponse {
  return {
    jobId: "job-1",
    status: "succeeded",
    input: {
      sceneId: "scene-1",
      prompt: "prompt",
      durationSeconds: 5,
      ratio: "16:9",
    },
    createdAt: "2026-06-09T00:00:00.000Z",
    updatedAt: "2026-06-09T00:01:00.000Z",
    progress: 100,
    resultUrl: "https://example.com/video.mp4",
    fallbackUsed: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  activeTimeline.totalDurationSeconds = 5;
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
  ];
});

describe("GeneratePage video jobs", () => {
  it("creates a video job, polls status, and exposes a download link", async () => {
    mocks.createVideoJob.mockResolvedValue({
      jobId: "job-1",
      status: "queued",
      createdAt: "2026-06-09T00:00:00.000Z",
    });
    mocks.fetchVideoJob.mockResolvedValue(jobStatus({}));

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(mocks.createVideoJob).toHaveBeenCalledWith(
        expect.objectContaining({
          sceneId: "scene-1",
          durationSeconds: 5,
          ratio: "16:9",
          prompt: expect.stringContaining("Show the storefront"),
        }),
      );
    });
    await waitFor(() => {
      expect(mocks.fetchVideoJob).toHaveBeenCalledWith("job-1");
    });
    await waitFor(() => {
      expect(screen.getByTestId("generate-success")).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: /下载视频/ })).toHaveAttribute(
      "href",
      "/api/video/jobs/job-1/download",
    );
    expect(mocks.updateProject).toHaveBeenCalledWith(
      "project-1",
      expect.objectContaining({
        videoJobs: [
          expect.objectContaining({
            jobId: "job-1",
            status: "succeeded",
            downloadUrl: "/api/video/jobs/job-1/download",
          }),
        ],
      }),
    );
    expect(mocks.updateProjectStatus).toHaveBeenLastCalledWith(
      "project-1",
      "exported",
    );
  });

  it("shows failed status when the video job fails", async () => {
    mocks.createVideoJob.mockResolvedValue({
      jobId: "job-1",
      status: "queued",
      createdAt: "2026-06-09T00:00:00.000Z",
    });
    mocks.fetchVideoJob.mockResolvedValue(
      jobStatus({
        status: "failed",
        progress: 0,
        resultUrl: undefined,
        error: "Seedance task failed",
      }),
    );

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(screen.getByTestId("generate-error")).toHaveTextContent(
        /真实视频生成 task failed/,
      );
      expect(screen.getByTestId("generate-error")).not.toHaveTextContent(/Seedance|Remotion/i);
    });
    expect(mocks.updateProjectStatus).toHaveBeenLastCalledWith(
      "project-1",
      "failed",
    );
  });

  it("clamps short scenes to Seedance minimum duration", async () => {
    activeTimeline.scenes[0].durationSeconds = 2;
    activeTimeline.totalDurationSeconds = 2;
    mocks.createVideoJob.mockResolvedValue({
      jobId: "job-1",
      status: "queued",
      createdAt: "2026-06-09T00:00:00.000Z",
    });
    mocks.fetchVideoJob.mockResolvedValue(jobStatus({}));

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(mocks.createVideoJob).toHaveBeenCalledWith(
        expect.objectContaining({ durationSeconds: 4 }),
      );
    });
  });

  it("clamps long scenes to Seedance maximum duration", async () => {
    activeTimeline.scenes[0].durationSeconds = 20;
    activeTimeline.totalDurationSeconds = 20;
    mocks.createVideoJob.mockResolvedValue({
      jobId: "job-1",
      status: "queued",
      createdAt: "2026-06-09T00:00:00.000Z",
    });
    mocks.fetchVideoJob.mockResolvedValue(jobStatus({}));

    const user = userEvent.setup();
    renderGeneratePage();

    await user.click(screen.getByTestId("generate-start"));

    await waitFor(() => {
      expect(mocks.createVideoJob).toHaveBeenCalledWith(
        expect.objectContaining({ durationSeconds: 12 }),
      );
    });
  });
});
