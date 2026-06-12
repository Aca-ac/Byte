import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type {
  ContentBrief,
  GeneratedTimeline,
  MaterialAsset,
  ViralStructure,
} from "@bod/shared";
import { I18nProvider } from "../src/contexts/I18nContext";
import { PlanPage } from "../src/pages/PlanPage";

const mocks = vi.hoisted(() => ({
  setActiveProjectId: vi.fn(),
  updateProject: vi.fn(),
  updateProjectStatus: vi.fn(),
  setSelectedSceneId: vi.fn(),
  updateScene: vi.fn(),
  regenerateScene: vi.fn(),
  updateBrief: vi.fn(),
  handleGenerate: vi.fn(),
}));

const structure: ViralStructure = {
  id: "structure-local",
  title: "Local structure",
  templateId: "local-life-record",
  sourceVideoName: "sample.mp4",
  sampleSummary: "Storefront visit structure",
  durationSeconds: 5,
  slots: [
    {
      id: "slot-1",
      phase: "hook",
      role: "入口钩子",
      beat: "先展示门头和到店理由",
      targetDurationSeconds: 5,
      visualNeed: "门头和产品特写",
      requiredAssetTypes: ["image", "video"],
      packaging: ["地点标题条"],
      confidence: 0.9,
    },
  ],
  pacing: {
    averageShotSeconds: 2,
    rhythmCurve: [{ atSecond: 0, intensity: 0.8, note: "hook" }],
  },
  style: {
    toneKeywords: ["真实", "探店"],
    subtitleDensity: "medium",
    packagingTags: ["地点标题条"],
  },
  explainabilityNotes: ["Use storefront hook"],
};

const timeline: GeneratedTimeline = {
  id: "timeline-1",
  title: "Storefront plan",
  totalDurationSeconds: 5,
  scenes: [
    {
      id: "scene-1",
      startSeconds: 0,
      durationSeconds: 5,
      title: "门店开场",
      script: "这家夜市门店最值得停下来的原因。",
      visualDirection: "门头图轻推，接产品特写。",
      sourceSlotIds: ["slot-1"],
      materialAssetIds: ["asset-storefront"],
      packaging: ["地点标题条"],
      gapHandledBy: "direct_asset",
    },
  ],
  packagingSummary: ["地点标题条"],
  validationNotes: [],
};

const brief: ContentBrief = {
  id: "brief-1",
  templateId: "local-life-record",
  title: "夜市门店探访",
  audience: "喜欢线下探店的学生",
  goal: "drive offline visit",
  keyMessage: "用门头和食物特写让用户想去一次",
  sourceText: "night market storefront food walk route",
  constraints: [],
};

const materials: MaterialAsset[] = [
  {
    id: "asset-storefront",
    type: "image",
    label: "门头照片",
    description: "night market storefront",
    tags: ["storefront", "night market", "food"],
    usableForSlotIds: ["slot-1"],
    strength: 0.9,
  },
  {
    id: "asset-food",
    type: "video",
    label: "食物特写",
    description: "food close up",
    tags: ["food", "close up"],
    usableForSlotIds: ["slot-1"],
    strength: 0.8,
  },
];

vi.mock("../src/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({
    activeTimeline: timeline,
    displayStructure: structure,
    displayMaterials: materials,
    brief,
    selectedScene: timeline.scenes[0],
    selectedSceneId: "scene-1",
    setSelectedSceneId: mocks.setSelectedSceneId,
    updateBrief: mocks.updateBrief,
    handleGenerate: mocks.handleGenerate,
    updateScene: mocks.updateScene,
    regenerateScene: mocks.regenerateScene,
    regeneratingSceneId: null,
  }),
}));

vi.mock("../src/contexts/ProjectContext", () => ({
  useProject: () => ({
    activeProject: { id: "project-1", name: "Project" },
    setActiveProjectId: mocks.setActiveProjectId,
    updateProject: mocks.updateProject,
    updateProjectStatus: mocks.updateProjectStatus,
  }),
}));

vi.mock("../src/api/client", () => ({
  fetchCreativeQuestions: vi.fn().mockResolvedValue({ questions: [], assumptions: [] }),
}));

import { fetchCreativeQuestions } from "../src/api/client";

function renderPlanPage() {
  return render(
    <MemoryRouter initialEntries={["/projects/project-1/plan"]}>
      <I18nProvider>
        <Routes>
          <Route path="/projects/:id/plan" element={<PlanPage />} />
          <Route path="/projects/:id/diagnosis" element={<div data-testid="diagnosis-route" />} />
          <Route path="/projects/:id/brief" element={<div data-testid="brief-route" />} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PlanPage structure experience references", () => {
  it("shows curated structure experience matches without claiming RAG", () => {
    renderPlanPage();

    const panel = screen.getByTestId("structure-experience-panel");
    expect(panel).toHaveTextContent(/结构经验/);
    expect(panel).toHaveTextContent(/门店探访/);
    expect(panel).not.toHaveTextContent(/RAG/i);
  });

  it("applies creative question answers to the brief and regenerates the plan", async () => {
    vi.mocked(fetchCreativeQuestions).mockResolvedValueOnce({
      questions: [
        {
          id: "q-audience",
          question: "这个视频最先要说服谁？",
          options: [
            { label: "附近潜在顾客", value: "local-customers" },
            { label: "已有粉丝", value: "existing-followers" },
          ],
          allowCustom: true,
          reason: "目标用户会影响开头和证明方式。",
        },
      ],
      assumptions: [],
    });

    const user = userEvent.setup();
    renderPlanPage();

    await waitFor(() => {
      expect(screen.getByTestId("creative-question-modal")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /附近潜在顾客/ }));
    await user.click(screen.getByTestId("cq-next"));

    await waitFor(() => {
      expect(mocks.updateBrief).toHaveBeenCalledWith({
        audience: "附近潜在顾客",
      });
      expect(mocks.handleGenerate).toHaveBeenCalledWith({
        audience: "附近潜在顾客",
      });
    });
  });

  it("allows manual route edits on the selected scene without exposing schema names", async () => {
    const user = userEvent.setup();
    renderPlanPage();

    const routeSelect = await screen.findByTestId("plan-route-select");
    expect(routeSelect).not.toHaveTextContent(/SceneGenerationPlan|seedance|remotion/i);

    await user.selectOptions(routeSelect, "aigc");
    await user.click(screen.getByTestId("plan-save-scene"));

    expect(mocks.updateScene).toHaveBeenCalledWith(
      "scene-1",
      expect.objectContaining({
        gapHandledBy: "aigc",
      }),
    );
    expect(mocks.regenerateScene).not.toHaveBeenCalled();
  });
});
