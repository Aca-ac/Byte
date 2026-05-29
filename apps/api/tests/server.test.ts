import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { createApp } from "../src/app";

// ---- helpers ---------------------------------------------------------------

function multipartPayload(
  fields: Record<string, string>,
  boundary = "----testboundary",
): { body: string; headers: Record<string, string> } {
  const parts: string[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      `--${boundary}`,
      `Content-Disposition: form-data; name="${name}"`,
      "",
      value,
    );
  }

  // file part
  parts.push(
    `--${boundary}`,
    `Content-Disposition: form-data; name="file"; filename="test.jpg"`,
    "Content-Type: image/jpeg",
    "",
    "fake-image-bytes",
  );
  parts.push(`--${boundary}--`);

  return {
    body: parts.join("\r\n") + "\r\n",
    headers: {
      "content-type": `multipart/form-data; boundary=${boundary}`,
    },
  };
}

const app = createApp({ aiProvider: "mock" });

function errorShape(code: string) {
  return { error: expect.any(String), code };
}

describe("HTTP API", () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    // Clean up test-created fake upload files (16-byte stubs from multipart mock)
    const { readdir, stat, unlink } = await import("node:fs/promises");
    const { join } = await import("node:path");
    try {
      const uploadDir = join(process.cwd(), "uploads");
      const files = await readdir(uploadDir);
      for (const file of files) {
        const fileStat = await stat(join(uploadDir, file));
        if (fileStat.size <= 20) {
          await unlink(join(uploadDir, file));
        }
      }
    } catch {
      // directory may not exist
    }
    await app.close();
  });

  // ---- health & templates -------------------------------------------------

  it("GET /health returns ok", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, provider: "mock" });
  });

  it("GET /api/templates returns >= 3 templates", async () => {
    const res = await app.inject({ method: "GET", url: "/api/templates" });
    expect(res.statusCode).toBe(200);
    expect(res.json().templates.length).toBeGreaterThanOrEqual(3);
  });

  // ---- analyze-sample happy path -----------------------------------------

  it("POST /api/analyze-sample with valid input returns a structure", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/analyze-sample",
      payload: {
        sampleName: "my-sample.mp4",
        templateId: "knowledge-explainer",
        durationSeconds: 45,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.templateId).toBe("knowledge-explainer");
    expect(body.slots.length).toBeGreaterThanOrEqual(3);
  });

  // ---- analyze-sample validation errors ----------------------------------

  it("POST /api/analyze-sample rejects missing templateId", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/analyze-sample",
      payload: { sampleName: "x" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/analyze-sample rejects invalid templateId", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/analyze-sample",
      payload: { sampleName: "x", templateId: "not-a-real-template" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/analyze-sample rejects empty body", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/analyze-sample",
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/analyze-sample rejects negative durationSeconds", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/analyze-sample",
      payload: {
        sampleName: "x",
        templateId: "local-life-record",
        durationSeconds: -5,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  // ---- generate happy path ------------------------------------------------

  it("POST /api/generate returns gapReport and timeline", async () => {
    const demoCase = demoCases[1];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
        options: { pacing: "fast", subtitleDensity: "low" },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.gapReport).toBeDefined();
    expect(body.timeline.scenes.length).toBeGreaterThan(2);
  });

  it("POST /api/generate works with minimal options (no options field)", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().timeline.totalDurationSeconds).toBeGreaterThan(20);
  });

  it("POST /api/generate works with empty materials array", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: [],
      },
    });
    expect(res.statusCode).toBe(200);
    // empty materials → every slot is a gap
    expect(res.json().gapReport.coverageScore).toBe(0);
  });

  // ---- generate validation errors ----------------------------------------

  it("POST /api/generate rejects missing structure", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: { brief: demoCase.brief },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/generate rejects missing brief", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: { structure: demoCase.structure },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/generate rejects invalid structure (too few slots)", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: { ...demoCase.structure, slots: [] },
        brief: demoCase.brief,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/generate rejects structure with invalid templateId", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: { ...demoCase.structure, templateId: "bogus" },
        brief: demoCase.brief,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/generate rejects brief with empty keyMessage (Zod catch)", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: demoCase.structure,
        brief: { ...demoCase.brief, keyMessage: "" },
      },
    });
    // Fastify JSON schema validates minLength on strings;
    // if it passes, Zod will catch the empty string in generatePlan
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(["VALIDATION_ERROR", "ZOD_VALIDATION_ERROR"]).toContain(body.code);
  });

  it("POST /api/generate silently strips unknown top-level fields (Fastify ajv default)", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        extraField: "not-allowed",
      },
    });
    // Fastify's default ajv removes additional properties rather than failing
    expect(res.statusCode).toBe(200);
  });

  // ---- streaming endpoint ---------------------------------------------------

  it("POST /api/generate/stream returns SSE events with mock provider", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/stream",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");

    const body = res.body;
    expect(body).toContain("data:");
    expect(body).toContain("gapReport");
    expect(body).toContain("scene");
    expect(body).toContain('"type":"done"');
  });

  it("POST /api/generate/stream validates request body", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/stream",
      payload: { structure: {}, brief: {} },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  // ---- upload endpoints ----------------------------------------------------

  it("POST /api/upload returns 400 when no file is attached", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/upload",
      headers: { "content-type": "multipart/form-data; boundary=abc" },
      payload: "--abc--",
    });
    // @fastify/multipart rejects empty or malformed multipart
    expect([400, 415]).toContain(res.statusCode);
  });

  it("POST /api/upload/batch returns empty assets for empty multipart", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/upload/batch",
      headers: { "content-type": "multipart/form-data; boundary=abc" },
      payload: "--abc--",
    });
    // should return empty results
    expect([200, 400]).toContain(res.statusCode);
  });

  // ---- upload validation --------------------------------------------------

  it("POST /api/upload rejects unsupported file type", async () => {
    const boundary = "----testboundary";
    const parts = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="file"; filename="test.pdf"`,
      "Content-Type: application/pdf",
      "",
      "fake-pdf-bytes",
      `--${boundary}--`,
    ];
    const res = await app.inject({
      method: "POST",
      url: "/api/upload",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: parts.join("\r\n") + "\r\n",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: expect.stringContaining("Unsupported"), code: "BAD_REQUEST" });
  });

  // ---- upload happy path --------------------------------------------------

  it("POST /api/upload accepts a JPEG file and returns material metadata", async () => {
    const { body, headers } = multipartPayload({});
    const res = await app.inject({
      method: "POST",
      url: "/api/upload",
      headers,
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.type).toBe("image");
    expect(data.label).toBe("test.jpg");
    expect(data.storedAs).toMatch(/\.jpg$/);
    expect(data.sizeBytes).toBeGreaterThan(0);
  });

  // ---- upload/batch -------------------------------------------------------

  it("POST /api/upload/batch accepts two valid files", async () => {
    const boundary = "----batchboundary";
    const parts = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="file"; filename="a.jpg"`,
      "Content-Type: image/jpeg",
      "",
      "aaa",
      `--${boundary}`,
      `Content-Disposition: form-data; name="file"; filename="b.png"`,
      "Content-Type: image/png",
      "",
      "bbb",
      `--${boundary}--`,
    ];
    const res = await app.inject({
      method: "POST",
      url: "/api/upload/batch",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: parts.join("\r\n") + "\r\n",
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.assets.length).toBe(2);
    expect(data.errors).toBeUndefined();
  });

  // ---- adjust -------------------------------------------------------------

  it("POST /api/generate/adjust returns timeline with adjustments applied", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/adjust",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
        adjustments: { hookStyle: "悬念式开场", endingExpression: "感动结尾" },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.timeline.scenes.length).toBeGreaterThan(2);
    expect(body.gapReport).toBeDefined();
    // hook scene should reflect the override
    const hookScene = body.timeline.scenes.find((s: { title: string }) => s.title === demoCase.structure.slots[0].role);
    expect(hookScene?.script).toBe("悬念式开场");
  });

  it("POST /api/generate/adjust applies packagingStyle to all scenes", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/adjust",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
        adjustments: { packagingStyle: "快速字幕" },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    for (const scene of body.timeline.scenes) {
      expect(scene.packaging).toEqual(["快速字幕"]);
    }
  });

  it("POST /api/generate/adjust rejects missing adjustments", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/adjust",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  it("POST /api/generate/adjust rejects invalid pacing value in adjustments", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/adjust",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        adjustments: { pacing: "extreme" },
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject(errorShape("VALIDATION_ERROR"));
  });

  // ---- generate/stream edge cases -----------------------------------------

  it("POST /api/generate/stream works with empty materials array", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/stream",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: [],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.body).toContain("gapReport");
  });

  it("POST /api/generate/stream includes done event as final chunk", async () => {
    const demoCase = demoCases[0];
    const res = await app.inject({
      method: "POST",
      url: "/api/generate/stream",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
      },
    });
    expect(res.statusCode).toBe(200);
    // "done" must be the last event type
    const chunks = res.body.split("\n").filter((l: string) => l.startsWith("data: "));
    const lastChunk = JSON.parse(chunks[chunks.length - 1].replace("data: ", ""));
    expect(lastChunk.type).toBe("done");
  });

  // ---- NOT_IMPLEMENTED ----------------------------------------------------

  it("POST /api/generate/stream returns 501 when provider lacks stream support", async () => {
    const noStreamApp = createApp({
      aiProvider: {
        name: "no-stream",
        async analyzeSample(_input) {
          // delegate to a real mock call would be complex; for this test the
          // route returns 501 before calling the provider, so this is unused
          throw new Error("unreachable");
        },
        async generatePlan(_input) {
          throw new Error("unreachable");
        },
      },
    });
    await noStreamApp.ready();

    const demoCase = demoCases[0];
    const res = await noStreamApp.inject({
      method: "POST",
      url: "/api/generate/stream",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
      },
    });
    expect(res.statusCode).toBe(501);
    expect(res.json()).toMatchObject({
      error: expect.stringContaining("not supported"),
      code: "NOT_IMPLEMENTED",
    });

    await noStreamApp.close();
  });

  it("POST /api/generate/adjust returns 501 when provider lacks adjust support", async () => {
    const noAdjustApp = createApp({
      aiProvider: {
        name: "no-adjust",
        async analyzeSample(_input) {
          throw new Error("unreachable");
        },
        async generatePlan(_input) {
          throw new Error("unreachable");
        },
      },
    });
    await noAdjustApp.ready();

    const demoCase = demoCases[0];
    const res = await noAdjustApp.inject({
      method: "POST",
      url: "/api/generate/adjust",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        adjustments: {},
      },
    });
    expect(res.statusCode).toBe(501);
    expect(res.json()).toMatchObject({
      error: expect.stringContaining("not supported"),
      code: "NOT_IMPLEMENTED",
    });

    await noAdjustApp.close();
  });

  // ---- batch all-rejected ------------------------------------------------

  it("POST /api/upload/batch returns 400 when all files are rejected", async () => {
    const boundary = "----rejectboundary";
    const parts = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="file"; filename="bad.pdf"`,
      "Content-Type: application/pdf",
      "",
      "pdf-data",
      `--${boundary}--`,
    ];
    const res = await app.inject({
      method: "POST",
      url: "/api/upload/batch",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: parts.join("\r\n") + "\r\n",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: expect.stringContaining("rejected"), code: "BAD_REQUEST" });
    expect(res.json().details).toBeDefined();
    expect(res.json().details.length).toBeGreaterThan(0);
  });

  // ---- error response consistency ----------------------------------------

  it("POST /api/generate/stream sends error event when provider throws mid-stream", async () => {
    const demoCase = demoCases[0];
    const throwingApp = createApp({
      aiProvider: {
        name: "throwing",
        async analyzeSample(_input) {
          throw new Error("unreachable");
        },
        async generatePlan(_input) {
          throw new Error("unreachable");
        },
        async *generatePlanStream(_input) {
          yield { type: "gapReport", payload: {} };
          throw new Error("mock stream failure");
        },
      },
    });
    await throwingApp.ready();

    const res = await throwingApp.inject({
      method: "POST",
      url: "/api/generate/stream",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
      },
    });
    expect(res.statusCode).toBe(200); // headers already sent
    expect(res.headers["content-type"]).toContain("text/event-stream");
    // must contain an error chunk and not hang
    expect(res.body).toContain('"type":"error"');
    expect(res.body).toContain("mock stream failure");

    await throwingApp.close();
  });

  it("all generate validation errors use structured error format", async () => {
    const demoCase = demoCases[0];

    // missing structure → Fastify schema validation
    const res = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: { brief: demoCase.brief },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body).toHaveProperty("error");
    expect(body).toHaveProperty("code");
  });

  it("analyze-sample returns structured error on invalid templateId", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/analyze-sample",
      payload: { sampleName: "test", templateId: "nonexistent" },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(body.details).toBeDefined();
  });
});
