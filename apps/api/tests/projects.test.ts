import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { createApp } from "../src/app";

describe("Project JSON API", () => {
  let dataDir: string;
  const app = createApp({ aiProvider: "mock" });

  beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "bod-projects-"));
    process.env.PROJECT_DATA_DIR = dataDir;
    await app.ready();
  });

  afterAll(async () => {
    delete process.env.PROJECT_DATA_DIR;
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  it("keeps project lists isolated by username", async () => {
    const project = {
      id: "project-alpha",
      name: "校园夜市改编",
      status: "draft",
      templateId: "local-life-record",
      referenceVideo: null,
      structure: demoCases[0].structure,
      brief: demoCases[0].brief,
      materials: demoCases[0].materials,
      gapReport: null,
      timeline: demoCases[0].timeline,
      videoJobs: [],
      createdAt: "2026-06-09T00:00:00.000Z",
      updatedAt: "2026-06-09T00:00:00.000Z",
    };

    const createRes = await app.inject({
      method: "POST",
      url: "/api/users/Vincent/projects",
      headers: { "x-user-id": "Vincent" },
      payload: { project },
    });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.json().project.name).toBe("校园夜市改编");

    const vincentRes = await app.inject({
      method: "GET",
      url: "/api/users/Vincent/projects",
      headers: { "x-user-id": "Vincent" },
    });
    expect(vincentRes.statusCode).toBe(200);
    expect(vincentRes.json().projects).toHaveLength(1);

    const otherRes = await app.inject({
      method: "GET",
      url: "/api/users/Alice/projects",
      headers: { "x-user-id": "Alice" },
    });
    expect(otherRes.statusCode).toBe(200);
    expect(otherRes.json().projects).toEqual([]);
  });

  it("updates an existing project without changing other users data", async () => {
    const baseProject = {
      id: "project-beta",
      name: "AI 简历优化",
      status: "draft",
      templateId: "knowledge-explainer",
      referenceVideo: null,
      structure: demoCases[1].structure,
      brief: demoCases[1].brief,
      materials: [],
      gapReport: null,
      timeline: null,
      videoJobs: [],
      createdAt: "2026-06-09T01:00:00.000Z",
      updatedAt: "2026-06-09T01:00:00.000Z",
    };

    await app.inject({
      method: "POST",
      url: "/api/users/Vincent/projects",
      headers: { "x-user-id": "Vincent" },
      payload: { project: baseProject },
    });

    const updateRes = await app.inject({
      method: "PUT",
      url: "/api/users/Vincent/projects/project-beta",
      headers: { "x-user-id": "Vincent" },
      payload: {
        project: {
          ...baseProject,
          status: "plan-ready",
          timeline: demoCases[1].timeline,
          updatedAt: "2026-06-09T02:00:00.000Z",
        },
      },
    });

    expect(updateRes.statusCode).toBe(200);
    expect(updateRes.json().project.status).toBe("plan-ready");

    const missingRes = await app.inject({
      method: "GET",
      url: "/api/users/Alice/projects/project-beta",
      headers: { "x-user-id": "Alice" },
    });
    expect(missingRes.statusCode).toBe(404);
  });

  it("reads legacy projects whose reference video has no uploadedAt timestamp", async () => {
    const username = "LegacyUser";
    const digest = createHash("sha256").update(username, "utf8").digest("hex");
    await writeFile(
      join(dataDir, `${digest}.json`),
      JSON.stringify({
        username,
        projects: [
          {
            id: "legacy-project",
            name: "Legacy project",
            status: "analyzed",
            templateId: "local-life-record",
            referenceVideo: { fileName: "legacy-sample.mp4" },
            structure: demoCases[0].structure,
            brief: demoCases[0].brief,
            materials: [],
            gapReport: null,
            timeline: null,
            videoJobs: [],
            createdAt: "2026-06-09T00:00:00.000Z",
            updatedAt: "2026-06-09T00:00:00.000Z",
          },
        ],
        updatedAt: "2026-06-09T00:00:00.000Z",
      }),
      "utf8",
    );

    const res = await app.inject({
      method: "GET",
      url: "/api/users/LegacyUser/projects",
      headers: { "x-user-id": "LegacyUser" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().projects[0].referenceVideo.uploadedAt).toBe(
      "2026-06-09T00:00:00.000Z",
    );
  });

  it("recovers the newest valid store object if project JSON has trailing data", async () => {
    const username = "CorruptStoreUser";
    const digest = createHash("sha256").update(username, "utf8").digest("hex");
    const staleStore = {
      username,
      projects: [
        {
          id: "stale-project",
          name: "Stale project",
          status: "draft",
          templateId: "local-life-record",
          referenceVideo: null,
          structure: null,
          brief: null,
          materials: [],
          gapReport: null,
          timeline: null,
          videoJobs: [],
          createdAt: "2026-06-09T00:00:00.000Z",
          updatedAt: "2026-06-09T00:00:00.000Z",
        },
      ],
      updatedAt: "2026-06-09T00:00:00.000Z",
    };
    const newestStore = {
      username,
      projects: [
        {
          id: "newest-project",
          name: "Newest project",
          status: "analyzed",
          templateId: "local-life-record",
          referenceVideo: { fileName: "newest.mp4" },
          structure: demoCases[0].structure,
          brief: demoCases[0].brief,
          materials: [],
          gapReport: null,
          timeline: null,
          videoJobs: [],
          createdAt: "2026-06-09T01:00:00.000Z",
          updatedAt: "2026-06-09T01:00:00.000Z",
        },
      ],
      updatedAt: "2026-06-09T01:00:00.000Z",
    };

    await writeFile(
      join(dataDir, `${digest}.json`),
      `${JSON.stringify(staleStore, null, 2)}\n${JSON.stringify(newestStore, null, 2)}\n`,
      "utf8",
    );

    const res = await app.inject({
      method: "GET",
      url: "/api/users/CorruptStoreUser/projects",
      headers: { "x-user-id": "CorruptStoreUser" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().projects).toHaveLength(1);
    expect(res.json().projects[0].id).toBe("newest-project");
    expect(res.json().projects[0].referenceVideo.uploadedAt).toBe(
      "2026-06-09T01:00:00.000Z",
    );
  });

  it("serializes concurrent project writes for one user", async () => {
    const username = "ConcurrentUser";
    const projects = Array.from({ length: 6 }, (_, index) => ({
      id: `concurrent-${index}`,
      name: `Concurrent ${index}`,
      status: "draft",
      templateId: "local-life-record",
      referenceVideo: null,
      structure: null,
      brief: null,
      materials: [],
      gapReport: null,
      timeline: null,
      videoJobs: [],
      createdAt: "2026-06-09T00:00:00.000Z",
      updatedAt: "2026-06-09T00:00:00.000Z",
    }));

    const responses = await Promise.all(
      projects.map((project) =>
        app.inject({
          method: "POST",
          url: `/api/users/${username}/projects`,
          headers: { "x-user-id": username },
          payload: { project },
        }),
      ),
    );

    expect(responses.every((res) => res.statusCode === 201)).toBe(true);

    const res = await app.inject({
      method: "GET",
      url: `/api/users/${username}/projects`,
      headers: { "x-user-id": username },
    });

    expect(res.statusCode).toBe(200);
    expect(
      res
        .json()
        .projects.map((project: { id: string }) => project.id)
        .sort(),
    ).toEqual(projects.map((project) => project.id).sort());
  });

  it("rejects unsafe usernames and mismatched project ids", async () => {
    const unsafeRes = await app.inject({
      method: "GET",
      url: "/api/users/../projects",
      headers: { "x-user-id": ".." },
    });
    expect([400, 404]).toContain(unsafeRes.statusCode);

    const mismatchRes = await app.inject({
      method: "PUT",
      url: "/api/users/Vincent/projects/path-id",
      headers: { "x-user-id": "Vincent" },
      payload: {
        project: {
          id: "body-id",
          name: "Mismatch",
          status: "draft",
          templateId: "local-life-record",
          referenceVideo: null,
          structure: null,
          brief: null,
          materials: [],
          gapReport: null,
          timeline: null,
          videoJobs: [],
          createdAt: "2026-06-09T00:00:00.000Z",
          updatedAt: "2026-06-09T00:00:00.000Z",
        },
      },
    });
    expect(mismatchRes.statusCode).toBe(400);
    expect(mismatchRes.json().code).toBe("BAD_REQUEST");
  });
});
