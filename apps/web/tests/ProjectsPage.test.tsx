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
  fetchSession,
  fetchUserProjects,
  loginSession,
  logoutSession,
  saveUserProject,
} from "../src/api/client";

vi.mock("../src/api/client", () => ({
  fetchSession: vi.fn(),
  loginSession: vi.fn(),
  logoutSession: vi.fn(),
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
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(fetchSession).mockResolvedValue({ protected: false, username: null });
  vi.mocked(loginSession).mockImplementation(async (username) => ({ protected: false, username }));
  vi.mocked(logoutSession).mockResolvedValue();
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

  it("requires a server-verified credential in protected mode", async () => {
    vi.mocked(fetchSession).mockResolvedValueOnce({ protected: true, username: null });
    vi.mocked(loginSession).mockResolvedValueOnce({ protected: true, username: "Vincent" });
    const user = userEvent.setup();
    renderProjectsPage();
    await user.type(screen.getByTestId("project-identity-input"), "Vincent");
    expect(screen.getByTestId("project-credential-input")).toBeInTheDocument();
    const credential = "a".repeat(64);
    await user.type(screen.getByTestId("project-credential-input"), credential);
    await user.click(screen.getByRole("button", { name: /进入工作台/ }));
    await waitFor(() => expect(screen.getByTestId("projects-empty")).toBeInTheDocument());
    expect(loginSession).toHaveBeenCalledWith("Vincent", credential);
  });

  it("does not reuse legacy shared project cache after protected login", async () => {
    window.localStorage.setItem("bod-projects", JSON.stringify([cloudProject]));
    vi.mocked(fetchSession).mockResolvedValueOnce({ protected: true, username: null });
    vi.mocked(loginSession).mockResolvedValueOnce({ protected: true, username: "Vincent" });
    vi.mocked(fetchUserProjects).mockRejectedValueOnce(new Error("temporarily offline"));
    const user = userEvent.setup();
    renderProjectsPage();
    await user.type(screen.getByTestId("project-identity-input"), "Vincent");
    await user.type(screen.getByTestId("project-credential-input"), "a".repeat(64));
    await user.click(screen.getByRole("button", { name: /进入工作台/ }));
    await waitFor(() => expect(screen.getByTestId("projects-empty")).toBeInTheDocument());
    expect(screen.queryByText("云端项目")).not.toBeInTheDocument();
  });

  it("waits for server session verification before showing a cached owner workspace", async () => {
    window.localStorage.setItem("bod-username", "Alice");
    const session = new Promise<{ protected: boolean; username: string | null }>(() => undefined);
    vi.mocked(fetchSession).mockReturnValueOnce(session);
    vi.mocked(fetchUserProjects).mockResolvedValueOnce({
      username: "Alice",
      projects: [cloudProject],
    });
    renderProjectsPage();
    expect(screen.getByTestId("project-identity-gate")).toBeInTheDocument();
    expect(screen.queryByText("云端项目")).not.toBeInTheDocument();
    expect(fetchUserProjects).not.toHaveBeenCalled();
  });

  it("clears a cached username when the server session cannot be verified", async () => {
    window.localStorage.setItem("bod-username", "Alice");
    window.localStorage.setItem("bod-projects:Alice", JSON.stringify([cloudProject]));
    vi.mocked(fetchSession).mockRejectedValueOnce(new Error("offline"));
    renderProjectsPage();
    await waitFor(() => {
      expect(screen.getByTestId("project-identity-gate")).toBeInTheDocument();
    });
    expect(screen.queryByText("云端项目")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("bod-username")).toBeNull();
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
