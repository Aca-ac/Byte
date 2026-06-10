import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ProjectRecord } from "@bod/shared";
import { I18nProvider } from "../src/contexts/I18nContext";
import { ProjectProvider } from "../src/contexts/ProjectContext";
import { ProjectsPage } from "../src/pages/ProjectsPage";

vi.mock("../src/api/client", () => ({
  fetchUserProjects: vi.fn(),
  saveUserProject: vi.fn(),
  deleteUserProject: vi.fn(),
}));

import {
  fetchUserProjects,
  saveUserProject,
} from "../src/api/client";

const cloudProject: ProjectRecord = {
  id: "project-cloud-1",
  name: "Cloud Project",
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

function renderProjectsPage() {
  return render(
    <MemoryRouter initialEntries={["/projects"]}>
      <I18nProvider>
        <ProjectProvider>
          <Routes>
            <Route path="/projects" element={<ProjectsPage />} />
            <Route
              path="/projects/:id/upload"
              element={<div data-testid="upload-route" />}
            />
          </Routes>
        </ProjectProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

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
  vi.clearAllMocks();
});

describe("Projects page username namespace", () => {
  it("asks for a username before loading cloud projects", () => {
    renderProjectsPage();

    expect(
      screen.getByRole("heading", { name: /让我们先认识一下你/ }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("project-identity-input")).toBeInTheDocument();
    expect(fetchUserProjects).not.toHaveBeenCalled();
  });

  it("loads projects for the selected username and remembers it", async () => {
    vi.mocked(fetchUserProjects).mockResolvedValue({
      username: "Vincent",
      projects: [cloudProject],
    });

    const user = userEvent.setup();
    renderProjectsPage();

    await user.type(screen.getByTestId("project-identity-input"), "Vincent");
    await user.click(screen.getByRole("button", { name: /进入工作台/ }));

    await waitFor(() => {
      expect(fetchUserProjects).toHaveBeenCalledWith("Vincent");
    });
    expect(window.localStorage.getItem("bod-username")).toBe("Vincent");
    expect(screen.getByText("Cloud Project")).toBeInTheDocument();
  });

  it("saves a new project under the active username", async () => {
    vi.mocked(fetchUserProjects).mockResolvedValue({
      username: "Vincent",
      projects: [],
    });
    vi.mocked(saveUserProject).mockImplementation(async (username, project) => ({
      username,
      project,
    }));
    window.localStorage.setItem("bod-username", "Vincent");

    const user = userEvent.setup();
    renderProjectsPage();

    await waitFor(() => {
      expect(fetchUserProjects).toHaveBeenCalledWith("Vincent");
    });
    await user.click(screen.getByRole("button", { name: /新建项目/ }));

    await waitFor(() => {
      expect(saveUserProject).toHaveBeenCalledWith(
        "Vincent",
        expect.objectContaining({
          name: "新建项目",
          status: "draft",
          videoJobs: [],
        }),
        { create: true },
      );
    });
  });
});
