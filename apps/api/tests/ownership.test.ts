import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { SceneGenerationPlanSchema } from "@bod/shared";
import {
  createVideoJob,
  createWorkflowJob,
} from "../src/services/videoJobStore";

describe("demo owner partition", () => {
  it("hides another owner's jobs, downloads and events", async () => {
    const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    const job = createVideoJob(
      {
        sceneId: "scene",
        prompt: "测试画面",
        durationSeconds: 5,
        ratio: "16:9",
      },
      "alice",
    );
    const workflow = createWorkflowJob({
      planId: "plan",
      mode: "full-video",
      scenePlans: [
        SceneGenerationPlanSchema.parse({
          sceneId: "scene",
          route: "remotion-composite",
          reason: "测试场景",
          inputAssets: [],
          params: {},
          expectedOutput: "rendered-composite",
          fallbackRoute: "subtitle-packaging",
          displayLabel: "合成",
          editableParams: [],
          notes: [],
        }),
      ],
      ownerId: "alice",
    });
    for (const url of [
      `/api/video/jobs/${job.jobId}`,
      `/api/video/jobs/${job.jobId}/download`,
      `/api/video/workflows/${workflow.jobId}`,
      `/api/video/workflows/${workflow.jobId}/events`,
    ]) {
      expect(
        (await app.inject({ url, headers: { "x-user-id": "bob" } })).statusCode,
      ).toBe(404);
    }
    expect(
      (
        await app.inject({
          url: `/api/video/jobs/${job.jobId}`,
          headers: { "x-user-id": "alice" },
        })
      ).statusCode,
    ).toBe(200);
    const list = (
      await app.inject({
        url: "/api/video/jobs",
        headers: { "x-user-id": "bob" },
      })
    ).json();
    expect(JSON.stringify(list)).not.toContain(job.jobId);
    await app.close();
  });
  it("rejects invalid identities and project/header mismatches", async () => {
    const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    expect(
      (
        await app.inject({
          url: "/api/users/alice/projects",
          headers: { "x-user-id": "bob" },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ url: "/api/users/alice/projects" })).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          url: "/api/video/jobs",
          headers: { "x-user-id": "../../alice" },
        })
      ).statusCode,
    ).toBe(400);
    await app.close();
  });
  it("protects uploaded media and analysis references while allowing signed browser access", async () => {
    const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
    const boundary = "owned-upload-boundary";
    const payload = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.jpg"\r\nContent-Type: image/jpeg\r\n\r\nimage-bytes\r\n--${boundary}--\r\n`,
    );
    try {
      const uploaded = await app.inject({
        method: "POST",
        url: "/api/upload",
        headers: {
          "x-user-id": "alice",
          "content-type": `multipart/form-data; boundary=${boundary}`,
        },
        payload,
      });
      expect(uploaded.statusCode).toBe(200);
      const asset = uploaded.json();
      expect(
        (await app.inject({ url: `/media/${asset.storedAs}` })).statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            url: `/media/${asset.storedAs}`,
            headers: { "x-user-id": "bob" },
          })
        ).statusCode,
      ).toBe(404);
      const capabilityUrl = new URL(asset.publicUrl, "http://local");
      expect(
        (
          await app.inject({
            url: `${capabilityUrl.pathname}${capabilityUrl.search}`,
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/materials/analyze",
            headers: { "x-user-id": "bob" },
            payload: { assets: [asset] },
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });
});
