import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoCases } from "@bod/shared";
import { App } from "../src/App";

// Mock the API client
vi.mock("../src/api/client", () => ({
  generateTimeline: vi.fn(),
  generateTimelineStream: vi.fn(),
  uploadFile: vi.fn(),
  uploadFiles: vi.fn(),
  analyzeSample: vi.fn(),
  adjustTimeline: vi.fn(),
}));

import {
  generateTimeline,
  generateTimelineStream,
  uploadFile,
  uploadFiles,
  analyzeSample,
  adjustTimeline,
} from "../src/api/client";

const baseStructure = demoCases[0].structure;
const baseTimeline = demoCases[0].timeline;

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

describe("ByteDanceOneDragon H5 workflow", () => {
  it("renders the end-to-end structure transfer workspace", async () => {
    render(<App />);

    expect(
      screen.getByRole("heading", { name: /爆款结构迁移引擎/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /样例结构/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /素材缺口/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /时间线草案/ }),
    ).toBeInTheDocument();
  });

  it("updates the selected template and generation strategy", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );
    await user.click(screen.getByRole("button", { name: /高节奏版/ }));

    // Should show knowledge explainer structure in the structure panel
    expect(screen.getAllByText(/知识盲盒开场/).length).toBeGreaterThan(0);
    expect(screen.getByText(/高节奏版/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("renders the sample upload input", () => {
    render(<App />);
    const input = document.getElementById("sample-upload");
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", "video/*");
  });

  it("renders the material upload button", () => {
    render(<App />);
    expect(
      screen.getByRole("button", { name: /上传素材/ }),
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
        },
      ],
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /上传素材/ }));

    const file = new File(["test"], "test-image.jpg", { type: "image/jpeg" });
    const input = document.querySelector(
      'input[type="file"][multiple]',
    ) as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText(/test-image/)).toBeInTheDocument();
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
    });
    mockAnalyzeSample.mockResolvedValue(analyzedStructure);

    const user = userEvent.setup();
    render(<App />);

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = document.getElementById("sample-upload") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText(/样例结构已准备/)).toBeInTheDocument();
      expect(screen.getByText(/分析钩子/)).toBeInTheDocument();
      expect(screen.getByText(/分析得到的结构摘要/)).toBeInTheDocument();
    });
  });

  it("falls back to demo case when upload fails", async () => {
    const mockUploadFile = vi.mocked(uploadFile);
    mockUploadFile.mockRejectedValue(new Error("Network error"));

    const user = userEvent.setup();
    render(<App />);

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = document.getElementById("sample-upload") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(
        screen.getByText(/样例结构已准备（使用演示数据）/),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: /样例结构/ }),
      ).toBeInTheDocument();
    });
  });

  it("falls back to demo case when analyze fails", async () => {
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
    });
    mockAnalyzeSample.mockRejectedValue(new Error("Analysis error"));

    const user = userEvent.setup();
    render(<App />);

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = document.getElementById("sample-upload") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(
        screen.getByText(/样例结构已准备（使用演示数据）/),
      ).toBeInTheDocument();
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
    });
    mockAnalyzeSample.mockResolvedValue(analyzedStructure);

    const user = userEvent.setup();
    render(<App />);

    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = document.getElementById("sample-upload") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText(/分析钩子/)).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );

    // After switching template, should show knowledge explainer content
    expect(screen.getAllByText(/知识盲盒开场/).length).toBeGreaterThan(0);
    // Analyzed structure should no longer be visible
    expect(screen.queryByText(/分析钩子/)).not.toBeInTheDocument();
  });
});

describe("Streaming generation workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls streaming endpoint when generating timeline", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    mockStream.mockImplementation(async (_input, _handlers) => {
      // no-op
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /生成时间线/ }));

    await waitFor(() => {
      expect(mockStream).toHaveBeenCalledTimes(1);
    });
  });

  it("displays generated timeline from successful stream", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    mockStream.mockImplementation(async (_input, handlers) => {
      handlers.onGapReport?.({});
      handlers.onScene?.({});
      handlers.onTimeline?.(baseTimeline);
      handlers.onDone?.();
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /生成时间线/ }));

    await waitFor(() => {
      expect(screen.getByText(/时间线已准备/)).toBeInTheDocument();
    });
  });

  it("falls back to /api/generate when stream fails", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    const mockGenerate = vi.mocked(generateTimeline);

    mockStream.mockRejectedValue(new Error("Stream failed"));
    mockGenerate.mockResolvedValue({
      gapReport: {},
      timeline: baseTimeline,
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /生成时间线/ }));

    await waitFor(() => {
      expect(mockGenerate).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/时间线已准备/)).toBeInTheDocument();
    });
  });

  it("falls back to demo timeline when both endpoints fail", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    const mockGenerate = vi.mocked(generateTimeline);

    mockStream.mockRejectedValue(new Error("Stream failed"));
    mockGenerate.mockRejectedValue(new Error("Generate failed"));

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /生成时间线/ }));

    await waitFor(() => {
      expect(screen.getByText(/时间线已准备/)).toBeInTheDocument();
      expect(screen.getByText(/时间线草案/)).toBeInTheDocument();
    });
  });

  it("uses current structure and materials in request", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    mockStream.mockImplementation(async (_input, _handlers) => {
      // no-op
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /生成时间线/ }));

    await waitFor(() => {
      const callInput = mockStream.mock.calls[0][0];
      expect(callInput.structure.id).toBe(baseStructure.id);
      expect(callInput.materials.length).toBeGreaterThan(0);
    });
  });
});

describe("Editor timeline visualization", () => {
  it("renders scene cards from timeline", () => {
    render(<App />);

    // Should render timeline scenes
    expect(screen.getByText(/时间线草案/)).toBeInTheDocument();
    // First scene of demo case should be visible (may appear in multiple places)
    const firstScene = baseTimeline.scenes[0];
    expect(screen.getAllByText(firstScene.title).length).toBeGreaterThan(0);
  });

  it("renders mapping panel with source slots", () => {
    render(<App />);

    expect(screen.getByText(/迁移映射/)).toBeInTheDocument();
    // Should show mapping table header (may appear in multiple places)
    expect(screen.getAllByText(/源结构槽位/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/生成分镜/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/素材状态/).length).toBeGreaterThan(0);
  });

  it("allows clicking a scene to select it", async () => {
    const user = userEvent.setup();
    render(<App />);

    const firstScene = baseTimeline.scenes[0];
    // Find the timeline scene article (in TimelinePanel)
    const sceneCards = screen.getAllByText(firstScene.title);
    const sceneCard = sceneCards[0].closest("article");
    expect(sceneCard).toBeInTheDocument();

    await user.click(sceneCard!);

    // After click, the scene should be selected (aria-pressed=true)
    expect(sceneCard).toHaveAttribute("aria-pressed", "true");
  });

  it("shows gap badge on scenes with gaps", () => {
    render(<App />);

    // Check if any gap badges are rendered
    const gapScenes = baseTimeline.scenes.filter(
      (s) => s.gapHandledBy && s.gapHandledBy !== "direct_asset",
    );
    if (gapScenes.length > 0) {
      // Should have at least one gap-related text (may appear in multiple places)
      expect(screen.getAllByText(/素材缺口/).length).toBeGreaterThan(0);
    }
  });

  it("renders inspector shell with selected scene info", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Click first scene in timeline
    const firstScene = baseTimeline.scenes[0];
    const sceneCards = screen.getAllByText(firstScene.title);
    const sceneCard = sceneCards[0].closest("article");
    await user.click(sceneCard!);

    // Inspector should show scene details
    expect(screen.getByText(/场景检查器/)).toBeInTheDocument();
    expect(screen.getAllByText(firstScene.script).length).toBeGreaterThan(0);
  });
});

describe("Scene inspector and adjustments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates inspector content when selecting a different scene", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Click the second scene
    const secondScene = baseTimeline.scenes[1];
    const sceneCards = screen.getAllByText(secondScene.title);
    const sceneCard = sceneCards[0].closest("article");
    await user.click(sceneCard!);

    // Inspector should show the second scene's script
    expect(screen.getAllByText(secondScene.script).length).toBeGreaterThan(0);
  });

  it("renders adjustment controls with default values", () => {
    render(<App />);

    // Adjustment controls should be present
    expect(screen.getByText(/调整参数/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /平衡/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /标准/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /自然收尾/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /应用调整/ })).toBeInTheDocument();
  });

  it("calls adjustTimeline API with expected fields", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockResolvedValue({ timeline: baseTimeline });

    const user = userEvent.setup();
    render(<App />);

    // Change pacing to fast
    await user.click(screen.getByRole("button", { name: /快节奏/ }));
    // Change packaging style
    await user.click(screen.getByRole("button", { name: /强节奏/ }));
    // Change ending expression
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
    render(<App />);

    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    await waitFor(() => {
      expect(screen.getByText(/时间线已调整/)).toBeInTheDocument();
      // The adjusted scene title should appear in the timeline
      expect(screen.getAllByText(/新结尾分镜/).length).toBeGreaterThan(0);
    });
  });

  it("preserves previous timeline when adjustment fails", async () => {
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockRejectedValue(new Error("Adjust failed"));

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    await waitFor(() => {
      expect(screen.getByText(/已保留当前时间线/)).toBeInTheDocument();
    });

    // Original demo timeline should still be visible
    const firstScene = baseTimeline.scenes[0];
    expect(screen.getAllByText(firstScene.title).length).toBeGreaterThan(0);
  });
});

describe("Demo smoke coverage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows initial demo-ready status on load", () => {
    render(<App />);
    expect(screen.getByText(/使用内置 case，可直接演示完整迁移链路/)).toBeInTheDocument();
  });

  it("switches version label updates segmented control", async () => {
    const user = userEvent.setup();
    render(<App />);

    const fastBtn = screen.getByRole("button", { name: /高节奏版/ });
    await user.click(fastBtn);
    expect(fastBtn).toHaveAttribute("aria-pressed", "true");

    const balancedBtn = screen.getByRole("button", { name: /稳态展示版/ });
    expect(balancedBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("template switch updates status with template name", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );

    expect(screen.getByText(/已切换到「知识科普 \/ 职场技能」结构模板/)).toBeInTheDocument();
  });

  it("shows streaming status messages during generation", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    mockStream.mockImplementation(async (_input, handlers) => {
      handlers.onGapReport?.({});
      handlers.onScene?.({});
      handlers.onTimeline?.(baseTimeline);
      handlers.onDone?.();
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /生成时间线/ }));

    // Final status should be "时间线已准备"
    await waitFor(() => {
      expect(screen.getByText(/时间线已准备/)).toBeInTheDocument();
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
    render(<App />);

    await user.click(screen.getByRole("button", { name: /应用调整/ }));

    // Button should show adjusting state
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /调整中\.\.\./ })).toBeDisabled();
    });

    // Resolve to clean up
    resolveAdjust({ timeline: baseTimeline });
  });

  it("complete demo flow: template → generate → select → adjust", async () => {
    const mockStream = vi.mocked(generateTimelineStream);
    mockStream.mockImplementation(async (_input, handlers) => {
      handlers.onTimeline?.(baseTimeline);
      handlers.onDone?.();
    });
    const mockAdjust = vi.mocked(adjustTimeline);
    mockAdjust.mockResolvedValue({ timeline: baseTimeline });

    const user = userEvent.setup();
    render(<App />);

    // 1. Switch template
    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );
    expect(screen.getByText(/已切换到/)).toBeInTheDocument();

    // 2. Generate timeline
    await user.click(screen.getByRole("button", { name: /生成时间线/ }));
    await waitFor(() => {
      expect(screen.getByText(/时间线已准备/)).toBeInTheDocument();
    });

    // 3. Select a scene
    const firstScene = baseTimeline.scenes[0];
    const sceneCards = screen.getAllByText(firstScene.title);
    await user.click(sceneCards[0].closest("article")!);

    // Inspector should update
    expect(screen.getAllByText(firstScene.script).length).toBeGreaterThan(0);

    // 4. Adjust
    await user.click(screen.getByRole("button", { name: /应用调整/ }));
    await waitFor(() => {
      expect(mockAdjust).toHaveBeenCalledTimes(1);
    });
  });

  it("all panels render on initial load", () => {
    render(<App />);

    // Structure panel
    expect(screen.getByRole("heading", { name: /样例结构/ })).toBeInTheDocument();
    // Gap panel
    expect(screen.getByRole("heading", { name: /素材缺口/ })).toBeInTheDocument();
    // Timeline panel
    expect(screen.getByRole("heading", { name: /时间线草案/ })).toBeInTheDocument();
    // Mapping panel
    expect(screen.getByRole("heading", { name: /迁移映射/ })).toBeInTheDocument();
    // Inspector panel
    expect(screen.getByRole("heading", { name: /场景检查器/ })).toBeInTheDocument();
    // Material pool
    expect(screen.getByRole("button", { name: /上传素材/ })).toBeInTheDocument();
  });

  it("renders professional editor workbench landmarks", () => {
    render(<App />);

    expect(screen.getByText(/AI 创作控制台/)).toBeInTheDocument();
    expect(screen.getByText(/时间线工作区/)).toBeInTheDocument();
    expect(screen.getByText(/分镜映射/)).toBeInTheDocument();
    expect(screen.getByText(/属性检查器/)).toBeInTheDocument();
  });

  it("uses explicit mapping status labels instead of color-only state", () => {
    render(<App />);

    expect(screen.getAllByText(/Direct/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Packaging/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Copywriting/).length).toBeGreaterThan(0);
  });

  it("shows selected scene material assets and gap handling in inspector", async () => {
    const user = userEvent.setup();
    render(<App />);

    const firstScene = baseTimeline.scenes[0];
    await user.click(screen.getAllByText(firstScene.title)[0].closest("article")!);

    expect(screen.getByText(/素材资产/)).toBeInTheDocument();
    expect(screen.getAllByText(/夜市入口照片/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/缺口处理/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Direct/).length).toBeGreaterThan(0);
  });

  it("no claims of final rendered video or complete video understanding", () => {
    render(<App />);

    // Status and UI copy should not claim video rendering or complete understanding
    const body = document.body.textContent ?? "";
    expect(body).not.toMatch(/最终视频/);
    expect(body).not.toMatch(/视频导出/);
    expect(body).not.toMatch(/完整视频理解/);
    expect(body).not.toMatch(/真实成片/);
  });
});
