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
}));

import {
  generateTimeline,
  generateTimelineStream,
  uploadFile,
  uploadFiles,
  analyzeSample,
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

    expect(screen.getByText(/知识盲盒开场/)).toBeInTheDocument();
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

    expect(screen.getByText(/知识盲盒开场/)).toBeInTheDocument();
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
      // Simulate a stream that does nothing (no chunks)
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
      // Demo timeline scenes should be visible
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
