import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { demoCases } from "@bod/shared";
import type {
  CreativeRun,
  ExecutablePlan,
  MaterialDiagnosis,
  StoryboardDraft,
} from "@bod/shared";
import { App } from "../src/App";
import { ThemeProvider } from "../src/contexts/ThemeContext";
import { I18nProvider } from "../src/contexts/I18nContext";
import { ProjectProvider } from "../src/contexts/ProjectContext";
import { WorkspaceProvider } from "../src/contexts/WorkspaceContext";

function renderApp(initialPath = "/parse") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ThemeProvider>
        <I18nProvider>
          <ProjectProvider>
            <WorkspaceProvider>
              <App />
            </WorkspaceProvider>
          </ProjectProvider>
        </I18nProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

// Navigate via the top step wizard links
async function goToImitate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("link", { name: /视频模仿/ }));
}
async function goToEdit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("link", { name: /结果编辑/ }));
}

// Mock the API client
vi.mock("../src/api/client", () => ({
  generateTimeline: vi.fn(),
  generateTimelineStream: vi.fn(),
  fetchCreativeQuestions: vi.fn(),
  createStoryboardDraft: vi.fn(),
  createMaterialDiagnosis: vi.fn(),
  createExecutablePlan: vi.fn(),
  runCreativePipeline: vi.fn(),
  regenerateCreativeScene: vi.fn(),
  uploadFile: vi.fn(),
  uploadFiles: vi.fn(),
  analyzeSample: vi.fn(),
  adjustTimeline: vi.fn(),
  fetchUserProjects: vi.fn(),
  fetchSession: vi.fn().mockResolvedValue({ protected: false, username: null }),
  loginSession: vi.fn(),
  logoutSession: vi.fn(),
  saveUserProject: vi.fn(),
  deleteUserProject: vi.fn(),
  createVideoJob: vi.fn(),
  fetchVideoJob: vi.fn(),
  videoJobDownloadUrl: vi.fn((jobId: string) => `/api/video/jobs/${jobId}/download`),
  createWorkflowJob: vi.fn(),
  fetchWorkflowJob: vi.fn(),
}));

import {
  createExecutablePlan,
  createMaterialDiagnosis,
  createStoryboardDraft,
  runCreativePipeline,
  generateTimeline,
  generateTimelineStream,
  fetchSession,
  loginSession,
  fetchUserProjects,
  saveUserProject,
  uploadFile,
  uploadFiles,
  analyzeSample,
  adjustTimeline,
} from "../src/api/client";

// Mock window.matchMedia for jsdom
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(fetchSession).mockResolvedValue({ protected: false, username: null });
  vi.mocked(loginSession).mockImplementation(async (username: string) => ({ protected: false, username }));
  vi.mocked(createStoryboardDraft).mockReset();
  vi.mocked(createMaterialDiagnosis).mockReset();
  vi.mocked(createExecutablePlan).mockReset();
  vi.mocked(runCreativePipeline).mockReset();
  vi.mocked(runCreativePipeline).mockImplementation(async () =>
    creativePipelineResult(),
  );
  vi.mocked(fetchUserProjects).mockResolvedValue({
    username: "TestUser",
    projects: [],
  });
  vi.mocked(saveUserProject).mockImplementation(async (username, project) => ({
    username,
    project,
  }));
});

const baseStructure = demoCases[0].structure;
const baseTimeline = demoCases[0].timeline;

function storyboardFromTimeline(timeline = baseTimeline): StoryboardDraft {
  return {
    id: "storyboard-test",
    title: "Storyboard",
    totalDurationSeconds: Math.min(30, Math.max(15, timeline.totalDurationSeconds)),
    scenes: timeline.scenes.slice(0, 7).map((scene) => ({
      id: `draft-${scene.id}`,
      purpose: scene.title,
      startSeconds: scene.startSeconds,
      durationSeconds: scene.durationSeconds,
      visualDirection: scene.visualDirection,
      subtitleDraft: scene.script,
      requiredAssetTypes: ["image"],
      referenceSource: "Reference structure slot",
      sourceSlotIds: scene.sourceSlotIds,
      knowledgeCaseIds: [],
    })),
    knowledgeMatches: [],
    assumptions: [],
  };
}

function diagnosisFromStoryboard(storyboard: StoryboardDraft): MaterialDiagnosis {
  return {
    id: "diagnosis-test",
    storyboardId: storyboard.id,
    coverageScore: 1,
    items: storyboard.scenes.map((scene) => ({
      sceneId: scene.id,
      status: "covered",
      impact: "Covered",
      recommendedActions: ["reuse"],
      materialAssetIds: ["asset-1"],
    })),
  };
}

function executablePlanFromArtifacts(
  storyboard: StoryboardDraft,
  diagnosis: MaterialDiagnosis,
  timeline = baseTimeline,
): ExecutablePlan {
  return {
    id: "plan-test",
    storyboardId: storyboard.id,
    diagnosisId: diagnosis.id,
    timeline,
    generationRoutes: timeline.scenes.map((scene) => ({
      sceneId: scene.id,
      route: "remotion-composite",
      reason: "Renderable preview route.",
      inputAssets: scene.materialAssetIds,
      params: {},
      expectedOutput: "rendered-composite",
      fallbackRoute: "remotion-composite",
      displayLabel: "Renderable preview",
      packagingAtoms: [],
      knowledgeCaseIds: [],
    })),
    status: "ready",
  };
}

