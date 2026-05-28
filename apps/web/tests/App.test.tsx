import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App";

// Mock the API client
vi.mock("../src/api/client", () => ({
  generateTimeline: vi.fn(),
  uploadFile: vi.fn(),
  uploadFiles: vi.fn(),
  analyzeSample: vi.fn(),
}));

import { uploadFile, uploadFiles, analyzeSample } from "../src/api/client";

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

    // Click the material upload button
    await user.click(screen.getByRole("button", { name: /上传素材/ }));

    // The file input is hidden; trigger change event directly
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

    mockAnalyzeSample.mockResolvedValue({
      id: "structure-analyzed",
      title: "分析得到的结构",
      templateId: "local-life-record",
      sourceVideoName: "sample.mp4",
      sampleSummary: "这是通过分析得到的结构摘要",
      durationSeconds: 30,
      slots: [
        {
          id: "slot-analyzed-1",
          phase: "hook",
          role: "分析钩子",
          beat: "分析得到的开场",
          targetDurationSeconds: 3,
          visualNeed: "分析画面",
          requiredAssetTypes: ["video"],
          packaging: ["标题"],
          confidence: 0.9,
        },
      ],
      pacing: {
        averageShotSeconds: 3,
        rhythmCurve: [
          { atSecond: 0, intensity: 0.8, note: "开场" },
          { atSecond: 15, intensity: 0.5, note: "中段" },
        ],
      },
      style: {
        toneKeywords: ["分析"],
        subtitleDensity: "medium",
        packagingTags: ["标签"],
      },
      explainabilityNotes: ["分析说明"],
    });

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
      // Should show fallback status, not an error
      expect(
        screen.getByText(/样例结构已准备（使用演示数据）/),
      ).toBeInTheDocument();
      // Demo structure heading should still be visible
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
    mockAnalyzeSample.mockResolvedValue({
      id: "structure-analyzed",
      title: "分析得到的结构",
      templateId: "local-life-record",
      sourceVideoName: "sample.mp4",
      sampleSummary: "这是通过分析得到的结构摘要",
      durationSeconds: 30,
      slots: [
        {
          id: "slot-analyzed-1",
          phase: "hook",
          role: "分析钩子",
          beat: "分析得到的开场",
          targetDurationSeconds: 3,
          visualNeed: "分析画面",
          requiredAssetTypes: ["video"],
          packaging: ["标题"],
          confidence: 0.9,
        },
      ],
      pacing: {
        averageShotSeconds: 3,
        rhythmCurve: [
          { atSecond: 0, intensity: 0.8, note: "开场" },
          { atSecond: 15, intensity: 0.5, note: "中段" },
        ],
      },
      style: {
        toneKeywords: ["分析"],
        subtitleDensity: "medium",
        packagingTags: ["标签"],
      },
      explainabilityNotes: ["分析说明"],
    });

    const user = userEvent.setup();
    render(<App />);

    // Upload sample to get analyzed structure
    const file = new File(["video"], "sample.mp4", { type: "video/mp4" });
    const input = document.getElementById("sample-upload") as HTMLInputElement;
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText(/分析钩子/)).toBeInTheDocument();
    });

    // Switch template — should reset to demo data
    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );

    // Should show knowledge explainer demo structure, not analyzed structure
    expect(screen.getByText(/知识盲盒开场/)).toBeInTheDocument();
    expect(screen.queryByText(/分析钩子/)).not.toBeInTheDocument();
  });
});
