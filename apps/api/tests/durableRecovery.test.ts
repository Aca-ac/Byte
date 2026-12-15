import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { SceneGenerationPlanSchema } from "@bod/shared";
import { RedisWorkflowRepository } from "../src/workflows/redisRepository";
import { DurableWorkflowQueue } from "../src/workflows/queue";
import { workflowConfig } from "../src/workflows/config";

async function eventually(condition: () => Promise<boolean>, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await delay(50);
  }
  throw new Error("Recovery deadline exceeded");
}

async function kill(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGKILL");
  await exited;
}

describe.skipIf(!process.env.TEST_REDIS_URL)(
  "real process crash recovery",
  () => {
    it("keeps accepted jobs and idempotency after the API process is killed", async () => {
      const prefix = `bod:{api-crash-${randomUUID()}}`;
      const redis = new Redis(process.env.TEST_REDIS_URL!);
      const children: ChildProcess[] = [];
      const run = async () => {
        const child = spawn(
          process.execPath,
          [
            "--import",
            "tsx",
            fileURLToPath(new URL("./helpers/crashApi.ts", import.meta.url)),
          ],
          {
            cwd: fileURLToPath(new URL("..", import.meta.url)),
            env: {
              ...process.env,
              NODE_ENV: "test",
              WORKFLOW_BACKEND: "redis",
              REDIS_URL: process.env.TEST_REDIS_URL,
              WORKFLOW_REDIS_PREFIX: prefix,
            },
            stdio: ["ignore", "pipe", "pipe"],
          },
        );
        children.push(child);
        let output = "";
        child.stdout!.on("data", (chunk) => {
          output += String(chunk);
        });
        child.stderr!.on("data", (chunk) => {
          output += String(chunk);
        });
        await eventually(async () => {
          if (child.exitCode !== null) throw new Error(output);
          return /READY http:\/\/127\.0\.0\.1:\d+/.test(output);
        });
        return {
          child,
          address: output.match(/READY (http:\/\/127\.0\.0\.1:\d+)/)![1],
        };
      };
      try {
        const first = await run();
        const request = {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": "survive",
            "x-user-id": "alice",
          },
          body: JSON.stringify({
            planId: "survive",
            mode: "full-video",
            scenePlans: [
              SceneGenerationPlanSchema.parse({
                sceneId: "card",
                route: "dynamic-card",
                reason: "synthetic",
                inputAssets: [],
                params: {},
                expectedOutput: "motion-card",
                fallbackRoute: "subtitle-packaging",
                displayLabel: "测试",
              }),
            ],
          }),
        };
        const response = await fetch(
          `${first.address}/api/video/workflows`,
          request,
        );
        expect(response.status).toBe(202);
        const job = (await response.json()) as { jobId: string };
        await kill(first.child);
        const replacement = await run();
        const duplicate = await fetch(
          `${replacement.address}/api/video/workflows`,
          request,
        );
        expect(((await duplicate.json()) as { jobId: string }).jobId).toBe(
          job.jobId,
        );
        const status = await fetch(
          `${replacement.address}/api/video/workflows/${job.jobId}`,
          { headers: { "x-user-id": "alice" } },
        );
        expect(
          ((await status.json()) as { status: { status: string } }).status
            .status,
        ).toBe("queued");
      } finally {
        for (const child of children) await kill(child);
        const keys = await redis.keys(`${prefix}:*`);
        if (keys.length) await redis.del(...keys);
        await redis.quit();
      }
    }, 30000);
    it.each(["checkpoint", "ambiguous", "stall"])(
      "recovers killed %s worker without a second supplier create",
      async (mode) => {
        const redis = new Redis(process.env.TEST_REDIS_URL!, {
          maxRetriesPerRequest: null,
        });
        const config = {
          ...workflowConfig(),
          prefix: `bod:{crash-${randomUUID()}}`,
          lockDuration: 1000,
          stalledInterval: 1000,
        };
        const repository = new RedisWorkflowRepository(redis, config);
        const queue = new DurableWorkflowQueue(repository, config);
        const children: ChildProcess[] = [];
        const run = async (faultMode: string) => {
          const child = spawn(
            process.execPath,
            [
              "--import",
              "tsx",
              fileURLToPath(
                new URL("./helpers/crashWorker.ts", import.meta.url),
              ),
            ],
            {
              cwd: fileURLToPath(new URL("..", import.meta.url)),
              env: {
                ...process.env,
                REDIS_URL: process.env.TEST_REDIS_URL,
                WORKFLOW_REDIS_PREFIX: config.prefix,
                WORKFLOW_LOCK_MS: "1000",
                WORKFLOW_STALLED_MS: "1000",
                FAULT_MODE: faultMode,
              },
              stdio: ["ignore", "pipe", "pipe"],
            },
          );
          children.push(child);
          let output = "";
          child.stdout!.on("data", (chunk) => {
            output += String(chunk);
          });
          child.stderr!.on("data", (chunk) => {
            output += String(chunk);
          });
          await eventually(async () => {
            if (child.exitCode !== null) throw new Error(output);
            return output.includes("READY");
          });
          return child;
        };
        try {
          await queue.start(() => undefined);
          const first = await run(mode);
          const job = await repository.submit(
            {
              planId: "crash",
              mode: "full-video",
              scenePlans: [
                SceneGenerationPlanSchema.parse({
                  sceneId: "scene",
                  route: "seedance-video",
                  reason: "synthetic",
                  inputAssets: [],
                  params: {},
                  expectedOutput: "generated-video",
                  fallbackRoute: "subtitle-packaging",
                  displayLabel: "测试",
                }),
              ],
            },
            "alice",
          );
          await queue.dispatch();
          await eventually(async () =>
            Boolean(await redis.get(repository.key("reached"))),
          );
          await kill(first);
          if (mode === "stall") {
            for (let attempt = 0; attempt < 2; attempt += 1) {
              await redis.del(repository.key("reached"));
              const stalled = await run("stall");
              await eventually(async () =>
                Boolean(await redis.get(repository.key("reached"))),
              );
              await kill(stalled);
            }
          }
          await run("resume");
          await eventually(async () => (await repository.outstanding()) === 0);
          const result = await repository.read(job.jobId);
          expect(await redis.get(repository.key("creates"))).toBe(
            mode === "stall" ? null : "1",
          );
          if (mode === "checkpoint") {
            expect(result?.job.status.status).toBe("succeeded");
            expect(await redis.get(repository.key("polls"))).toBe("1");
          } else {
            expect(result?.job.status.status).toBe("failed");
            expect(result?.job.status.failureReason).toMatch(
              mode === "stall" ? /stall/i : /ambiguous/i,
            );
            expect(await redis.get(repository.key("polls"))).toBeNull();
          }
        } finally {
          for (const child of children) await kill(child);
          await queue.close();
          const keys = await redis.keys(`${config.prefix}:*`);
          if (keys.length) await redis.del(...keys);
          await redis.quit();
        }
      },
      30000,
    );
  },
);
