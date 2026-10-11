import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { renderQueue } from "../src/services/workQueue";
import {
  listVideoJobs,
  resetVideoJobStore,
} from "../src/services/videoJobStore";

describe("route admission under rendering saturation", () => {
  it("returns 503 before creating a generation or rendering job", async () => {
    resetVideoJobStore();
    const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const occupied: Promise<void>[] = [];
    while (renderQueue.hasCapacity())
      occupied.push(renderQueue.run(() => gate));
    try {
      for (const url of ["/api/video/generate", "/api/video/render"]) {
        const response = await app.inject({
          method: "POST",
          url,
          payload: { sceneId: "scene", prompt: "测试画面", durationSeconds: 5 },
        });
        expect(response.statusCode).toBe(503);
      }
      expect(listVideoJobs()).toHaveLength(0);
    } finally {
      release();
      await Promise.all(occupied);
      await app.close();
      resetVideoJobStore();
    }
  });
});
