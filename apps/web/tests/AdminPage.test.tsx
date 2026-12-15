import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { ThemeProvider } from "../src/contexts/ThemeContext";
import { I18nProvider } from "../src/contexts/I18nContext";
import { ProjectProvider } from "../src/contexts/ProjectContext";
import { WorkspaceProvider } from "../src/contexts/WorkspaceContext";

function renderApp(initialPath = "/admin") {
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

// Mock the API client
vi.mock("../src/api/client", () => ({
  fetchSession: vi.fn().mockResolvedValue({ protected: false, username: null }),
  loginSession: vi.fn(),
  logoutSession: vi.fn(),
  generateTimeline: vi.fn(),
  generateTimelineStream: vi.fn(),
  fetchCreativeQuestions: vi.fn(),
  createStoryboardDraft: vi.fn(),
  createMaterialDiagnosis: vi.fn(),
  createExecutablePlan: vi.fn(),
  regenerateCreativeScene: vi.fn(),
  uploadFile: vi.fn(),
  uploadFiles: vi.fn(),
  analyzeSample: vi.fn(),
  adjustTimeline: vi.fn(),
  fetchAdminConfig: vi.fn(),
  updateMiMoConfig: vi.fn(),
  updateDeepSeekConfig: vi.fn(),
  updateSeedanceConfig: vi.fn(),
  updatePublicBaseUrl: vi.fn(),
  testConnection: vi.fn(),
  fetchAdminPrompts: vi.fn(),
  fetchAdminPrompt: vi.fn(),
  createAdminPromptVersion: vi.fn(),
  activateAdminPromptVersion: vi.fn(),
  rollbackAdminPrompt: vi.fn(),
  fetchUserProjects: vi.fn(),
  saveUserProject: vi.fn(),
  deleteUserProject: vi.fn(),
  createVideoJob: vi.fn(),
  fetchVideoJob: vi.fn(),
  videoJobDownloadUrl: vi.fn((jobId: string) => `/api/video/jobs/${jobId}/download`),
}));

import {
  fetchAdminConfig,
  fetchAdminPrompts,
  createAdminPromptVersion,
  activateAdminPromptVersion,
  rollbackAdminPrompt,
  updateMiMoConfig,
  updatePublicBaseUrl,
  testConnection,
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

const mockConfig = {
  mimo: {
    baseUrl: "https://api.volcengine.com/v1",
    apiKey: "abcd****efgh",
    model: "mimo-v1",
    fps: 30,
    mediaResolution: "1080p",
  },
  deepseek: {
    baseUrl: "https://api.deepseek.com/v1",
    apiKey: "xyzw****mnop",
    model: "deepseek-chat",
  },
  seedance: {
    baseUrl: "https://api.volcengine.com/v1",
    apiKey: "seed****1234",
    model: "seedance-v1",
    duration: 10,
    ratio: "16:9",
    cameraFixed: false,
    watermark: true,
    quality: "high" as const,
  },
  publicBaseUrl: "https://vincentt.xyz",
};

const mockPromptTemplate = {
  id: "deepseek-plan-transfer",
  name: "DeepSeek transfer planning",
  provider: "deepseek" as const,
  step: "planTransfer",
  inputSchema: "TransferPlanningInputSchema",
  outputSchema: "TransferPlanningOutputSchema",
  activeVersion: "v1",
  createdAt: "2026-06-10T12:00:00.000Z",
  updatedAt: "2026-06-10T12:00:00.000Z",
  versions: [
    {
      version: "v1",
      status: "active" as const,
      isActive: true,
      systemPrompt: "Return strict JSON only.",
      userPromptTemplate: "Input: {{inputJson}}",
      changelog: "Default prompt",
      createdAt: "2026-06-10T12:00:00.000Z",
      updatedAt: "2026-06-10T12:00:00.000Z",
    },
  ],
};

beforeEach(() => {
  window.sessionStorage.clear();
  vi.clearAllMocks();
  vi.mocked(fetchAdminPrompts).mockResolvedValue({
    templates: [mockPromptTemplate],
  });
});

describe("Admin page — token gate", () => {
  it("shows token gate on initial load", () => {
    renderApp();
    expect(screen.getByTestId("admin-token-gate")).toBeInTheDocument();
    expect(screen.getByTestId("admin-token-input")).toBeInTheDocument();
    expect(screen.getByTestId("admin-unlock-btn")).toBeInTheDocument();
  });

  it("does not request /api/admin/config without token", () => {
    renderApp();
    expect(fetchAdminConfig).not.toHaveBeenCalled();
  });

  it("does not request config when unlock clicked with empty input", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByTestId("admin-unlock-btn"));
    expect(fetchAdminConfig).not.toHaveBeenCalled();
  });
});

