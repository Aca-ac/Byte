import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { createApp } from "../src/app";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
} from "../src/config/runtimeConfigStore";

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
    expect(res.json()).toMatchObject({
      error: expect.stringContaining("Unsupported"),
      code: "BAD_REQUEST",
    });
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

  it("POST /api/upload accepts audio files and returns audio material metadata", async () => {
    const boundary = "----audioboundary";
    const parts = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="file"; filename="campus-ambience.mp3"`,
      "Content-Type: audio/mpeg",
      "",
      "fake-audio-bytes",
      `--${boundary}--`,
    ];
    const res = await app.inject({
      method: "POST",
      url: "/api/upload",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: parts.join("\r\n") + "\r\n",
    });

    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.type).toBe("audio");
    expect(data.label).toBe("campus-ambience.mp3");
    expect(data.mimeType).toBe("audio/mpeg");
    expect(data.tags).toEqual(expect.arrayContaining(["audio", "mp3"]));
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
    const hookScene = body.timeline.scenes.find(
      (s: { title: string }) => s.title === demoCase.structure.slots[0].role,
    );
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
    const chunks = res.body
      .split("\n")
      .filter((l: string) => l.startsWith("data: "));
    const lastChunk = JSON.parse(
      chunks[chunks.length - 1].replace("data: ", ""),
    );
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
    expect(res.json()).toMatchObject({
      error: expect.stringContaining("rejected"),
      code: "BAD_REQUEST",
    });
    expect(res.json().details).toBeDefined();
    expect(res.json().details.length).toBeGreaterThan(0);
  });

  // ---- upload response fields -------------------------------------------------

  it("POST /api/upload returns publicUrl and analysisStatus in response", async () => {
    const { body, headers } = multipartPayload({});
    const res = await app.inject({
      method: "POST",
      url: "/api/upload",
      headers,
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.publicUrl).toMatch(
      /^\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i,
    );
    expect(data.analysisStatus).toBe("pending");
  });

  it("POST /api/upload/batch returns publicUrl and analysisStatus for each asset", async () => {
    const boundary = "----batchfields";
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
      "bbbb",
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
    for (const asset of data.assets) {
      expect(asset.publicUrl).toMatch(/^\/media\//);
      expect(asset.analysisStatus).toBe("pending");
    }
  });

  // ---- media serving -----------------------------------------------------------

  it("GET /media/:filename serves an uploaded file with correct content type", async () => {
    // First upload a file
    const { body, headers } = multipartPayload({});
    const uploadRes = await app.inject({
      method: "POST",
      url: "/api/upload",
      headers,
      payload: body,
    });
    expect(uploadRes.statusCode).toBe(200);
    const uploaded = uploadRes.json();
    const storedName: string = uploaded.storedAs;

    // Then fetch it via the media route
    const mediaRes = await app.inject({
      method: "GET",
      url: `/media/${storedName}`,
    });
    expect(mediaRes.statusCode).toBe(200);
    expect(mediaRes.headers["content-type"]).toContain("image/jpeg");
    expect(mediaRes.headers["cache-control"]).toBe("private, no-store");
    expect(mediaRes.body).toBe("fake-image-bytes");
  });

  it("GET /media/:filename returns 404 for non-existent file", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/media/00000000-0000-0000-0000-000000000000.jpg",
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      error: expect.stringContaining("not found"),
      code: "NOT_FOUND",
    });
  });

  it("GET /media/:filename rejects path traversal attempts (normalized before routing)", async () => {
    // URL normalization collapses ../ sequences before they reach the route,
    // so a traversal attempt becomes a request to a different path entirely.
    // Fastify returns 404 for paths that don't match any route.
    const res = await app.inject({
      method: "GET",
      url: "/media/../../../etc/passwd",
    });
    // After normalization the path no longer matches /media/:filename,
    // so Fastify returns 404 (not found) rather than reaching our handler.
    expect(res.statusCode).toBe(404);
  });

  it("GET /media/:filename rejects names without UUID format", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/media/not-a-uuid.jpg",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe("BAD_REQUEST");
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

  // ── admin config ─────────────────────────────────────────────────────

  const ADMIN_HEADERS = {
    authorization: "Bearer demo-admin-token",
  };

  describe("Admin AI Config API", () => {
    const adminConfigDataDir = mkdtempSync(join(tmpdir(), "bod-admin-config-"));

    beforeAll(() => {
      process.env.RUNTIME_CONFIG_DATA_DIR = adminConfigDataDir;
      resetRuntimeConfig();
    });

    afterAll(async () => {
      resetRuntimeConfig();
      await flushRuntimeConfigStore();
      rmSync(adminConfigDataDir, { recursive: true, force: true });
      delete process.env.RUNTIME_CONFIG_DATA_DIR;
    });

    // ── auth guard ────────────────────────────────────────────────────

    it("GET /api/admin/config rejects request without Authorization header", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/admin/config",
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject(errorShape("UNAUTHORIZED"));
    });

    it("GET /api/admin/config rejects request with wrong token", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: { authorization: "Bearer wrong-token" },
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject(errorShape("UNAUTHORIZED"));
    });

    it("GET /api/admin/config accepts valid token", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: ADMIN_HEADERS,
      });
      expect(res.statusCode).toBe(200);
    });

    // ── get config (masked keys) ──────────────────────────────────────

    it("GET /api/admin/config returns all three provider configs", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: ADMIN_HEADERS,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveProperty("mimo");
      expect(body).toHaveProperty("deepseek");
      expect(body).toHaveProperty("seedance");
      expect(body).toHaveProperty("publicBaseUrl");
    });

    it("PUT /api/admin/config/public-base-url updates public base URL", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/public-base-url",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          publicBaseUrl: "https://vincentt.xyz/",
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().publicBaseUrl).toBe("https://vincentt.xyz");

      const getRes = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: ADMIN_HEADERS,
      });
      expect(getRes.json().publicBaseUrl).toBe("https://vincentt.xyz");
    });

    it("PUT /api/admin/config/public-base-url rejects invalid url", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/public-base-url",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          publicBaseUrl: "not-a-url",
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: "ZOD_VALIDATION_ERROR" });
    });

    it("GET /api/admin/config returns masked API keys", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: ADMIN_HEADERS,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      // Keys should contain asterisks after masking
      for (const key of [
        body.mimo.apiKey,
        body.deepseek.apiKey,
        body.seedance.apiKey,
      ]) {
        if (key.length > 0) {
          expect(key).toContain("****");
        }
      }
    });

    // ── put config ────────────────────────────────────────────────────

    it("PUT /api/admin/config/mimo updates MiMo config", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/mimo",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "https://test-mimo.example.com/v1",
          apiKey: "sk-test-mimo-key-12345678",
          model: "mimo-pro",
          fps: 24,
          mediaResolution: "4k",
        },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.apiKey).toContain("****");
      expect(body.baseUrl).toBe("https://test-mimo.example.com/v1");
      expect(body.model).toBe("mimo-pro");

      // Verify the update persists by reading config
      const getRes = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: ADMIN_HEADERS,
      });
      expect(getRes.json().mimo.model).toBe("mimo-pro");
    });

    it("PUT /api/admin/config/deepseek updates DeepSeek config", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/deepseek",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "https://test-deepseek.example.com/v1",
          apiKey: "sk-test-ds-key-87654321",
          model: "deepseek-reasoner",
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().model).toBe("deepseek-reasoner");

      const getRes = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: ADMIN_HEADERS,
      });
      expect(getRes.json().deepseek.model).toBe("deepseek-reasoner");
    });

    it("PUT /api/admin/config/seedance updates Seedance config", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/seedance",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "https://test-seedance.example.com/v1",
          apiKey: "sk-test-sd-key-11111111",
          model: "seedance-pro",
          duration: 12,
          ratio: "1:1",
          quality: "low",
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().duration).toBe(12);
    });

    it("PUT /api/admin/config/seedance rejects duration above model limit", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/seedance",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          duration: 13,
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe("ZOD_VALIDATION_ERROR");
    });

    it("PUT /api/admin/config/mimo rejects invalid url", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/mimo",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "not-a-url",
          apiKey: "sk-test-key",
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe("ZOD_VALIDATION_ERROR");
    });

    it("PUT /api/admin/config/mimo allows partial update without resending apiKey", async () => {
      await app.inject({
        method: "PUT",
        url: "/api/admin/config/mimo",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "https://example.com/v1",
          apiKey: "sk-test-mimo-partial-key",
          model: "mimo-v1",
          fps: 30,
          mediaResolution: "1080p",
        },
      });

      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/mimo",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "https://updated.example.com/v1",
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().baseUrl).toBe("https://updated.example.com/v1");
    });

    it("PUT /api/admin/config rejects request without auth", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/mimo",
        headers: {
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "https://example.com/v1",
          apiKey: "sk-test-key",
        },
      });
      expect(res.statusCode).toBe(401);
    });

    // ── test connection ───────────────────────────────────────────────

    it("POST /api/admin/config/test-connection requires auth", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/admin/config/test-connection",
        payload: { provider: "mimo" },
      });
      expect(res.statusCode).toBe(401);
    });

    it("POST /api/admin/config/test-connection returns result for unknown provider with empty key", async () => {
      resetRuntimeConfig();
      const res = await app.inject({
        method: "POST",
        url: "/api/admin/config/test-connection",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: { provider: "mimo" },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveProperty("mimo");
      // Without a real API key, the connection test should fail gracefully
      expect(body.mimo).toHaveProperty("ok");
      expect(body.mimo).toHaveProperty("message");
    });

    it("POST /api/admin/config/test-connection with provider=all tests all three", async () => {
      resetRuntimeConfig();
      const res = await app.inject({
        method: "POST",
        url: "/api/admin/config/test-connection",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: { provider: "all" },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveProperty("mimo");
      expect(body).toHaveProperty("deepseek");
      expect(body).toHaveProperty("seedance");
    });

    it("POST /api/admin/config/test-connection rejects unknown provider", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/admin/config/test-connection",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: { provider: "unknown" },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject(errorShape("BAD_REQUEST"));
    });

    it("POST /api/admin/config/test-connection defaults to all when no body", async () => {
      resetRuntimeConfig();
      const res = await app.inject({
        method: "POST",
        url: "/api/admin/config/test-connection",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {},
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveProperty("mimo");
      expect(body).toHaveProperty("deepseek");
      expect(body).toHaveProperty("seedance");
    });

    it("PUT config endpoints all require valid admin token", async () => {
      for (const provider of ["mimo", "deepseek", "seedance"]) {
        const res = await app.inject({
          method: "PUT",
          url: `/api/admin/config/${provider}`,
          headers: { "content-type": "application/json" },
          payload: {
            baseUrl: "https://example.com/v1",
            apiKey: "sk-test-key",
          },
        });
        expect(res.statusCode).toBe(401);
      }
    });

    // ── key masking in PUT responses ─────────────────────────────────

    it("PUT /api/admin/config/mimo returns masked key in response", async () => {
      const res = await app.inject({
        method: "PUT",
        url: "/api/admin/config/mimo",
        headers: {
          ...ADMIN_HEADERS,
          "content-type": "application/json",
        },
        payload: {
          baseUrl: "https://example.com/v1",
          apiKey: "sk-this-is-a-very-secret-key-12345678",
        },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      // The response key must be masked (never returns raw key in PUT response)
      expect(body.apiKey).toContain("****");
      expect(body.apiKey).not.toBe("sk-this-is-a-very-secret-key-12345678");
    });
  });
});
