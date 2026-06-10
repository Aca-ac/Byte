import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetPromptOverrideStoreForTests } from "../src/config/promptOverrideStore";

const auth = { authorization: "Bearer demo-admin-token" };
const promptDataDir = mkdtempSync(join(tmpdir(), "bod-prompts-"));
process.env.PROMPT_DATA_DIR = promptDataDir;

describe("Admin prompt template management", () => {
  const app = createApp();

  beforeAll(async () => {
    await app.ready();
  });

  afterEach(async () => {
    await resetPromptOverrideStoreForTests();
  });

  afterAll(async () => {
    await app.close();
    rmSync(promptDataDir, { recursive: true, force: true });
    delete process.env.PROMPT_DATA_DIR;
  });

  it("requires admin auth for prompt routes", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/admin/prompts",
    });

    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("lists default prompt templates", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/admin/prompts",
      headers: auth,
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.templates.length).toBeGreaterThanOrEqual(5);
    expect(body.templates[0]).toMatchObject({
      id: expect.any(String),
      activeVersion: "v1",
    });
  });

  it("creates a prompt version and activates it", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/admin/prompts/deepseek-plan-transfer/versions",
      headers: auth,
      payload: {
        systemPrompt: "Return strict JSON only. Use curated cases honestly.",
        userPromptTemplate: "Input: {{inputJson}}\nKnowledge: {{knowledgeCases}}",
        changelog: "Inject concise knowledge cases",
      },
    });

    expect(created.statusCode).toBe(201);
    expect(created.json().template.activeVersion).toBe("v2");

    const fetched = await app.inject({
      method: "GET",
      url: "/api/admin/prompts/deepseek-plan-transfer",
      headers: auth,
    });

    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().template.versions).toHaveLength(2);
    expect(fetched.json().template.versions[1]).toMatchObject({
      version: "v2",
      status: "active",
      isActive: true,
    });
  });

  it("switches active prompt version and rolls back", async () => {
    await app.inject({
      method: "POST",
      url: "/api/admin/prompts/deepseek-plan-transfer/versions",
      headers: auth,
      payload: {
        systemPrompt: "Return JSON.",
        userPromptTemplate: "New prompt {{inputJson}}",
        changelog: "Second version",
      },
    });

    const activate = await app.inject({
      method: "PUT",
      url: "/api/admin/prompts/deepseek-plan-transfer/active-version",
      headers: auth,
      payload: { version: "v1" },
    });

    expect(activate.statusCode).toBe(200);
    expect(activate.json().template.activeVersion).toBe("v1");

    const rollback = await app.inject({
      method: "POST",
      url: "/api/admin/prompts/deepseek-plan-transfer/rollback",
      headers: auth,
    });

    expect(rollback.statusCode).toBe(200);
    expect(rollback.json().template.activeVersion).toBe("v2");
  });

  it("rejects invalid prompt version payload", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/admin/prompts/deepseek-plan-transfer/versions",
      headers: auth,
      payload: {
        systemPrompt: "",
        userPromptTemplate: "",
        changelog: "",
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "ZOD_VALIDATION_ERROR" });
  });
});
