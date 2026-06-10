import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ProjectRecord } from "@bod/shared";
import { I18nProvider } from "../src/contexts/I18nContext";
import { ProjectProvider } from "../src/contexts/ProjectContext";
import { ProjectsPage } from "../src/pages/ProjectsPage";
import {
  deleteUserProject,
  fetchUserProjects,
  saveUserProject,
} from "../src/api/client";

vi.mock("../src/api/client", () => ({
  fetchUserProjects: vi.fn(),
  saveUserProject: vi.fn(),
  deleteUserProject: vi.fn(),
}));

function renderProjectsPage() {
  return render(
    <MemoryRouter initialEntries={["/projects"]}>
      <I18nProvider>
        <ProjectProvider>
          <Routes>
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:id/upload" element={<div data-testid="upload-route" />} />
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

const cloudProject: ProjectRecord = {
  id: "proj-cloud-1",
  name: "云端项目",
  status: "analyzed",
  templateId: "local-life-record",
  referenceVideo: {
    fileName: "sample.mp4",
    uploadedAt: "2026-06-09T00:00:00.000Z",
  },
  structure: null,
  brief: null,
  materials: [],
  gapReport: null,
  timeline: null,
  videoJobs: [],
  createdAt: "2026-06-09T00:00:00.000Z",
  updatedAt: "2026-06-09T00:00:00.000Z",
};

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(fetchUserProjects).mockResolvedValue({
    username: "Vincent",
    projects: [],
  });
  vi.mocked(saveUserProject).mockImplementation(async (username, project) => ({
    username,
    project,
  }));
  vi.mocked(deleteUserProject).mockResolvedValue({
    username: "Vincent",
    projectId: "proj-cloud-1",
    deleted: true,
  });
});

describe("Projects page", () => {
  it("shows identity gate before username is set", () => {
    renderProjectsPage();
    expect(screen.getByTestId("project-identity-gate")).toBeInTheDocument();
    expect(screen.getByTestId("project-identity-input")).toBeInTheDocument();
  });

  it("loads cloud projects after username is set", async () => {
    vi.mocked(fetchUserProjects).mockResolvedValueOnce({
      username: "Vincent",
      projects: [cloudProject],
    });

    const user = userEvent.setup();
    renderProjectsPage();

    await user.type(screen.getByTestId("project-identity-input"), "Vincent");
    await user.click(screen.getByRole("button", { name: /进入工作台/ }));

    await waitFor(() => {
      expect(screen.getByTestId("project-grid")).toBeInTheDocument();
    });
    expect(screen.getByText("云端项目")).toBeInTheDocument();
    expect(fetchUserProjects).toHaveBeenCalledWith("Vincent");
    expect(window.localStorage.getItem("bod-username")).toBe("Vincent");
  });

  it("saves a newly created project under the active username", async () => {
    const user = userEvent.setup();
    renderProjectsPage();

    await user.type(screen.getByTestId("project-identity-input"), "Vincent");
    await user.click(screen.getByRole("button", { name: /进入工作台/ }));

    await waitFor(() => {
      expect(screen.getByTestId("projects-empty")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /开始创作/ }));

    await waitFor(() => {
      expect(screen.getByTestId("upload-route")).toBeInTheDocument();
    });
    expect(saveUserProject).toHaveBeenCalledWith(
      "Vincent",
      expect.objectContaining({
        name: "新建项目",
        status: "draft",
      }),
      { create: true },
    );
  });

  it("uses username-scoped cached projects if cloud loading fails", async () => {
    window.localStorage.setItem("bod-username", "Vincent");
    window.localStorage.setItem(
      "bod-projects:Vincent",
      JSON.stringify([cloudProject]),
    );
    vi.mocked(fetchUserProjects).mockRejectedValueOnce(
      new Error("Project request failed"),
    );

    renderProjectsPage();

    await waitFor(() => {
      expect(screen.getByTestId("project-grid")).toBeInTheDocument();
    });
    expect(screen.getByText("云端项目")).toBeInTheDocument();
    expect(screen.queryByTestId("project-error")).not.toBeInTheDocument();
  });

  it("shows a read error when there is no cached project fallback", async () => {
    window.localStorage.setItem("bod-username", "Vincent");
    vi.mocked(fetchUserProjects).mockRejectedValueOnce(
      new Error("Project request failed"),
    );

    renderProjectsPage();

    await waitFor(() => {
      expect(screen.getByTestId("project-error")).toHaveTextContent(
        /项目读取失败: Project request failed/,
      );
    });
  });
});
