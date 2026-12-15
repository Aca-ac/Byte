import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { demoCases } from "@bod/shared";
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { measureOperation, recordUsage } from "../src/services/observability";
import { traceRun, traceModel, traceFallback } from "../src/services/diagnostics";
import { workerReady, pulseWorker } from "../src/services/readiness";


it("isolates concurrent attempts and emits only approved fields", async () => {
  const sink = vi.fn();
  await Promise.all(["timeout", "schema"].map(async (kind, index) =>
    traceRun("planning", kind, async () => {
      try {
        await measureOperation("transfer-planning", async () => {
          traceModel("deepseek", "deepseek-flash", "private prompt");
          await Promise.resolve();
          recordUsage({ prompt_tokens: 10 + index });
          throw index ? new SyntaxError("private input") : new Error("Request timeout private");
        });
      } catch (error) {
        traceFallback(error);
      }
    }, sink),
  ));
  expect(sink).toHaveBeenCalledTimes(2);
  for (const [index, code] of ["timeout", "schema"].entries()) {
    const event = sink.mock.calls.find(([item]) => item.runId === code)?.[0];
    expect(event).toMatchObject({
      outcome: "fallback", code, inputTokens: 10 + index,
      stages: [expect.objectContaining({ stage: "transfer-planning", code })],
      models: [expect.objectContaining({ promptHash: expect.stringMatching(/^[a-f0-9]{64}$/) })],
    });
  }
  expect(JSON.stringify(sink.mock.calls)).not.toContain("private");
});

it("exposes readiness without a login in memory mode", async () => {
  const app = createApp();
  try {
    expect((await app.inject("/ready")).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});

it.skipIf(!process.env.TEST_REDIS_URL)("checks queue, release and expiring heartbeat in Redis", async () => {
  const redis = new Redis(process.env.TEST_REDIS_URL!);
  const queue = "fixture:" + randomUUID();
  try {
    expect(await workerReady(redis, [queue], "v2")).toBe(false);
    await pulseWorker(redis, [queue], "v2", 150);
    expect(await workerReady(redis, [queue], "v2")).toBe(true);
    expect(await workerReady(redis, [queue], "v1")).toBe(false);
    expect(await workerReady(redis, [queue, queue + "-other"], "v2")).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 220));
    expect(await workerReady(redis, [queue], "v2")).toBe(false);
  } finally {
    redis.disconnect();
  }
});

