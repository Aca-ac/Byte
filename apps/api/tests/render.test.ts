import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@bod/renderer", () => ({
  renderTimeline: vi.fn(),
}));

import { renderTimeline } from "@bod/renderer";
import { demoCases } from "@bod/shared";
import { createApp } from "../src/app";

const app = createApp({ aiProvider: "mock" });

function errorShape(code: string) {
  return { error: expect.any(String), code };
}

describe("POST /api/render/stream", () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("returns SSE with progress and done events", async () => {
    const mockRenderTimeline = renderTimeline as ReturnType<typeof vi.fn>;
    mockRenderTimeline.mockImplementationOnce(
      async (opts: {
        timeline: unknown;
        outputPath: string;
        onProgress: (p: number) => void;
      }) => {
        opts.onProgress(50);
        opts.onProgress(100);
        return { outputPath: opts.outputPath, durationSeconds: 30 };
      },
    );

    const res = await app.inject({
      method: "POST",
      url: "/api/render/stream",
      payload: { timeline: demoCases[0].timeline },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");

    const body = res.body;
    expect(body).toContain("data:");
    expect(body).toContain('"type":"start"');
    expect(body).toContain('"type":"progress"');
    expect(body).toContain('"type":"done"');
  });

  it("returns 400 for invalid timeline (missing scenes)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/render/stream",
      payload: { timeline: { id: "x", title: "x", totalDurationSeconds: 10, scenes: [] } },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("returns 400 for missing timeline field", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/render/stream",
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("returns error SSE event when rendering fails", async () => {
    const mockRenderTimeline = renderTimeline as ReturnType<typeof vi.fn>;
    mockRenderTimeline.mockRejectedValueOnce(new Error("Chrome not found"));

    const res = await app.inject({
      method: "POST",
      url: "/api/render/stream",
      payload: { timeline: demoCases[0].timeline },
    });

    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('"type":"error"');
    expect(res.body).toContain("Chrome not found");
  });
});
