import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
  setMiMoConfig,
} from "../src/config/runtimeConfigStore";
import { createMiMoProvider } from "../src/providers/mimoProvider";

function mimoResponse(content: string): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
    }),
    {
      status: 200,
      headers: { "content-type": "application/json" },
    },
  );
}

describe("createMiMoProvider video understanding", () => {
  beforeEach(() => {
    resetRuntimeConfig();
    setMiMoConfig({
      baseUrl: "https://api.mimo.test/v1",
      apiKey: "test-mimo-key",
      model: "mimo-v2.5",
      fps: 2,
      mediaResolution: "default",
    });
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    resetRuntimeConfig();
    await flushRuntimeConfigStore();
  });

  it("requests natural-language video understanding and normalizes narrative content", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        mimoResponse(
          "视频开头先出现夜市门头和排队人群，随后用移动镜头推进到摊位细节，最后以烟火气字幕收束。",
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createMiMoProvider().understandVideo({
      sampleName: "douyin.mp4",
      templateId: "local-life-record",
      videoUrl: "https://public.example.com/media/douyin.mp4",
      durationSeconds: 18,
    });

    expect(result.overallSummary).toContain("夜市门头");
    expect(result.scenes[0].description).toContain("夜市门头");

    const body = JSON.parse(
      fetchMock.mock.calls[0][1]?.body as string,
    ) as Record<string, unknown>;
    expect(body.response_format).toBeUndefined();
    expect(body.max_completion_tokens).toBe(2048);
    expect(body.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: "user",
          content: expect.arrayContaining([
            expect.objectContaining({
              type: "video_url",
              video_url: {
                url: "https://public.example.com/media/douyin.mp4",
              },
              fps: 2,
              media_resolution: "default",
            }),
            expect.objectContaining({
              type: "text",
              text: expect.stringContaining("请详细描述这段视频的内容"),
            }),
          ]),
        }),
      ]),
    );
  });

  it("rejects placeholder video understanding instead of claiming MiMo success", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(mimoResponse("{}")));

    await expect(
      createMiMoProvider().understandVideo({
        sampleName: "empty.mp4",
        templateId: "local-life-record",
        videoUrl: "https://public.example.com/media/empty.mp4",
        durationSeconds: 12,
      }),
    ).rejects.toThrow(/empty or unusable video description/i);
  });
});