it("restores a submitted receipt into a separate Redis namespace without creating another task", async (context) => {
  if (!process.env.TEST_REDIS_URL) return context.skip();
  const { checkpointedSeedance } = await import("../src/workflows/durableSeedance");
  const redis = new Redis(process.env.TEST_REDIS_URL);
  const key = "drill:" + randomUUID();
  const restored = key + ":restored";
  const input = { sceneId: "museum", prompt: "synthetic", durationSeconds: 4, ratio: "16:9" as const };
  const provider = {
    name: "fixture",
    createTask: vi.fn(async () => ({ taskId: "paid-42", status: "queued" as const,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
    pollTask: vi.fn(async () => ({ taskId: "paid-42", status: "succeeded" as const,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
  };
  const service = (target: string) => checkpointedSeedance(provider, {
    read: async () => JSON.parse((await redis.get(target)) ?? "null"),
    save: async (_, receipt) => redis.set(target, JSON.stringify(receipt), "EX", 60),
  });
  try {
    await service(key).createTask(input);
    const dump = await redis.dumpBuffer(key);
    expect(dump).toBeTruthy();
    await redis.restore(restored, 60000, dump!);
    expect(await redis.get(restored)).toBe(await redis.get(key));
    await service(restored).createTask(input);
    expect(provider.pollTask).toHaveBeenCalledWith("paid-42");
    expect(provider.createTask).toHaveBeenCalledTimes(1);
  } finally {
    await redis.del(key, restored);
    redis.disconnect();
  }
});

it("correlates an ordinary creative request with the plan returned to the user", async () => {
  const app = createApp();
  const logs = vi.spyOn(app.log, "info");
  const demo = demoCases[0];
  try {
    const response = await app.inject({
      method: "POST", url: "/api/creative/pipeline",
      payload: { structure: demo.structure, materials: [], brief: { ...demo.brief, title: "海边旧书市集" } },
    });
    expect(response.statusCode).toBe(200);
    expect(logs).toHaveBeenCalledWith(expect.objectContaining({
      requestId: response.headers["x-request-id"], runId: response.json().run.id, outcome: "fallback",
    }), "bod.run");
  } finally {
    logs.mockRestore();
    await app.close();
  }
});

it.each(["timeout", "schema"])("classifies %s in the creative pipeline with a simulated provider", async (kind) => {
  const config = await import("../src/config/runtimeConfigStore");
  const prompt = "private synthetic footage";
  const app = createApp();
  const logs = vi.spyOn(app.log, "info");
  vi.spyOn(config, "isDeepSeekConfigured").mockReturnValue(true);
  vi.spyOn(config, "getDeepSeekConfig").mockReturnValue({
    apiKey: "synthetic-test", baseUrl: "http://127.0.0.1", model: "fixture",
  });
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    if (kind === "timeout") throw new Error("Request timeout " + prompt);
    return Response.json({ choices: [{ message: { content: "{bad" } }] });
  });
  vi.spyOn(Math, "random").mockReturnValue(0);
  try {
    const demo = demoCases[0];
    const response = await app.inject({
      method: "POST", url: "/api/creative/pipeline",
      payload: { structure: demo.structure, materials: [], brief: { ...demo.brief, title: prompt } },
    });
    expect(response.json().run.status).toBe("fallback");
    const log = logs.mock.calls.find(call => call[1] === "bod.run")?.[0];
    expect(log).toMatchObject({ runId: response.json().run.id, code: kind,
      retries: kind === "timeout" ? 3 : 0, outcome: "fallback" });
    expect(JSON.stringify(log)).not.toContain(prompt);
    expect(fetchMock).toHaveBeenCalledTimes(kind === "timeout" ? 4 : 1);
  } finally {
    vi.restoreAllMocks();
    await app.close();
  }
});

it.skipIf(!process.env.TEST_REDIS_URL)("withdraws readiness when the actual worker disappears", async () => {
  const prefix = "bod:{ready-" + randomUUID() + "}";
  vi.stubEnv("PLANNING_BACKEND", "redis");
  vi.stubEnv("PLANNING_REDIS_PREFIX", prefix);
  vi.stubEnv("REDIS_URL", process.env.TEST_REDIS_URL);
  const app = createApp();
  const redis = new Redis(process.env.TEST_REDIS_URL!);
  let worker: ReturnType<typeof spawn> | undefined;
  try {
    expect((await app.inject("/ready")).statusCode).toBe(503);
    worker = spawn(process.execPath, ["--import", "tsx", "src/worker.ts"], {
      env: { ...process.env, WORKFLOW_METRICS_PORT: "", WORKFLOW_BACKEND: "memory", AGENT_BACKEND: "memory" },
      stdio: "ignore", windowsHide: true,
    });
    for (let attempt = 0; attempt < 100; attempt++) {
      if ((await app.inject("/ready")).statusCode === 200) break;
      await delay(100);
    }
    expect((await app.inject("/ready")).statusCode).toBe(200);
    const exit = once(worker, "exit");
    worker.kill("SIGKILL");
    await exit;
    await delay(15500);
    expect((await app.inject("/ready")).statusCode).toBe(503);
    expect((await app.inject("/health")).statusCode).toBe(200);
  } finally {
    if (worker && !worker.killed) worker.kill("SIGKILL");
    await app.close();
    const keys = await redis.keys(prefix + ":*");
    if (keys.length) await redis.del(...keys);
    redis.disconnect();
    vi.unstubAllEnvs();
  }
}, 35000);