function creativeRunFromArtifacts(
  storyboard: StoryboardDraft,
  diagnosis: MaterialDiagnosis,
  executablePlan: ExecutablePlan,
  fallbackUsed = false,
): CreativeRun {
  return {
    id: "creative-run-test",
    status: fallbackUsed ? "fallback" : "succeeded",
    createdAt: "2026-06-14T00:00:00.000Z",
    updatedAt: "2026-06-14T00:00:01.000Z",
    stages: [
      {
        id: "creative-run-test-plan",
        stage: "executable-plan",
        status: fallbackUsed ? "fallback" : "succeeded",
        provider: fallbackUsed ? "deterministic" : "deepseek",
        inputHash: "hash-plan",
        createdAt: "2026-06-14T00:00:00.000Z",
        updatedAt: "2026-06-14T00:00:01.000Z",
        fallbackUsed,
        fallbackReason: fallbackUsed ? "AI planning service unavailable" : undefined,
      },
    ],
    storyboard,
    diagnosis,
    executablePlan,
    fallbackUsed,
    fallbackReason: fallbackUsed ? "AI planning service unavailable" : undefined,
  };
}

function creativePipelineResult(timeline = baseTimeline, fallbackUsed = false) {
  const storyboard = storyboardFromTimeline(timeline);
  const diagnosis = diagnosisFromStoryboard(storyboard);
  const executablePlan = executablePlanFromArtifacts(storyboard, diagnosis, timeline);
  return {
    storyboard,
    diagnosis,
    executablePlan,
    run: creativeRunFromArtifacts(storyboard, diagnosis, executablePlan, fallbackUsed),
  };
}

const analyzedStructure = {
  ...baseStructure,
  id: "structure-analyzed",
  title: "分析得到的结构",
  sourceVideoName: "sample.mp4",
  sampleSummary: "这是通过分析得到的结构摘要",
  slots: baseStructure.slots.map((slot, i) =>
    i === 0
      ? { ...slot, id: "slot-analyzed-1", role: "分析钩子", beat: "分析得到的开场" }
      : slot,
  ),
};

