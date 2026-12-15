import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { z } from "zod";
import { SceneGenerationPlanSchema } from "@bod/shared";
import { createApp } from "../app";
import { workflowConfig } from "../workflows/config";
import { RedisWorkflowRepository } from "../workflows/redisRepository";

const url = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
if (
  !url ||
  !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)
)
  throw new Error("Load harness requires localhost Redis");
const SampleSchema = z.object({
  jobId: z.string(),
  submittedAt: z.number(),
  startedAt: z.number(),
  completedAt: z.number(),
  workerRssBytes: z.number(),
});
const scenarios = [
  {
    name: "burst",
    count: 100,
    capacity: 200,
    burst: 1000,
    rate: 1000,
    interval: 0,
    duplicate: false,
  },
  {
    name: "sustained",
    count: 40,
    capacity: 200,
    burst: 1000,
    rate: 1000,
    interval: 40,
    duplicate: false,
  },
  {
    name: "overflow",
    count: 60,
    capacity: 20,
    burst: 1000,
    rate: 1000,
    interval: 0,
    duplicate: false,
  },
  {
    name: "duplicates",
    count: 50,
    capacity: 200,
    burst: 1000,
    rate: 1000,
    interval: 0,
    duplicate: true,
  },
  {
    name: "rate-limit",
    count: 10,
    capacity: 200,
    burst: 2,
    rate: 0.1,
    interval: 0,
    duplicate: false,
  },
];
function summary(samples: number[]) {
  const sorted = [...samples].sort((first, second) => first - second);
  const percentile = (fraction: number) =>
    sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
  return {
    count: sorted.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: sorted.at(-1) ?? 0,
  };
}

