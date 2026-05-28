import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { createApp } from "../src/app";

const app = createApp({ aiProvider: "mock" });

function errorShape(code: string) {
  return { error: expect.any(String), code };
}

describe("HTTP API", () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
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
});
