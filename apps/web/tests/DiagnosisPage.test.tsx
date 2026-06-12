import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type {
  GeneratedTimeline,
  MaterialAsset,
  MaterialDiagnosis,
} from "@bod/shared";
import { I18nProvider } from "../src/contexts/I18nContext";
import { DiagnosisPage } from "../src/pages/DiagnosisPage";

const mocks = vi.hoisted(() => ({
  setActiveProjectId: vi.fn(),
  updateProject: vi.fn(),
  updateProjectStatus: vi.fn(),
}));

const activeTimeline: GeneratedTimeline = {
  id: "timeline-1",
  title: "校园夜市方案",
  totalDurationSeconds: 16,
  scenes: [
    {
      id: "scene-1",
      startSeconds: 0,
      durationSeconds: 6,
      title: "入口钩子",
      script: "学校旁边这条夜市，最像放学后的家。",
      visualDirection: "入口门头加轻微推进，叠加地点标题条。",
      sourceSlotIds: ["slot-1"],
      materialAssetIds: ["asset-gate"],
      packaging: ["地点标题条"],
      gapHandledBy: "direct_asset",
    },
    {
      id: "scene-2",
      startSeconds: 6,
      durationSeconds: 10,
      title: "路线补全",
      script: "从旧操场拐出来，第一眼看到的是慢下来的样子。",
      visualDirection: "用入口图、地图感箭头和文字转场补路线。",
      sourceSlotIds: ["slot-2"],
      materialAssetIds: [],
      packaging: ["路线字幕"],
      gapHandledBy: "copywriting",
    },
  ],
  packagingSummary: ["地点标题条"],
  validationNotes: [],
};

const diagnosis: MaterialDiagnosis = {
  id: "diagnosis-1",
  storyboardId: "storyboard-1",
  coverageScore: 0.5,
  items: [
    {
      sceneId: "scene-1",
      status: "covered",
      impact: "门头素材可以直接支撑开场，保留地点识别和生活气。",
      recommendedActions: ["reuse"],
      materialAssetIds: ["asset-gate"],
    },
    {
      sceneId: "scene-2",
      status: "packaging",
      impact: "缺少行走视频，需要用入口图、地图箭头和字幕补足路线。",
      recommendedActions: ["packaging", "copywriting"],
      materialAssetIds: [],
    },
  ],
};

const materials: MaterialAsset[] = [
  {
    id: "asset-gate",
    type: "image",
    label: "校园夜市门头照片",
    description: "夜市入口门头",
    tags: ["入口", "夜市"],
    usableForSlotIds: ["slot-1"],
    strength: 0.9,
    filePath: "uploads/asset-gate.jpg",
  },
];

vi.mock("../src/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({
    activeTimeline,
    materialDiagnosis: diagnosis,
    displayMaterials: materials,
  }),
}));

vi.mock("../src/contexts/ProjectContext", () => ({
  useProject: () => ({
    setActiveProjectId: mocks.setActiveProjectId,
    updateProject: mocks.updateProject,
    updateProjectStatus: mocks.updateProjectStatus,
  }),
}));

function renderDiagnosisPage() {
  return render(
    <MemoryRouter initialEntries={["/projects/project-1/diagnosis"]}>
      <I18nProvider>
        <Routes>
          <Route path="/projects/:id/diagnosis" element={<DiagnosisPage />} />
          <Route path="/projects/:id/generate" element={<div data-testid="generate-route" />} />
          <Route path="/projects/:id/plan" element={<div data-testid="plan-route" />} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

describe("DiagnosisPage material diagnosis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders real material diagnosis impacts and matched assets", () => {
    renderDiagnosisPage();

    expect(screen.getByText("门头素材可以直接支撑开场，保留地点识别和生活气。")).toBeInTheDocument();
    expect(screen.getByText("缺少行走视频，需要用入口图、地图箭头和字幕补足路线。")).toBeInTheDocument();
    expect(screen.getByText("校园夜市门头照片")).toBeInTheDocument();
  });
});
