import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ContentBrief, MaterialAsset, ViralStructure } from "@bod/shared";
import { demoCases } from "@bod/shared";
import { I18nProvider } from "../src/contexts/I18nContext";
import { BriefPage } from "../src/pages/BriefPage";

const mocks = vi.hoisted(() => ({
  completeBrief: vi.fn(),
  updateBrief: vi.fn(),
  handleMaterialUpload: vi.fn(),
  setActiveProjectId: vi.fn(),
  updateProject: vi.fn(),
  updateProjectStatus: vi.fn(),
}));

const demo = demoCases[0];
const brief: ContentBrief = {
  ...demo.brief,
  title: "把校园夜市拍出家乡烟火气",
  audience: "",
  goal: "",
  keyMessage: "夜市最动人的不是摊位多，而是放学后一起慢下来。",
  sourceText: "",
};
const materials: MaterialAsset[] = [];
const structure: ViralStructure = demo.structure;

vi.mock("../src/api/client", () => ({
  completeBrief: mocks.completeBrief,
}));

vi.mock("../src/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({
    brief,
    updateBrief: mocks.updateBrief,
    displayStructure: structure,
    displayMaterials: materials,
    handleMaterialUpload: mocks.handleMaterialUpload,
    materialsState: { status: "idle", errors: [] },
  }),
}));

vi.mock("../src/contexts/ProjectContext", () => ({
  useProject: () => ({
    setActiveProjectId: mocks.setActiveProjectId,
    updateProject: mocks.updateProject,
    updateProjectStatus: mocks.updateProjectStatus,
    activeProject: { id: "project-1", name: "Project" },
  }),
}));

import { completeBrief } from "../src/api/client";

function renderBriefPage() {
  return render(
    <MemoryRouter initialEntries={["/projects/project-1/brief"]}>
      <I18nProvider>
        <Routes>
          <Route path="/projects/:id/brief" element={<BriefPage />} />
          <Route path="/projects/:id/plan" element={<div data-testid="plan-route" />} />
          <Route path="/projects/:id/analyze" element={<div data-testid="analyze-route" />} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

describe("BriefPage AI completion and materials", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("AI-completes missing brief fields without overwriting user-filled fields", async () => {
    vi.mocked(completeBrief).mockResolvedValue({
      brief: {
        ...brief,
        audience: "喜欢生活记录和城市散步的大学生",
        goal: "让观众产生想去逛一次的兴趣",
        sourceText: "校园夜市、烤冷面、旧操场、下课人群、朋友同行",
      },
      assumptions: ["根据主题和参考结构补全"],
    });

    const user = userEvent.setup();
    renderBriefPage();

    await user.click(screen.getByTestId("brief-ai-complete"));

    await waitFor(() => {
      expect(mocks.completeBrief).toHaveBeenCalledWith({
        structure,
        brief,
        materials,
      });
      expect(mocks.updateBrief).toHaveBeenCalledWith({
        audience: "喜欢生活记录和城市散步的大学生",
        goal: "让观众产生想去逛一次的兴趣",
        sourceText: "校园夜市、烤冷面、旧操场、下课人群、朋友同行",
      });
    });
    expect(mocks.updateBrief).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.any(String) }),
    );
    expect(mocks.updateBrief).not.toHaveBeenCalledWith(
      expect.objectContaining({ keyMessage: expect.any(String) }),
    );
  });

  it("allows audio files in the material upload picker", () => {
    renderBriefPage();

    const input = document.querySelector(
      'input[type="file"][multiple]',
    ) as HTMLInputElement;

    expect(input).toHaveAttribute(
      "accept",
      expect.stringContaining("audio/*"),
    );
  });
});
