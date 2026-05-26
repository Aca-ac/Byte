import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { createApp } from "../src/app";

const app = createApp({ aiProvider: "mock" });

describe("HTTP API", () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("serves health and template metadata", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ ok: true });

    const templates = await app.inject({
      method: "GET",
      url: "/api/templates",
    });
    expect(templates.statusCode).toBe(200);
    expect(templates.json().templates.length).toBeGreaterThanOrEqual(3);
  });

  it("generates a complete plan through the API", async () => {
    const demoCase = demoCases[1];
    const response = await app.inject({
      method: "POST",
      url: "/api/generate",
      payload: {
        structure: demoCase.structure,
        brief: demoCase.brief,
        materials: demoCase.materials,
        options: { pacing: "fast", subtitleDensity: "low" },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().timeline.scenes.length).toBeGreaterThan(2);
  });
});