describe("Admin page — unlock and config display", () => {
  it("fetches config with correct Authorization header on unlock", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("test-admin-token");
    });
  });

  it("displays provider cards after successful unlock", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => {
      expect(screen.getAllByText(/视频理解服务/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/文本推理服务/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/视频生成服务/).length).toBeGreaterThan(0);
      expect(screen.queryByText(/MiMo|DeepSeek|Seedance/i)).not.toBeInTheDocument();
    });
  });

  it("shows masked key values after unlock", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => {
      const maskedKeys = screen.getAllByTestId("admin-masked-key");
      expect(maskedKeys.length).toBe(3);
      expect(maskedKeys[0]).toHaveTextContent(/abcd\*\*\*\*efgh/);
      expect(maskedKeys[1]).toHaveTextContent(/xyzw\*\*\*\*mnop/);
      expect(maskedKeys[2]).toHaveTextContent(/seed\*\*\*\*1234/);
    });
  });

  it("shows error on invalid token", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockRejectedValue(new Error("Unauthorized"));

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "bad-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("admin-token-error")).toBeInTheDocument();
    });
  });
});

describe("Admin page — save provider config", () => {
  async function unlockAdmin() {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);
    const user = userEvent.setup();
    renderApp();
    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));
    await waitFor(() => {
      expect(screen.getByText(/视频理解服务/)).toBeInTheDocument();
    });
    return user;
  }

  it("sends user-entered API key, not masked key, on save", async () => {
    const mockUpdate = vi.mocked(updateMiMoConfig);
    mockUpdate.mockResolvedValue({
      ...mockConfig.mimo,
      apiKey: "new****key",
    });

    const user = await unlockAdmin();

    // Type a new API key
    const keyInput = screen.getByTestId("admin-key-input-mimo");
    await user.type(keyInput, "new-full-api-key-12345");

    // Click save
    await user.click(screen.getByTestId("admin-save-mimo"));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        "test-admin-token",
        expect.objectContaining({
          apiKey: "new-full-api-key-12345",
        }),
      );
    });
  });

  it("does not send masked key when user has not entered new key", async () => {
    const mockUpdate = vi.mocked(updateMiMoConfig);
    mockUpdate.mockResolvedValue({
      ...mockConfig.mimo,
      apiKey: "abcd****efgh",
    });

    const user = await unlockAdmin();

    // Click save without entering a new key
    await user.click(screen.getByTestId("admin-save-mimo"));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        "test-admin-token",
        expect.not.objectContaining({
          apiKey: expect.any(String),
        }),
      );
    });
  });

  it("shows success state after save", async () => {
    const mockUpdate = vi.mocked(updateMiMoConfig);
    mockUpdate.mockResolvedValue({
      ...mockConfig.mimo,
      apiKey: "abcd****efgh",
    });

    const user = await unlockAdmin();
    await user.click(screen.getByTestId("admin-save-mimo"));

    await waitFor(() => {
      expect(screen.getByText(/配置已保存/)).toBeInTheDocument();
    });
  });

  it("saves the public base URL separately from provider keys", async () => {
    const mockUpdate = vi.mocked(updatePublicBaseUrl);
    mockUpdate.mockResolvedValue({
      publicBaseUrl: "https://cdn.example.com",
    });

    const user = await unlockAdmin();

    const input = screen.getByDisplayValue("https://vincentt.xyz");
    await user.clear(input);
    await user.type(input, "https://cdn.example.com/");
    await user.click(screen.getByTestId("admin-public-base-url-save"));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        "test-admin-token",
        "https://cdn.example.com/",
      );
    });
  });
});

describe("Admin page — test connection", () => {
  async function unlockAdmin() {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);
    const user = userEvent.setup();
    renderApp();
    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));
    await waitFor(() => {
      expect(screen.getByText(/视频理解服务/)).toBeInTheDocument();
    });
    return user;
  }

  it("calls test-connection with correct provider", async () => {
    const mockTest = vi.mocked(testConnection);
    mockTest.mockResolvedValue({
      mimo: { ok: true, message: "MiMo connection successful" },
    });

    const user = await unlockAdmin();
    await user.click(screen.getByTestId("admin-test-mimo"));

    await waitFor(() => {
      expect(mockTest).toHaveBeenCalledWith("test-admin-token", "mimo");
    });
  });

  it("displays connection success result", async () => {
    const mockTest = vi.mocked(testConnection);
    mockTest.mockResolvedValue({
      mimo: { ok: true, message: "MiMo connection successful" },
    });

    const user = await unlockAdmin();
    await user.click(screen.getByTestId("admin-test-mimo"));

    await waitFor(() => {
      const result = screen.getByTestId("admin-test-result");
      expect(result).toHaveTextContent(/视频理解服务 connection successful/);
      expect(result).not.toHaveTextContent(/MiMo|DeepSeek|Seedance/i);
      expect(result).toHaveClass("admin-test-result--ok");
    });
  });

  it("displays connection failure result", async () => {
    const mockTest = vi.mocked(testConnection);
    mockTest.mockResolvedValue({
      deepseek: { ok: false, message: "DeepSeek authentication failed" },
    });

    const user = await unlockAdmin();
    await user.click(screen.getByTestId("admin-test-deepseek"));

    await waitFor(() => {
      const result = screen.getByTestId("admin-test-result");
      expect(result).toHaveTextContent(/文本推理服务 authentication failed/);
      expect(result).not.toHaveTextContent(/MiMo|DeepSeek|Seedance/i);
      expect(result).toHaveClass("admin-test-result--fail");
    });
  });
});