const results = [];
for (const scenario of scenarios) {
  const prefix = `bod:{load-${randomUUID()}}`;
  Object.assign(process.env, {
    WORKFLOW_BACKEND: "redis",
    REDIS_URL: url,
    WORKFLOW_REDIS_PREFIX: prefix,
    WORKFLOW_CAPACITY: String(scenario.capacity),
    WORKFLOW_SUBMIT_BURST: String(scenario.burst),
    WORKFLOW_SUBMIT_RATE: String(scenario.rate),
    WORKFLOW_CONCURRENCY: "2",
    WORKFLOW_STARTS_PER_SECOND: "20",
    NODE_ENV: "test",
  });
  const redis = new Redis(url, { maxRetriesPerRequest: 1 });
  const repository = new RedisWorkflowRepository(redis, workflowConfig());
  const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
  const worker = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      fileURLToPath(new URL("./syntheticWorker.ts", import.meta.url)),
    ],
    {
      env: { ...process.env, SYNTHETIC_WORKFLOW_LOAD: "true" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let workerOutput = "";
  worker.stdout.on("data", (chunk) => {
    workerOutput += String(chunk);
  });
  worker.stderr.on("data", (chunk) => {
    workerOutput += String(chunk);
  });
  const backlog: {
    time: number;
    outstanding: number;
    running: number;
    apiRssBytes: number;
  }[] = [];
  let sampling = false;
  const timer = setInterval(() => {
    if (sampling) return;
    sampling = true;
    void Promise.all([
      repository.outstanding(),
      redis.get(repository.key("synthetic:running")),
    ])
      .then(([outstanding, running]) =>
        backlog.push({
          time: Date.now(),
          outstanding,
          running: Number(running ?? 0),
          apiRssBytes: process.memoryUsage().rss,
        }),
      )
      .finally(() => {
        sampling = false;
      });
  }, 50);
  try {
    const readyDeadline = Date.now() + 10000;
    while (!workerOutput.includes("READY")) {
      if (worker.exitCode !== null || Date.now() > readyDeadline)
        throw new Error(`Worker startup failed: ${workerOutput}`);
      await delay(25);
    }
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const payload = {
      planId: "synthetic-load",
      mode: "full-video",
      scenePlans: [
        SceneGenerationPlanSchema.parse({
          sceneId: "card",
          route: "dynamic-card",
          reason: "synthetic load",
          params: {},
          inputAssets: [],
          expectedOutput: "motion-card",
          fallbackRoute: "subtitle-packaging",
          displayLabel: "压测",
        }),
      ],
    };
    const started = Date.now();
    const responses = await Promise.all(
      Array.from({ length: scenario.count }, async (_, index) => {
        if (scenario.interval) await delay(index * scenario.interval);
        const start = performance.now();
        const response = await fetch(`${address}/api/video/workflows`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-user-id": "load-user",
            "idempotency-key": scenario.duplicate ? "same" : `key-${index}`,
          },
          body: JSON.stringify(payload),
        });
        const body: unknown = await response.json();
        return {
          status: response.status,
          durationMs: performance.now() - start,
          retryAfter: response.headers.get("retry-after"),
          jobId: z.object({ jobId: z.string() }).safeParse(body).data?.jobId,
        };
      }),
    );
    const ids = [
      ...new Set(
        responses.flatMap((response) =>
          response.jobId ? [response.jobId] : [],
        ),
      ),
    ];
    const completionDeadline = Date.now() + 60000;
    for (;;) {
      const states = await Promise.all(
        ids.map(async (id) => {
          const response = await fetch(`${address}/api/video/workflows/${id}`, {
            headers: { "x-user-id": "load-user" },
          });
          const body: unknown = await response.json();
          return z
            .object({
              status: z.object({
                status: z.enum([
                  "queued",
                  "rendering",
                  "succeeded",
                  "failed",
                  "fallback",
                ]),
              }),
            })
            .parse(body).status.status;
        }),
      );
      if (states.every((state) => state === "succeeded")) break;
      if (states.includes("failed") || Date.now() > completionDeadline)
        throw new Error(`Load completion failed: ${states}`);
      await delay(100);
    }
    await delay(75);
    const samples = (
      await redis.lrange(repository.key("synthetic:samples"), 0, -1)
    ).map((sample) => SampleSchema.parse(JSON.parse(sample)));
    const maximumRunning = Number(
      await redis.get(repository.key("synthetic:max")),
    );
    if (
      samples.length !== ids.length ||
      maximumRunning > 2 ||
      (await repository.outstanding()) !== 0
    )
      throw new Error("Load accounting or concurrency invariant failed");
    const result = {
      scenario,
      acceptedResponses: responses.filter((response) => response.status === 202)
        .length,
      rejected429: responses.filter((response) => response.status === 429)
        .length,
      rejected503: responses.filter((response) => response.status === 503)
        .length,
      uniqueJobs: ids.length,
      completed: samples.length,
      failed: 0,
      maximumRunning,
      maximumBacklog: Math.max(
        0,
        ...backlog.map((sample) => sample.outstanding),
      ),
      elapsedMs: Date.now() - started,
      admissionMs: summary(responses.map((response) => response.durationMs)),
      queueWaitMs: summary(
        samples.map((sample) => sample.startedAt - sample.submittedAt),
      ),
      completionMs: summary(
        samples.map((sample) => sample.completedAt - sample.submittedAt),
      ),
      responses,
      samples,
      backlog,
    };
    results.push(result);
    console.info(
      JSON.stringify({
        scenario: scenario.name,
        accepted: result.acceptedResponses,
        rejected429: result.rejected429,
        rejected503: result.rejected503,
        uniqueJobs: ids.length,
        completed: result.completed,
        maximumRunning,
        maximumBacklog: result.maximumBacklog,
        admissionP95Ms: result.admissionMs.p95,
        completionP95Ms: result.completionMs.p95,
      }),
    );
  } finally {
    clearInterval(timer);
    await app.close();
    const exited = new Promise<void>((done) =>
      worker.once("exit", () => done()),
    );
    if (worker.exitCode === null && worker.signalCode === null) {
      worker.kill("SIGKILL");
      await exited;
    }
    while (sampling) await delay(10);
    const keys = await redis.keys(`${prefix}:*`);
    if (keys.length) await redis.del(...keys);
    await redis.quit();
  }
}
const output = resolve(process.cwd(), "output", "workflow-load.json");
await mkdir(resolve(process.cwd(), "output"), { recursive: true });
await writeFile(
  output,
  JSON.stringify(
    {
      synthetic: true,
      generatedMedia: false,
      createdAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      concurrency: 2,
      executionMs: 200,
      results,
    },
    null,
    2,
  ),
);
console.info(`Saved raw evidence to ${output}`);
