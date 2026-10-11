import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { providerRequestContext } from "../src/providers/requestContext";
import {
  listVideoJobs,
  resetVideoJobStore,
} from "../src/services/videoJobStore";

describe("nested agent video cancellation", () => {
  it("inherits cancellation across internal route injection and avoids a fallback render", async () => {
    resetVideoJobStore();
    const controller = new AbortController();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const app = createApp({
      seedanceProvider: {
        name: "cancellation-stub",
        createTask: async () => {
          const signal = providerRequestContext.getStore()!.signal;
          entered();
          await new Promise((_resolve, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason), {
              once: true,
            }),
          );
          throw new Error("unreachable");
        },
        pollTask: async () => {
          throw new Error("not submitted");
        },
      },
    });
    try {
      const pending = providerRequestContext.run(
        { signal: controller.signal },
        () =>
          app.inject({
            method: "POST",
            url: "/api/video/generate",
            payload: {
              sceneId: "agent",
              prompt: "测试画面",
              durationSeconds: 5,
            },
          }),
      );
      await started;
      controller.abort(new Error("agent budget exhausted"));
      const response = await pending;
      expect(response.statusCode).toBe(500);
      expect(response.json().error).toContain("agent budget exhausted");
      expect(listVideoJobs()).toHaveLength(0);
    } finally {
      await app.close();
      resetVideoJobStore();
    }
  });
});