describe("Admin page — prompt templates", () => {
  it("loads prompt templates after unlock", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => {
      expect(fetchAdminPrompts).toHaveBeenCalledWith("test-admin-token");
      const section = screen.getByTestId("admin-prompt-section");
      expect(section).toBeInTheDocument();
      expect(section).toHaveTextContent(/文本推理服务 transfer planning/);
      expect(section).not.toHaveTextContent(/MiMo|DeepSeek|Seedance/i);
      expect(section).toHaveTextContent(/v1/);
    });
  });

  it("creates a new prompt version from the editor", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);
    vi.mocked(createAdminPromptVersion).mockResolvedValue({
      template: {
        ...mockPromptTemplate,
        activeVersion: "v2",
        versions: [
          { ...mockPromptTemplate.versions[0], status: "archived" as const, isActive: false },
          {
            ...mockPromptTemplate.versions[0],
            version: "v2",
            status: "active" as const,
            isActive: true,
            systemPrompt: "New system prompt",
            userPromptTemplate: "New user prompt {{inputJson}}",
            changelog: "Improve prompt",
          },
        ],
      },
    });

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => expect(screen.getByTestId("admin-prompt-section")).toBeInTheDocument());

    await user.clear(screen.getByTestId("admin-prompt-system"));
    await user.type(screen.getByTestId("admin-prompt-system"), "New system prompt");
    fireEvent.change(screen.getByTestId("admin-prompt-user"), {
      target: { value: "New user prompt {{inputJson}}" },
    });
    await user.type(screen.getByTestId("admin-prompt-changelog"), "Improve prompt");
    await user.click(screen.getByTestId("admin-prompt-save-version"));

    await waitFor(() => {
      expect(createAdminPromptVersion).toHaveBeenCalledWith(
        "test-admin-token",
        "deepseek-plan-transfer",
        {
          systemPrompt: "New system prompt",
          userPromptTemplate: "New user prompt {{inputJson}}",
          changelog: "Improve prompt",
        },
      );
      expect(screen.getAllByText(/v2/).length).toBeGreaterThan(0);
    });
  });

  it("can activate and rollback prompt versions", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);
    vi.mocked(fetchAdminPrompts).mockResolvedValue({
      templates: [
        {
          ...mockPromptTemplate,
          activeVersion: "v2",
          versions: [
            { ...mockPromptTemplate.versions[0], status: "archived" as const, isActive: false },
            { ...mockPromptTemplate.versions[0], version: "v2", status: "active" as const, isActive: true },
          ],
        },
      ],
    });
    vi.mocked(activateAdminPromptVersion).mockResolvedValue({
      template: {
        ...mockPromptTemplate,
        activeVersion: "v1",
        versions: [
          { ...mockPromptTemplate.versions[0], status: "active" as const, isActive: true },
          { ...mockPromptTemplate.versions[0], version: "v2", status: "archived" as const, isActive: false },
        ],
      },
    });
    vi.mocked(rollbackAdminPrompt).mockResolvedValue({ template: mockPromptTemplate });

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => expect(screen.getByTestId("admin-prompt-section")).toBeInTheDocument());
    await user.click(screen.getByTestId("admin-prompt-activate-v1"));
    await user.click(screen.getByTestId("admin-prompt-rollback"));

    expect(activateAdminPromptVersion).toHaveBeenCalledWith(
      "test-admin-token",
      "deepseek-plan-transfer",
      "v1",
    );
    expect(rollbackAdminPrompt).toHaveBeenCalledWith(
      "test-admin-token",
      "deepseek-plan-transfer",
    );
  });
});

describe("Admin page — security", () => {
  it("does not store model API keys in sessionStorage", async () => {
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);

    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByTestId("admin-token-input"), "test-admin-token");
    await user.click(screen.getByTestId("admin-unlock-btn"));

    await waitFor(() => {
      expect(screen.getByText(/视频理解服务/)).toBeInTheDocument();
    });

    // Check sessionStorage only has the admin token, not model keys
    const storedKeys = Object.keys(sessionStorage);
    expect(storedKeys).toContain("bod-admin-token");
    for (const key of storedKeys) {
      const value = sessionStorage.getItem(key) ?? "";
      expect(value).not.toContain("abcd");
      expect(value).not.toContain("efgh");
      expect(value).not.toContain("volcengine");
    }
  });

  it("restores admin token from sessionStorage on reload", () => {
    sessionStorage.setItem("bod-admin-token", "stored-token");
    const mockFetch = vi.mocked(fetchAdminConfig);
    mockFetch.mockResolvedValue(mockConfig);

    renderApp();

    // Token input should be pre-filled from sessionStorage
    expect(screen.getByTestId("admin-token-input")).toHaveValue("stored-token");
  });
});
