import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { demoCases, SceneGenerationPlanSchema } from "@bod/shared";
import { Redis } from "ioredis";
import type { SeedanceProvider } from "../src/providers/types";
import { createApp } from "../src/app";
import { createVideoQuota } from "../src/services/videoQuota";
import { workflowConfig } from "../src/workflows/config";
import { RedisWorkflowRepository } from "../src/workflows/redisRepository";
import { startWorkflowWorker } from "../src/workflows/worker";

const aliceCredential = "a".repeat(64);
const bobCredential = "b".repeat(64);
const aliceDigest = createHash("sha256").update(aliceCredential).digest("hex");
const bobDigest = createHash("sha256").update(bobCredential).digest("hex");
const sessionSecret = "local-test-session-secret-with-more-than-32-bytes";
const mediaSecret = "local-test-media-signing-secret-with-more-than-32-bytes";

afterEach(() => {
  vi.unstubAllEnvs();
});

async function login(app: ReturnType<typeof createApp>, username: string, credential: string) {
  const response = await app.inject({
    method: "POST",
    url: "/api/session",
    payload: { username, credential },
  });
  expect(response.statusCode).toBe(200);
  return response.headers["set-cookie"]?.split(";")[0];
}

it("isolates projects by the server-verified cookie and ignores a spoofed owner header", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "bod-protected-projects-"));
  vi.stubEnv("BOD_AUTH_MODE", "protected");
  vi.stubEnv("BOD_SESSION_SECRET", sessionSecret);
  vi.stubEnv("MEDIA_SIGNING_SECRET", mediaSecret);
  vi.stubEnv("BOD_ACCOUNTS_JSON", JSON.stringify({ alice: aliceDigest, bob: bobDigest }));
  vi.stubEnv("PROJECT_DATA_DIR", dataDir);

  const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
  try {
    const alice = await login(app, "alice", aliceCredential);
    const bob = await login(app, "bob", bobCredential);
    const project = {
      id: "project-alice",
      name: "Alice project",
      status: "draft",
      templateId: "local-life-record",
      referenceVideo: null,
      structure: demoCases[0].structure,
      brief: demoCases[0].brief,
      materials: [],
      gapReport: null,
      timeline: null,
      videoJobs: [],
      createdAt: "2026-12-09T00:00:00.000Z",
      updatedAt: "2026-12-09T00:00:00.000Z",
    };

    const create = await app.inject({
      method: "POST",
      url: "/api/users/alice/projects",
      headers: { cookie: alice, "x-user-id": "bob" },
      payload: { project },
    });
    expect(create.statusCode).toBe(201);

    const spoofedList = await app.inject({
      url: "/api/users/bob/projects",
      headers: { cookie: alice, "x-user-id": "bob" },
    });
    expect(spoofedList.statusCode).toBe(404);

    const ownList = await app.inject({
      url: "/api/users/alice/projects",
      headers: { cookie: alice, "x-user-id": "bob" },
    });
    expect(ownList.statusCode).toBe(200);
    expect(ownList.json().projects.map((item: { id: string }) => item.id)).toEqual([
      "project-alice",
    ]);

    const otherAccountList = await app.inject({
      url: "/api/users/bob/projects",
      headers: { cookie: bob },
    });
    expect(otherAccountList.statusCode).toBe(200);
    expect(otherAccountList.json().projects).toEqual([]);

    const boundary = "protected-upload-boundary";
    const uploaded = await app.inject({
      method: "POST",
      url: "/api/upload",
      headers: {
        cookie: alice,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload:
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="map.txt"\r\nContent-Type: text/plain\r\n\r\nAlice private map\r\n--${boundary}--\r\n`,
    });
    expect(uploaded.statusCode).toBe(200);
    const asset = uploaded.json();
    const mediaPath = new URL(asset.publicUrl, "http://local").pathname;
    expect((await app.inject({ url: mediaPath, headers: { cookie: bob } })).statusCode).toBe(404);
    expect((await app.inject({ url: mediaPath, headers: { cookie: alice } })).statusCode).toBe(200);

    const noSession = await app.inject({ url: "/api/users/alice/projects" });
    expect(noSession.statusCode).toBe(401);
  } finally {
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

it("closes production admin access without an explicit strong token", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BOD_AUTH_MODE", "protected");
  vi.stubEnv("BOD_SESSION_SECRET", sessionSecret);
  vi.stubEnv("MEDIA_SIGNING_SECRET", mediaSecret);
  vi.stubEnv("BOD_ACCOUNTS_JSON", JSON.stringify({ alice: aliceDigest }));
  vi.stubEnv("ADMIN_TOKEN", "");

  const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
  try {
    const response = await app.inject({
      url: "/api/admin/config",
      headers: { authorization: "Bearer demo-admin-token" },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json().code).toBe("ADMIN_DISABLED");
    vi.stubEnv("ADMIN_TOKEN", "independent-local-admin-token-over-32-bytes");
    const alice = await login(app, "alice", aliceCredential);
    expect((await app.inject({
      url: "/api/admin/config",
      headers: { cookie: alice },
    })).statusCode).toBe(401);
    expect((await app.inject({
      url: "/api/admin/config",
      headers: { authorization: "Bearer independent-local-admin-token-over-32-bytes" },
    })).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});

it.skipIf(!process.env.TEST_REDIS_URL)("enforces separate daily video quotas before contacting the provider", async () => {
  const redisUrl = process.env.TEST_REDIS_URL;
  expect(redisUrl).toBeTruthy();
  vi.stubEnv("BOD_AUTH_MODE", "protected");
  vi.stubEnv("BOD_SESSION_SECRET", sessionSecret);
  vi.stubEnv("MEDIA_SIGNING_SECRET", mediaSecret);
  vi.stubEnv("BOD_ACCOUNTS_JSON", JSON.stringify({ alice: aliceDigest, bob: bobDigest }));
  vi.stubEnv("ADMIN_TOKEN", "local-test-admin-token-that-is-over-32-bytes");
  vi.stubEnv("REDIS_URL", redisUrl!);
  vi.stubEnv("BOD_VIDEO_DAILY_LIMIT", "1");
  const quotaPrefix = "test:video-quota-" + randomUUID();
  const workflowPrefix = `bod:{quota-${randomUUID()}}`;
  vi.stubEnv("BOD_QUOTA_PREFIX", quotaPrefix);
  vi.stubEnv("WORKFLOW_BACKEND", "redis");
  vi.stubEnv("WORKFLOW_REDIS_PREFIX", workflowPrefix);
  const createTask = vi.fn(async (input: { sceneId: string; prompt: string; durationSeconds: number; ratio: "16:9" | "9:16" | "1:1" }) => ({
    taskId: "quota-task-" + createTask.mock.calls.length,
    status: "queued" as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    input,
  }));
  const seedance: SeedanceProvider = {
    name: "quota-test-provider",
    createTask,
    async pollTask(taskId) {
      return {
        taskId,
        status: "queued",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    },
  };
  const app = createApp({ aiProvider: "mock", seedanceProvider: seedance });
  const redis = new Redis(redisUrl!, { maxRetriesPerRequest: null });
  const quota = createVideoQuota();
  let worker: Awaited<ReturnType<typeof startWorkflowWorker>> | undefined;
  try {
    const alice = await login(app, "alice", aliceCredential);
    const bob = await login(app, "bob", bobCredential);
    const payload = { sceneId: "museum", prompt: "导览画面", durationSeconds: 5, ratio: "16:9" };
    const first = await app.inject({
      method: "POST", url: "/api/video/generate", headers: { cookie: alice }, payload,
    });
    expect(first.statusCode).toBe(200);
    expect(createTask).toHaveBeenCalledTimes(1);

    const exhausted = await app.inject({
      method: "POST", url: "/api/video/generate", headers: { cookie: alice }, payload,
    });
    expect(exhausted.statusCode).toBe(429);
    expect(exhausted.json().code).toBe("VIDEO_QUOTA_EXHAUSTED");
    expect(createTask).toHaveBeenCalledTimes(1);

    const independent = await app.inject({
      method: "POST", url: "/api/video/generate", headers: { cookie: bob }, payload,
    });
    expect(independent.statusCode).toBe(200);
    expect(createTask).toHaveBeenCalledTimes(2);
    expect((await app.inject({
      url: `/api/video/jobs/${independent.json().jobId}`,
      headers: { cookie: alice },
    })).statusCode).toBe(404);

    const config = workflowConfig();
    const repository = new RedisWorkflowRepository(redis, config);
    worker = await startWorkflowWorker({
      repository,
      config,
      seedance: quota.wrap(seedance),
      onError: (error) => { throw error; },
    });
    const queued = await app.inject({
      method: "POST",
      url: "/api/video/workflows",
      headers: { cookie: alice },
      payload: {
        planId: "new-museum-tour",
        mode: "full-video",
        scenePlans: [SceneGenerationPlanSchema.parse({
          sceneId: "museum-exterior",
          route: "seedance-video",
          reason: "补室外转场",
          inputAssets: [],
          params: { prompt: "博物馆外景转场" },
          expectedOutput: "generated-video",
          fallbackRoute: "subtitle-packaging",
          displayLabel: "生成转场",
        })],
      },
    });
    expect(queued.statusCode).toBe(202);
    const workflowUrl = `/api/video/workflows/${queued.json().jobId}`;
    await expect.poll(async () => (await app.inject({
      url: workflowUrl,
      headers: { cookie: alice },
    })).json().status).toMatchObject({
      status: "failed",
      failureReason: "Daily video generation quota exhausted",
    });
    expect(createTask).toHaveBeenCalledTimes(2);
  } finally {
    await worker?.close();
    await app.close();
    quota.close();
    const keys = (await redis.keys(`${workflowPrefix}:*`)).concat(
      await redis.keys(`${quotaPrefix}:*`),
    );
    if (keys.length) await redis.del(...keys);
    await redis.quit();
  }
}, 15000);
