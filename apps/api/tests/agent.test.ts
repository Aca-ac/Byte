import { describe, expect, it, vi } from "vitest";
import { runAgent } from "../src/services/agent";
import { createApp } from "../src/app";

describe("bounded experimental agent", () => {
  it("keeps the experimental route disabled by default", async () => {
    const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    try {
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/agent/run",
            payload: { objective: "查找" },
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });
  it("feeds validated observations back into the next model decision", async () => {
    const decide = vi
      .fn()
      .mockResolvedValueOnce({
        type: "tool",
        name: "search_knowledge_cases",
        arguments: { query: "hook" },
      })
      .mockResolvedValueOnce({ type: "finish", answer: "使用开头案例" });
    const execute = vi
      .fn()
      .mockResolvedValue({ name: "search_knowledge_cases", matches: [] });
    const result = await runAgent(
      { objective: "查找开头" },
      { decide, execute },
    );
    expect(result.status).toBe("completed");
    expect(decide.mock.calls[1][0].observations[0].result).toEqual({
      name: "search_knowledge_cases",
      matches: [],
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });
  it("rejects generation without explicit request opt-in and invalid model tool arguments", async () => {
    const execute = vi.fn();
    await expect(
      runAgent(
        { objective: "生成" },
        {
          decide: async () => ({
            type: "tool",
            name: "call_seedance",
            arguments: { prompt: "场景" },
          }),
          execute,
        },
      ),
    ).rejects.toThrow(/permission/i);
    await expect(
      runAgent(
        { objective: "探测" },
        {
          decide: async () => ({
            type: "tool",
            name: "get_video_metadata",
            arguments: { uploadedFileName: "../../secret" },
          }),
          execute,
        },
      ),
    ).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
  });
  it("stops a model that repeatedly requests tools", async () => {
    const execute = vi
      .fn()
      .mockResolvedValue({ name: "search_knowledge_cases", matches: [] });
    const result = await runAgent(
      { objective: "查找" },
      {
        decide: async () => ({
          type: "tool",
          name: "search_knowledge_cases",
          arguments: { query: "hook" },
        }),
        execute,
      },
    );
    expect(result.status).toBe("budget-exhausted");
    expect(execute).toHaveBeenCalledTimes(4);
  });
});
