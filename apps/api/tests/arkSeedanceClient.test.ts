import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildArkSeedancePrompt,
  createArkSeedanceTask,
  mapArkSeedanceStatus,
  toSeedanceTaskStatus,
} from "../src/providers/arkSeedanceClient";

describe("arkSeedanceClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds official CLI-style prompt text", () => {
    const text = buildArkSeedancePrompt("无人机穿越奇观", {
      durationSeconds: 5,
      ratio: "16:9",
      cameraFixed: false,
      watermark: true,
    });

    expect(text).toContain("无人机穿越奇观");
    expect(text).toContain("--duration 5");
    expect(text).toContain("--camerafixed false");
    expect(text).toContain("--watermark true");
    expect(text).toContain("--ratio 16:9");
  });

  it("posts Ark contents generation tasks with text and image content", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "cgt-test", status: "queued" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createArkSeedanceTask(
      {
        baseUrl: "https://ark.cn-beijing.volces.com/api/v3/",
        apiKey: "ark-test-key",
        timeoutMs: 1_000,
        maxRetries: 0,
      },
      "doubao-seedance-1-5-pro-251215",
      [
        { type: "text", text: "Drone shot --duration 5" },
        {
          type: "image_url",
          image_url: { url: "https://example.com/frame.png" },
        },
      ],
    );

    expect(result.id).toBe("cgt-test");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "content-type": "application/json",
          authorization: "Bearer ark-test-key",
        }),
      }),
    );
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({
      model: "doubao-seedance-1-5-pro-251215",
      content: [
        { type: "text", text: "Drone shot --duration 5" },
        {
          type: "image_url",
          image_url: { url: "https://example.com/frame.png" },
        },
      ],
    });
  });

  it("maps Ark task statuses", () => {
    expect(mapArkSeedanceStatus("pending")).toBe("queued");
    expect(mapArkSeedanceStatus("processing")).toBe("running");
    expect(mapArkSeedanceStatus("succeeded")).toBe("succeeded");
    expect(mapArkSeedanceStatus("failed")).toBe("failed");
  });

  it("extracts video_url from query response", () => {
    const status = toSeedanceTaskStatus({
      id: "cgt-test",
      status: "succeeded",
      content: { video_url: "https://example.com/out.mp4" },
      created_at: 1_751_199_308,
      updated_at: 1_751_199_347,
    });

    expect(status.taskId).toBe("cgt-test");
    expect(status.status).toBe("succeeded");
    expect(status.resultUrl).toBe("https://example.com/out.mp4");
  });
});