describe("ByteDanceOneDragon multi-page workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the workbench shell and all step pages", async () => {
    const user = userEvent.setup();
    renderApp();

    // Workbench title is present on every page
    expect(
      screen.getByRole("heading", { name: /智能创作工作区/ }),
    ).toBeInTheDocument();
    // Parse page: source structure
    expect(
      screen.getByRole("heading", { name: /视频结构/ }),
    ).toBeInTheDocument();

    // Imitate page: gap coverage + mapping matrix
    await goToImitate(user);
    expect(
      screen.getByRole("heading", { name: /素材够不够/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /结构对照/ }),
    ).toBeInTheDocument();

    // Edit page: timeline + inspector
    await goToEdit(user);
    expect(
      screen.getByRole("heading", { name: /视频时间线/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /逐段编辑/ }),
    ).toBeInTheDocument();
  });

  it("updates the selected template and generation strategy", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );

    // Structure panel on parse page shows knowledge explainer slots
    expect(screen.getAllByText(/知识盲盒开场/).length).toBeGreaterThan(0);

    await goToImitate(user);
    await user.click(screen.getByRole("button", { name: /高节奏版/ }));
    expect(screen.getByRole("button", { name: /高节奏版/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("renders the sample upload input on the parse page", () => {
    renderApp();
    const input = document.getElementById("sample-upload");
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", "video/*");
  });

  it("renders the material upload button on the imitate page", () => {
    renderApp("/imitate");
    expect(
      screen.getByRole("button", { name: /导入媒体/ }),
    ).toBeInTheDocument();
  });

  it("updates material pool after successful material upload", async () => {
    const mockUploadFiles = vi.mocked(uploadFiles);
    mockUploadFiles.mockResolvedValue({
      assets: [
        {
          id: "asset-test-1",
          type: "image",
          label: "test-image.jpg",
          description: "test image",
          tags: ["image"],
          usableForSlotIds: [],
          strength: 0.5,
          storedAs: "uuid-test.jpg",
          sizeBytes: 1024,
          mimeType: "image/jpeg",
          publicUrl: "/media/uuid-test.jpg",
          analysisStatus: "pending" as const,
        },
      ],
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /导入媒体/ }));

    const file = new File(["test"], "test-image.jpg", { type: "image/jpeg" });
    const input = document.querySelector(
      'input[type="file"][multiple]',
    ) as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getAllByText(/test-image/).length).toBeGreaterThan(0);
    });
  });

  it("updates structure after successful sample analysis", async () => {
    const mockUploadFile = vi.mocked(uploadFile);
    const mockAnalyzeSample = vi.mocked(analyzeSample);

    mockUploadFile.mockResolvedValue({
      id: "asset-sample",
      type: "video",
      label: "sample.mp4",
      description: "sample video",
      tags: ["video"],
      usableForSlotIds: [],
      strength: 0.5,
      storedAs: "uuid-sample.mp4",
      sizeBytes: 1024,
      mimeType: "video/mp4",
      publicUrl: "/media/uuid-sample.mp4",
      analysisStatus: "pending" as const,
    });
    mockAnalyzeSample.mockResolvedValue({
      ...analyzedStructure,
      analysisSource: "mimo",
    });

    const user = userEvent.setup();
    renderApp();

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = screen.getByTestId("sample-upload-input") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByTestId("sample-status")).toHaveTextContent(/视频结构分析完成/);
      expect(screen.getByTestId("sample-status")).not.toHaveTextContent(/MiMo|DeepSeek/i);
      expect(screen.getAllByText(/分析钩子/)[0]).toBeInTheDocument();
      expect(screen.getByText(/分析得到的结构摘要/)).toBeInTheDocument();
    });
  });

  it("persists analyzed project state and advances after project upload", async () => {
    vi.mocked(fetchUserProjects).mockResolvedValue({
      username: "FlowUser",
      projects: [],
    });
    vi.mocked(saveUserProject).mockImplementation(async (username, project) => ({
      username,
      project,
    }));

    vi.mocked(uploadFile).mockResolvedValue({
      id: "asset-project-sample",
      type: "video",
      label: "project-sample.mp4",
      description: "project sample video",
      tags: ["video"],
      usableForSlotIds: [],
      strength: 0.5,
      storedAs: "uuid-project-sample.mp4",
      sizeBytes: 1024,
      mimeType: "video/mp4",
      publicUrl: "/media/uuid-project-sample.mp4",
      analysisStatus: "pending" as const,
    });
    vi.mocked(analyzeSample).mockResolvedValue({
      ...analyzedStructure,
      analysisSource: "mimo",
    });

    const user = userEvent.setup();
    renderApp("/projects");

    await user.type(screen.getByTestId("project-identity-input"), "FlowUser");
    await user.click(screen.getByRole("button", { name: /进入工作台/ }));

    await waitFor(() => {
      expect(screen.getByTestId("projects-empty")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /开始创作/ }));

    await waitFor(() => {
      expect(screen.getByTestId("upload-zone")).toBeInTheDocument();
    });

    const file = new File(["video"], "project-sample.mp4", { type: "video/mp4" });
    await user.upload(screen.getByTestId("upload-input") as HTMLInputElement, file);

    await waitFor(() => {
      expect(screen.getByTestId("analysis-highlights")).toBeInTheDocument();
      expect(screen.getByTestId("analysis-source-badge")).not.toHaveTextContent(
        /MiMo|DeepSeek/i,
      );
    });

    await waitFor(() => {
      expect(
        vi.mocked(saveUserProject).mock.calls.some(([, project]) =>
          project.status === "analyzed" &&
          project.structure?.id === analyzedStructure.id &&
          project.referenceVideo?.fileName === analyzedStructure.sourceVideoName &&
          typeof project.referenceVideo?.uploadedAt === "string",
        ),
      ).toBe(true);
    });
  });

  it("keeps upload analysis loading state visible when switching language", async () => {
    window.localStorage.setItem("bod-locale", "en");
    vi.mocked(fetchUserProjects).mockResolvedValue({
      username: "FlowUser",
      projects: [],
    });
    vi.mocked(saveUserProject).mockImplementation(async (username, project) => ({
      username,
      project,
    }));

    vi.mocked(uploadFile).mockResolvedValue({
      id: "asset-project-sample",
      type: "video",
      label: "project-sample.mp4",
      description: "project sample video",
      tags: ["video"],
      usableForSlotIds: [],
      strength: 0.5,
      storedAs: "uuid-project-sample.mp4",
      sizeBytes: 1024,
      mimeType: "video/mp4",
      publicUrl: "/media/uuid-project-sample.mp4",
      analysisStatus: "pending" as const,
    });

    let resolveAnalyze!: (value: typeof analyzedStructure) => void;
    vi.mocked(analyzeSample).mockReturnValue(
      new Promise((resolve) => {
        resolveAnalyze = resolve;
      }),
    );

    const user = userEvent.setup();
    renderApp("/projects");

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Enter Workbench/ }),
      ).toBeInTheDocument();
    });

    await user.type(screen.getByTestId("project-identity-input"), "FlowUser");
    await user.click(screen.getByRole("button", { name: /Enter Workbench/ }));

    await waitFor(() => {
      expect(screen.getByTestId("projects-empty")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Start Creating/ }));

    await waitFor(() => {
      expect(screen.getByTestId("upload-zone")).toBeInTheDocument();
    });

    const file = new File(["video"], "project-sample.mp4", { type: "video/mp4" });
    await user.upload(screen.getByTestId("upload-input") as HTMLInputElement, file);

    await waitFor(() => {
      expect(screen.getByTestId("upload-zone")).toHaveClass("is-processing");
      expect(screen.getByTestId("upload-processing-state")).toBeInTheDocument();
      expect(screen.queryByTestId("upload-progress-card")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Toggle language/ }));

    expect(screen.getByTestId("upload-zone")).toHaveClass("is-processing");
    expect(screen.getByTestId("upload-processing-state")).toBeInTheDocument();
    expect(screen.queryByTestId("upload-progress-card")).not.toBeInTheDocument();

    resolveAnalyze(analyzedStructure);
  });

  it("shows a simplified upload and analysis loading state for the reference video", async () => {
    window.localStorage.setItem("bod-locale", "en");
    vi.mocked(fetchUserProjects).mockResolvedValue({
      username: "FlowUser",
      projects: [],
    });

    vi.mocked(uploadFile).mockResolvedValue({
      id: "asset-project-sample",
      type: "video",
      label: "project-sample.mp4",
      description: "project sample video",
      tags: ["video"],
      usableForSlotIds: [],
      strength: 0.5,
      storedAs: "uuid-project-sample.mp4",
      sizeBytes: 1024,
      mimeType: "video/mp4",
      publicUrl: "/media/uuid-project-sample.mp4",
      analysisStatus: "pending" as const,
    });
    vi.mocked(analyzeSample).mockReturnValue(new Promise(() => {}));

    const user = userEvent.setup();
    renderApp("/projects");

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Enter Workbench/ }),
      ).toBeInTheDocument();
    });
    await user.type(screen.getByTestId("project-identity-input"), "FlowUser");
    await user.click(screen.getByRole("button", { name: /Enter Workbench/ }));

    await waitFor(() => {
      expect(screen.getByTestId("projects-empty")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Start Creating/ }));

    await waitFor(() => {
      expect(screen.getByTestId("upload-input")).toBeInTheDocument();
    });

    const file = new File(["video"], "project-sample.mp4", { type: "video/mp4" });
    await user.upload(screen.getByTestId("upload-input") as HTMLInputElement, file);

    await waitFor(() => {
      expect(screen.getByTestId("upload-processing-state")).toHaveTextContent(
        /Analyzing video structure/,
      );
      expect(screen.queryByTestId("upload-progress-card")).not.toBeInTheDocument();
      expect(screen.queryByText(/project-sample\.mp4/)).not.toBeInTheDocument();
    });
  });

  it("hydrates reference analysis from a saved project structure", async () => {
    window.localStorage.setItem("bod-username", "FlowUser");
    vi.mocked(fetchUserProjects).mockResolvedValue({
      username: "FlowUser",
      projects: [
        {
          id: "project-hydrate",
          name: "Hydrated project",
          status: "analyzed",
          templateId: "local-life-record",
          referenceVideo: {
            fileName: analyzedStructure.sourceVideoName,
            uploadedAt: "2026-06-10T00:00:00.000Z",
          },
          structure: analyzedStructure,
          brief: demoCases[0].brief,
          materials: [],
          gapReport: null,
          timeline: null,
          videoJobs: [],
          createdAt: "2026-06-10T00:00:00.000Z",
          updatedAt: "2026-06-10T00:00:00.000Z",
        },
      ],
    });

    renderApp("/projects/project-hydrate/analyze");

    await waitFor(() => {
      expect(screen.getByTestId("analysis-highlights")).toBeInTheDocument();
      expect(screen.getAllByText(/分析钩子/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/分析得到的开场/).length).toBeGreaterThan(0);
    });
  });

  it("shows failed status when upload fails, not misleading ready text", async () => {
    const mockUploadFile = vi.mocked(uploadFile);
    mockUploadFile.mockRejectedValue({ status: 500, message: "upload.error.500" });

    const user = userEvent.setup();
    renderApp();

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = screen.getByTestId("sample-upload-input") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByTestId("sample-status")).toHaveTextContent(/样例上传或分析失败/);
      expect(screen.queryByText(/样例结构已准备/)).not.toBeInTheDocument();
    });
  });

  it("shows fallback-demo status when analyze returns mock source, not misleading ready text", async () => {
    const mockUploadFile = vi.mocked(uploadFile);
    const mockAnalyzeSample = vi.mocked(analyzeSample);

    mockUploadFile.mockResolvedValue({
      id: "asset-sample",
      type: "video",
      label: "sample.mp4",
      description: "sample video",
      tags: ["video"],
      usableForSlotIds: [],
      strength: 0.5,
      storedAs: "uuid-sample.mp4",
      sizeBytes: 1024,
      mimeType: "video/mp4",
      publicUrl: "/media/uuid-sample.mp4",
      analysisStatus: "pending" as const,
    });
    mockAnalyzeSample.mockResolvedValue({
      ...analyzedStructure,
      analysisSource: "mock",
      fallbackReason: "真实视频解析未配置",
    });

    const user = userEvent.setup();
    renderApp();

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = screen.getByTestId("sample-upload-input") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByTestId("sample-status")).toHaveTextContent(/演示样例兜底/);
      expect(screen.queryByText(/样例结构已准备/)).not.toBeInTheDocument();
    });
  });

  it("shows failed status when analyze request throws", async () => {
    const mockUploadFile = vi.mocked(uploadFile);
    const mockAnalyzeSample = vi.mocked(analyzeSample);

    mockUploadFile.mockResolvedValue({
      id: "asset-sample",
      type: "video",
      label: "sample.mp4",
      description: "sample video",
      tags: ["video"],
      usableForSlotIds: [],
      strength: 0.5,
      storedAs: "uuid-sample.mp4",
      sizeBytes: 1024,
      mimeType: "video/mp4",
      publicUrl: "/media/uuid-sample.mp4",
      analysisStatus: "pending" as const,
    });
    mockAnalyzeSample.mockRejectedValue(new Error("Analysis error"));

    const user = userEvent.setup();
    renderApp();

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = screen.getByTestId("sample-upload-input") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByTestId("sample-status")).toHaveTextContent(/样例上传或分析失败/);
    });
  });

  it("resets structure and materials on template switch", async () => {
    const mockUploadFile = vi.mocked(uploadFile);
    const mockAnalyzeSample = vi.mocked(analyzeSample);

    mockUploadFile.mockResolvedValue({
      id: "asset-sample",
      type: "video",
      label: "sample.mp4",
      description: "sample video",
      tags: ["video"],
      usableForSlotIds: [],
      strength: 0.5,
      storedAs: "uuid-sample.mp4",
      sizeBytes: 1024,
      mimeType: "video/mp4",
      publicUrl: "/media/uuid-sample.mp4",
      analysisStatus: "pending" as const,
    });
    mockAnalyzeSample.mockResolvedValue(analyzedStructure);

    const user = userEvent.setup();
    renderApp();

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = screen.getByTestId("sample-upload-input") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getAllByText(/分析钩子/)[0]).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );

    expect(screen.getAllByText(/知识盲盒开场/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/分析钩子/).length).toBe(0);
  });

  it("shows material upload status after batch upload with file info", async () => {
    const mockUploadFiles = vi.mocked(uploadFiles);
    mockUploadFiles.mockResolvedValue({
      assets: [
        {
          id: "asset-batch-1",
          type: "image",
          label: "photo.jpg",
          description: "a photo",
          tags: ["photo", "outdoor"],
          usableForSlotIds: [],
          strength: 0.8,
          storedAs: "uuid-photo.jpg",
          sizeBytes: 204800,
          mimeType: "image/jpeg",
          publicUrl: "/media/uuid-photo.jpg",
          analysisStatus: "pending" as const,
        },
        {
          id: "asset-batch-2",
          type: "video",
          label: "clip.mp4",
          description: "a video clip",
          tags: ["video"],
          usableForSlotIds: [],
          strength: 0.6,
          storedAs: "uuid-clip.mp4",
          sizeBytes: 5242880,
          mimeType: "video/mp4",
          publicUrl: "/media/uuid-clip.mp4",
          analysisStatus: "pending" as const,
        },
      ],
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /导入媒体/ }));
    const file1 = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
    const file2 = new File(["clip"], "clip.mp4", { type: "video/mp4" });
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    await user.upload(input, [file1, file2]);

    await waitFor(() => {
      expect(screen.getAllByText(/photo/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/clip/).length).toBeGreaterThan(0);
      expect(screen.getByTestId("material-upload-status")).toHaveTextContent(/素材已上传/);
    });
  });

  it("shows partial failure details when some materials fail", async () => {
    const mockUploadFiles = vi.mocked(uploadFiles);
    mockUploadFiles.mockResolvedValue({
      assets: [
        {
          id: "asset-partial-ok",
          type: "image",
          label: "good.jpg",
          description: "good image",
          tags: ["image"],
          usableForSlotIds: [],
          strength: 0.7,
          storedAs: "uuid-good.jpg",
          sizeBytes: 1024,
          mimeType: "image/jpeg",
          publicUrl: "/media/uuid-good.jpg",
          analysisStatus: "pending" as const,
        },
      ],
      errors: [
        { filename: "bad.exe", error: "Unsupported file format" },
      ],
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /导入媒体/ }));
    const goodFile = new File(["good"], "good.jpg", { type: "image/jpeg" });
    const badFile = new File(["bad"], "bad.exe", { type: "application/octet-stream" });
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    await user.upload(input, [goodFile, badFile]);

    await waitFor(() => {
      expect(screen.getAllByText(/good/).length).toBeGreaterThan(0);
      expect(screen.getByTestId("material-upload-status")).toHaveTextContent(/部分素材上传失败/);
      expect(screen.getByTestId("material-upload-errors")).toHaveTextContent(/bad\.exe/);
      expect(screen.getByTestId("material-upload-errors")).toHaveTextContent(/Unsupported/);
    });
  });

  it("shows failed status when all material uploads fail", async () => {
    const mockUploadFiles = vi.mocked(uploadFiles);
    mockUploadFiles.mockRejectedValue({ status: 413, message: "upload.error.413" });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /导入媒体/ }));
    const file = new File(["x".repeat(300 * 1024 * 1024)], "huge.mp4", { type: "video/mp4" });
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByTestId("material-upload-status")).toHaveTextContent(/素材上传失败/);
    });
  });

  it("renders preview image when publicUrl is provided", async () => {
    const mockUploadFiles = vi.mocked(uploadFiles);
    mockUploadFiles.mockResolvedValue({
      assets: [
        {
          id: "asset-preview",
          type: "image",
          label: "preview-test.jpg",
          description: "image with preview",
          tags: ["image"],
          usableForSlotIds: [],
          strength: 0.9,
          storedAs: "uuid-preview.jpg",
          sizeBytes: 4096,
          mimeType: "image/jpeg",
          publicUrl: "/media/uuid-preview.jpg",
          analysisStatus: "ready" as const,
        },
      ],
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /导入媒体/ }));
    const file = new File(["img"], "preview-test.jpg", { type: "image/jpeg" });
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      const img = screen.getByAltText("preview-test.jpg");
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute("src", "/media/uuid-preview.jpg");
    });
  });
});

describe("Canonical creative run workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(runCreativePipeline).mockImplementation(async () =>
      creativePipelineResult(),
    );
  });

  it("uses the canonical creative pipeline before legacy generation endpoints", async () => {
    const mockStoryboard = vi.mocked(createStoryboardDraft);
    const mockDiagnosis = vi.mocked(createMaterialDiagnosis);
    const mockPlan = vi.mocked(createExecutablePlan);
    const mockPipeline = vi.mocked(runCreativePipeline);
    const mockStream = vi.mocked(generateTimelineStream);
    const mockGenerate = vi.mocked(generateTimeline);

    const storyboard: StoryboardDraft = {
      id: "storyboard-1",
      title: "Storyboard",
      totalDurationSeconds: 20,
      scenes: baseTimeline.scenes.map((scene) => ({
        id: `draft-${scene.id}`,
        purpose: scene.title,
        startSeconds: scene.startSeconds,
        durationSeconds: scene.durationSeconds,
        visualDirection: scene.visualDirection,
        subtitleDraft: scene.script,
        requiredAssetTypes: ["image"],
        referenceSource: "Reference structure slot",
        sourceSlotIds: scene.sourceSlotIds,
        knowledgeCaseIds: [],
      })),
      knowledgeMatches: [],
      assumptions: [],
    };
    const diagnosis: MaterialDiagnosis = {
      id: "diagnosis-1",
      storyboardId: "storyboard-1",
      coverageScore: 1,
      items: storyboard.scenes.map((scene) => ({
        sceneId: scene.id,
        status: "covered" as const,
        impact: "Covered",
        recommendedActions: ["reuse"],
        materialAssetIds: ["asset-1"],
      })),
    };

    mockStoryboard.mockResolvedValue(storyboard);
    mockDiagnosis.mockResolvedValue(diagnosis);
    mockPlan.mockResolvedValue({
      id: "plan-1",
      storyboardId: "storyboard-1",
      diagnosisId: "diagnosis-1",
      timeline: baseTimeline,
      generationRoutes: [
        {
          sceneId: baseTimeline.scenes[0].id,
          route: "reuse",
          label: "Reuse uploaded asset",
          reason: "Covered",
        },
      ],
      status: "ready",
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      expect(mockPipeline).toHaveBeenCalledTimes(1);
      expect(mockStoryboard).not.toHaveBeenCalled();
      expect(mockDiagnosis).not.toHaveBeenCalled();
      expect(mockPlan).not.toHaveBeenCalled();
      expect(mockStream).not.toHaveBeenCalled();
      expect(mockGenerate).not.toHaveBeenCalled();
    });
  });

  it("calls the canonical creative pipeline when generating timeline", async () => {
    const mockPipeline = vi.mocked(runCreativePipeline);
    const mockStream = vi.mocked(generateTimelineStream);
    mockStream.mockImplementation(async () => {});

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      expect(mockPipeline).toHaveBeenCalledTimes(1);
      expect(mockStream).not.toHaveBeenCalled();
    });
  });

  it("displays generated timeline from successful creative run", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    mockStream.mockImplementation(async (_input, handlers) => {
      handlers.onGapReport?.({});
      handlers.onScene?.({});
      handlers.onTimeline?.(baseTimeline);
      handlers.onDone?.();
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      expect(screen.getAllByText(/时间线已准备就绪/).length).toBeGreaterThan(0);
    });
  });

  it("does not call /api/generate when the canonical run succeeds", async () => {
    const mockPipeline = vi.mocked(runCreativePipeline);
    const mockStream = vi.mocked(generateTimelineStream);
    const mockGenerate = vi.mocked(generateTimeline);

    mockPipeline.mockResolvedValueOnce(creativePipelineResult());
    mockStream.mockRejectedValue(new Error("Stream failed"));
    mockGenerate.mockResolvedValue({
      gapReport: {},
      timeline: baseTimeline,
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      expect(mockPipeline).toHaveBeenCalledTimes(1);
      expect(mockStream).not.toHaveBeenCalled();
      expect(mockGenerate).not.toHaveBeenCalled();
      expect(screen.getAllByText(/时间线已准备就绪/).length).toBeGreaterThan(0);
    });
  });

  it("keeps timeline usable when legacy endpoints are unavailable", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    const mockGenerate = vi.mocked(generateTimeline);

    mockStream.mockRejectedValue(new Error("Stream failed"));
    mockGenerate.mockRejectedValue(new Error("Generate failed"));

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      expect(screen.getAllByText(/时间线已准备就绪/).length).toBeGreaterThan(0);
    });

    await goToEdit(user);
    expect(
      screen.getByRole("heading", { name: /视频时间线/ }),
    ).toBeInTheDocument();
  });

  it("uses current structure and materials in request", async () => {
    const mockPipeline = vi.mocked(runCreativePipeline);

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      const callInput = mockPipeline.mock.calls[0][0];
      expect(callInput.structure.id).toBe(baseStructure.id);
      expect(callInput.materials.length).toBeGreaterThan(0);
    });
  });
});

describe("Editable brief generation", () => {
  const knowledgeBrief = demoCases.find(
    (demoCase) => demoCase.structure.templateId === "knowledge-explainer",
  )!.brief;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function editBriefFields(
    user: ReturnType<typeof userEvent.setup>,
    values: { title?: string; keyMessage?: string; sourceText?: string },
  ) {
    if (values.title !== undefined) {
      const titleInput = screen.getByLabelText(/创作主题/);
      await user.clear(titleInput);
      await user.type(titleInput, values.title);
    }
    if (values.keyMessage !== undefined) {
      const keyMessageInput = screen.getByLabelText(/核心信息/);
      await user.clear(keyMessageInput);
      await user.type(keyMessageInput, values.keyMessage);
    }
    if (values.sourceText !== undefined) {
      const sourceTextInput = screen.getByLabelText(/素材关键词/);
      await user.clear(sourceTextInput);
      await user.type(sourceTextInput, values.sourceText);
    }
  }

  it("sends edited brief in canonical creative run request", async () => {
    const mockPipeline = vi.mocked(runCreativePipeline);

    const user = userEvent.setup();
    renderApp("/imitate");

    await editBriefFields(user, {
      title: "用户新主题标题",
      keyMessage: "用户新的核心信息",
      sourceText: "用户素材关键词",
    });
    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      const callInput = mockPipeline.mock.calls[0][0];
      expect(callInput.brief.title).toBe("用户新主题标题");
      expect(callInput.brief.keyMessage).toBe("用户新的核心信息");
      expect(callInput.brief.sourceText).toBe("用户素材关键词");
    });
  });

  it("keeps edited brief on the canonical run request", async () => {
    const mockPipeline = vi.mocked(runCreativePipeline);
    const mockStream = vi.mocked(generateTimelineStream);
    const mockGenerate = vi.mocked(generateTimeline);

    mockStream.mockRejectedValue(new Error("Stream failed"));
    mockGenerate.mockResolvedValue({
      gapReport: {},
      timeline: baseTimeline,
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await editBriefFields(user, {
      title: "fallback 主题",
      keyMessage: "fallback 核心信息",
      sourceText: "fallback 素材",
    });
    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      const callInput = mockPipeline.mock.calls[0][0];
      expect(callInput.brief.title).toBe("fallback 主题");
      expect(callInput.brief.keyMessage).toBe("fallback 核心信息");
      expect(callInput.brief.sourceText).toBe("fallback 素材");
    });
  });

  it("uses edited brief in adjustTimeline", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockResolvedValue({ timeline: baseTimeline });

    const user = userEvent.setup();
    renderApp("/imitate");

    await editBriefFields(user, {
      title: "调整用主题",
      keyMessage: "调整用核心信息",
    });
    await goToEdit(user);
    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    await waitFor(() => {
      const callInput = mockAdjust.mock.calls[0][0];
      expect(callInput.brief.title).toBe("调整用主题");
      expect(callInput.brief.keyMessage).toBe("调整用核心信息");
      expect(callInput.brief.title).not.toBe(demoCases[0].brief.title);
    });
  });

  it("uses edited brief in regenerateScene", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockResolvedValue({ timeline: baseTimeline });

    const user = userEvent.setup();
    renderApp("/imitate");

    await editBriefFields(user, {
      title: "重做分镜主题",
      keyMessage: "重做分镜核心信息",
    });
    await goToEdit(user);
    await user.click(screen.getByRole("button", { name: /重做这一段/ }));

    await waitFor(() => {
      const callInput = mockAdjust.mock.calls[0][0];
      expect(callInput.brief.title).toBe("重做分镜主题");
      expect(callInput.brief.keyMessage).toBe("重做分镜核心信息");
    });
  });

  it("uses uploaded materials in generate request", async () => {
    const mockUploadFiles = vi.mocked(uploadFiles);
    const mockPipeline = vi.mocked(runCreativePipeline);

    mockUploadFiles.mockResolvedValue({
      assets: [
        {
          id: "asset-uploaded-brief-test",
          type: "image",
          label: "uploaded-brief-test.jpg",
          description: "uploaded for brief test",
          tags: ["image"],
          usableForSlotIds: [],
          strength: 0.5,
          storedAs: "uuid-brief-test.jpg",
          sizeBytes: 2048,
          mimeType: "image/jpeg",
          publicUrl: "/media/uuid-brief-test.jpg",
          analysisStatus: "pending" as const,
        },
      ],
    });

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /导入媒体/ }));
    const file = new File(["test"], "uploaded-brief-test.jpg", {
      type: "image/jpeg",
    });
    const input = document.querySelector(
      'input[type="file"][multiple]',
    ) as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getAllByText(/uploaded-brief-test/).length).toBeGreaterThan(
        0,
      );
    });

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      const callInput = mockPipeline.mock.calls[0][0];
      expect(
        callInput.materials.some(
          (asset) => asset.id === "asset-uploaded-brief-test",
        ),
      ).toBe(true);
    });
  });

  it("resets brief to new template default when not edited", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );
    await goToImitate(user);

    expect(screen.getByLabelText(/创作主题/)).toHaveValue(knowledgeBrief.title);
  });

  it("preserves edited brief when switching templates", async () => {
    const user = userEvent.setup();
    renderApp("/imitate");

    await editBriefFields(user, { title: "用户保留的主题标题" });
    await user.click(screen.getByRole("link", { name: /爆款解析/ }));
    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );
    await goToImitate(user);

    expect(screen.getByLabelText(/创作主题/)).toHaveValue("用户保留的主题标题");
    expect(screen.getByLabelText(/创作主题/)).not.toHaveValue(
      knowledgeBrief.title,
    );
  });
});

describe("Editor timeline visualization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders scene cards from timeline", () => {
    renderApp("/edit");

    expect(screen.getByText(/视频时间线/)).toBeInTheDocument();
    const firstScene = baseTimeline.scenes[0];
    expect(screen.getAllByText(firstScene.title).length).toBeGreaterThan(0);
  });

  it("renders mapping panel with source slots", () => {
    renderApp("/imitate");

    expect(screen.getByText(/结构对照/)).toBeInTheDocument();
    expect(screen.getAllByText(/样例片段/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/新片段/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/要补的/).length).toBeGreaterThan(0);
  });

  it("allows clicking a scene to select it", async () => {
    const user = userEvent.setup();
    renderApp("/edit");

    const firstScene = baseTimeline.scenes[0];
    const sceneCards = screen.getAllByText(firstScene.title);
    const sceneCard = sceneCards[0].closest("article");
    expect(sceneCard).toBeInTheDocument();

    await user.click(sceneCard!);

    expect(sceneCard).toHaveAttribute("aria-pressed", "true");
  });

  it("shows gap coverage analysis on the imitate page", () => {
    renderApp("/imitate");
    expect(screen.getAllByText(/素材够不够/).length).toBeGreaterThan(0);
  });

  it("renders inspector shell with selected scene info", async () => {
    const user = userEvent.setup();
    renderApp("/edit");

    const firstScene = baseTimeline.scenes[0];
    const sceneCards = screen.getAllByText(firstScene.title);
    const sceneCard = sceneCards[0].closest("article");
    await user.click(sceneCard!);

    expect(screen.getByText(/逐段编辑/)).toBeInTheDocument();
    expect(screen.getAllByText(firstScene.script).length).toBeGreaterThan(0);
  });
});

describe("Scene inspector and adjustments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates inspector content when selecting a different scene", async () => {
    const user = userEvent.setup();
    renderApp("/edit");

    const secondScene = baseTimeline.scenes[1];
    const sceneCards = screen.getAllByText(secondScene.title);
    const sceneCard = sceneCards[0].closest("article");
    await user.click(sceneCard!);

    expect(screen.getAllByText(secondScene.script).length).toBeGreaterThan(0);
  });

  it("renders adjustment controls with default values", () => {
    renderApp("/edit");

    expect(screen.getByText(/调整参数/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /平衡/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /标准/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /自然收尾/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("button", { name: /应用调整/ }),
    ).toBeInTheDocument();
  });

  it("calls adjustTimeline API with expected fields", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockResolvedValue({ timeline: baseTimeline });

    const user = userEvent.setup();
    renderApp("/edit");

    await user.click(screen.getByRole("button", { name: /快节奏/ }));
    await user.click(screen.getByRole("button", { name: /强节奏/ }));
    await user.click(screen.getByRole("button", { name: /行动号召/ }));

    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    await waitFor(() => {
      expect(mockAdjust).toHaveBeenCalledTimes(1);
      const callInput = mockAdjust.mock.calls[0][0];
      expect(callInput.adjustments.pacing).toBe("fast");
      expect(callInput.adjustments.packagingStyle).toBe("强节奏");
      expect(callInput.adjustments.endingExpression).toBe("行动号召");
      expect(callInput.structure.id).toBe(baseStructure.id);
    });
  });

  it("updates timeline after successful adjustment", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    const adjustedTimeline = {
      ...baseTimeline,
      id: "adjusted-timeline",
      title: "调整后的时间线",
      scenes: [
        ...baseTimeline.scenes.slice(0, -1),
        {
          ...baseTimeline.scenes[baseTimeline.scenes.length - 1],
          title: "新结尾分镜",
          script: "调整后的结尾脚本",
        },
      ],
    };
    mockAdjust.mockResolvedValue({ timeline: adjustedTimeline });

    const user = userEvent.setup();
    renderApp("/edit");

    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    await waitFor(() => {
      expect(screen.getAllByText(/时间线已准备就绪/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/新结尾分镜/).length).toBeGreaterThan(0);
    });
  });

  it("preserves previous timeline when adjustment fails", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockRejectedValue(new Error("Adjust failed"));

    const user = userEvent.setup();
    renderApp("/edit");

    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    await waitFor(() => {
      expect(screen.getByText(/出现错误/)).toBeInTheDocument();
    });

    const firstScene = baseTimeline.scenes[0];
    expect(screen.getAllByText(firstScene.title).length).toBeGreaterThan(0);
  });
});

describe("Demo smoke coverage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows initial demo-ready status on load", () => {
    renderApp();
    expect(screen.getAllByText(/空闲/)[0]).toBeInTheDocument();
  });

  it("switches version label updates segmented control", async () => {
    const user = userEvent.setup();
    renderApp("/imitate");

    const fastBtn = screen.getByRole("button", { name: /高节奏版/ });
    await user.click(fastBtn);
    expect(fastBtn).toHaveAttribute("aria-pressed", "true");

    const balancedBtn = screen.getByRole("button", { name: /稳态展示版/ });
    expect(balancedBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("switches desktop UI copy to English without export overclaim", async () => {
    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(
      screen.getByRole("button", { name: /切换语言/ }),
    );

    expect(
      screen.getByRole("button", { name: /High tempo/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /高节奏版/ }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /Edit/ }));

    expect(
      screen.getByRole("heading", { name: /Edit & Review/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Adjustment controls/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Apply adjustments/ }),
    ).toBeInTheDocument();

    const body = document.body.textContent ?? "";
    expect(body).not.toMatch(/Edit & Export/);
    expect(body).not.toMatch(/Export plan/);
    expect(body).not.toMatch(/调整参数/);
  });

  it("template switch keeps idle status", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );

    expect(screen.getAllByText(/空闲/).length).toBeGreaterThan(0);
  });

  it("shows ready status after canonical creative generation", async () => {
    vi.mocked(runCreativePipeline).mockResolvedValueOnce(
      creativePipelineResult(baseTimeline),
    );

    const user = userEvent.setup();
    renderApp("/imitate");

    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));

    await waitFor(() => {
      expect(screen.getAllByText(/时间线已准备就绪/).length).toBeGreaterThan(0);
    });
  });

  it("shows adjust button disabled while adjusting", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    let resolveAdjust!: (value: { timeline: typeof baseTimeline }) => void;
    mockAdjust.mockReturnValue(
      new Promise((resolve) => {
        resolveAdjust = resolve;
      }),
    );

    const user = userEvent.setup();
    renderApp("/edit");

    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /调整中\.\.\./ }),
      ).toBeDisabled();
    });

    resolveAdjust({ timeline: baseTimeline });
  });

  it("complete demo flow: template → generate → select → adjust", async () => {
    vi.mocked(runCreativePipeline).mockResolvedValueOnce(
      creativePipelineResult(baseTimeline),
    );
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockResolvedValue({ timeline: baseTimeline });

    const user = userEvent.setup();
    renderApp();

    // 1. Switch template on parse page
    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );
    expect(screen.getAllByText(/空闲/).length).toBeGreaterThan(0);

    // 2. Generate timeline on imitate page
    await goToImitate(user);
    await user.click(screen.getByRole("button", { name: /生成智能时间线/ }));
    await waitFor(() => {
      expect(screen.getAllByText(/时间线已准备就绪/).length).toBeGreaterThan(0);
    });

    // 3. Select a scene on edit page
    await goToEdit(user);
    const firstScene = baseTimeline.scenes[0];
    const sceneCards = screen.getAllByText(firstScene.title);
    await user.click(sceneCards[0].closest("article")!);
    expect(screen.getAllByText(firstScene.script).length).toBeGreaterThan(0);

    // 4. Adjust
    await user.click(screen.getByRole("button", { name: /应用调整/ }));
    await waitFor(() => {
      expect(mockAdjust).toHaveBeenCalledTimes(1);
    });
  });

  it("renders each panel on its respective page", async () => {
    const user = userEvent.setup();
    renderApp();

    // Parse page
    expect(
      screen.getByRole("heading", { name: /视频结构/ }),
    ).toBeInTheDocument();

    // Imitate page
    await goToImitate(user);
    expect(
      screen.getByRole("heading", { name: /素材够不够/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /结构对照/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /导入媒体/ }),
    ).toBeInTheDocument();

    // Edit page
    await goToEdit(user);
    expect(
      screen.getByRole("heading", { name: /视频时间线/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /逐段编辑/ }),
    ).toBeInTheDocument();
  });

  it("renders professional workbench landmarks", () => {
    renderApp("/edit");

    expect(screen.getByText(/智能创作工作区/)).toBeInTheDocument();
    expect(screen.getByText(/逐段编辑/)).toBeInTheDocument();
  });

  it("uses explicit mapping status labels instead of color-only state", () => {
    renderApp("/imitate");

    expect(screen.getAllByText(/直接匹配/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/包装特效/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/文案润色/).length).toBeGreaterThan(0);
  });

  it("shows selected scene material assets and gap handling in inspector", () => {
    renderApp("/edit");

    // First scene is auto-selected
    expect(screen.getByText(/用到的素材/)).toBeInTheDocument();
    expect(screen.getAllByText(/夜市入口照片/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/这段怎么补的/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/直接匹配/).length).toBeGreaterThan(0);
  });

  it("no claims of final rendered video or complete video understanding", () => {
    renderApp("/edit");

    const body = document.body.textContent ?? "";
    expect(body).not.toMatch(/最终视频/);
    expect(body).not.toMatch(/视频导出/);
    expect(body).not.toMatch(/结果编辑与导出/);
    expect(body).not.toMatch(/完整视频理解/);
    expect(body).not.toMatch(/真实成片/);
  });
});
