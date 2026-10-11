import { describe, expect, it, vi, beforeEach } from "vitest";

const mockBundle = vi.fn();
const mockSelectComposition = vi.fn();
const mockRenderMedia = vi.fn();

vi.mock("@remotion/bundler", () => ({
  bundle: (...args: unknown[]) => mockBundle(...args),
}));

vi.mock("@remotion/renderer", () => ({
  selectComposition: (...args: unknown[]) => mockSelectComposition(...args),
  renderMedia: (...args: unknown[]) => mockRenderMedia(...args),
}));

import { renderTimeline, clearRenderCache } from "../src/render";
import { demoCases } from "@bod/shared";

describe("renderTimeline", () => {
  it("propagates cancellation to an active Remotion render", async () => {
    const controller = new AbortController();
    mockBundle.mockResolvedValue("/fake/bundle");
    mockSelectComposition.mockResolvedValue({ durationInFrames: 300 });
    mockRenderMedia.mockImplementationOnce(
      (input: { cancelSignal: (callback: () => void) => void }) =>
        new Promise((_resolve, reject) => {
          input.cancelSignal(() => reject(new Error("render cancelled")));
          controller.abort(new Error("shutdown"));
        }),
    );
    await expect(
      renderTimeline({
        timeline: demoCases[0].timeline,
        outputPath: "/tmp/cancelled.mp4",
        signal: controller.signal,
      }),
    ).rejects.toThrow("render cancelled");
  });
  it("bundles once when renders start concurrently", async () => {
    mockBundle.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return "/fake/bundle";
    });
    mockSelectComposition.mockResolvedValue({ durationInFrames: 300 });
    mockRenderMedia.mockResolvedValue(undefined);
    await Promise.all(
      ["a", "b"].map((name) =>
        renderTimeline({
          timeline: demoCases[0].timeline,
          outputPath: `/tmp/${name}.mp4`,
        }),
      ),
    );
    expect(mockBundle).toHaveBeenCalledTimes(1);
  });

  beforeEach(async () => {
    await import("@remotion/renderer");
    vi.clearAllMocks();
    clearRenderCache();
  });

  it("calls bundle, selectComposition, and renderMedia with correct args", async () => {
    mockBundle.mockResolvedValueOnce("/fake/bundle");
    mockSelectComposition.mockResolvedValueOnce({ durationInFrames: 900 });
    mockRenderMedia.mockResolvedValueOnce(undefined);

    const timeline = demoCases[0].timeline;
    const onProgress = vi.fn();

    const result = await renderTimeline({
      timeline,
      outputPath: "/tmp/test.mp4",
      onProgress,
    });

    expect(mockBundle).toHaveBeenCalledTimes(1);
    expect(mockSelectComposition).toHaveBeenCalledWith({
      serveUrl: "/fake/bundle",
      id: "TimelineComposition",
      inputProps: { timeline, fps: 30 },
    });
    expect(mockRenderMedia).toHaveBeenCalledWith(
      expect.objectContaining({
        codec: "h264",
        outputLocation: "/tmp/test.mp4",
      }),
    );
    expect(result.outputPath).toBe("/tmp/test.mp4");
    expect(result.durationSeconds).toBe(30);
  });

  it("propagates progress callback", async () => {
    mockBundle.mockResolvedValueOnce("/fake/bundle");
    mockSelectComposition.mockResolvedValueOnce({ durationInFrames: 600 });

    let capturedOnProgress: ((p: { progress: number }) => void) | undefined;
    mockRenderMedia.mockImplementationOnce(
      async (opts: { onProgress?: (p: { progress: number }) => void }) => {
        capturedOnProgress = opts.onProgress;
      },
    );

    const onProgress = vi.fn();
    await renderTimeline({
      timeline: demoCases[0].timeline,
      outputPath: "/tmp/test.mp4",
      onProgress,
    });

    capturedOnProgress?.({ progress: 0.5 });
    expect(onProgress).toHaveBeenCalledWith(50);
  });

  it("reuses bundle cache across multiple calls", async () => {
    mockBundle.mockResolvedValue("/fake/bundle");
    mockSelectComposition.mockResolvedValue({ durationInFrames: 300 });
    mockRenderMedia.mockResolvedValue(undefined);

    await renderTimeline({
      timeline: demoCases[0].timeline,
      outputPath: "/tmp/a.mp4",
    });
    expect(mockBundle).toHaveBeenCalledTimes(1);

    await renderTimeline({
      timeline: demoCases[0].timeline,
      outputPath: "/tmp/b.mp4",
    });

    // Bundle was cached from first call, not called again
    expect(mockBundle).toHaveBeenCalledTimes(1);
  });
});
