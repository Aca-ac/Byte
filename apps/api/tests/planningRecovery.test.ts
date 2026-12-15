import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { RedisPlanningRunRepository } from "../src/planning/redisRepository";
import { DurablePlanningQueue } from "../src/planning/queue";
import { planningConfig } from "../src/planning/config";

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
  "real process planning run recovery",
  () => {
    it("recovers a killed planning worker and resumes the pipeline", async () => {
      const redis = new Redis(process.env.TEST_REDIS_URL!, {
        maxRetriesPerRequest: null,
      });
      const config = {
        ...planningConfig(),
        prefix: `bod:{planning-crash-${randomUUID()}}`,
        lockDuration: 1000,
        stalledInterval: 1000,
      };
      const repository = new RedisPlanningRunRepository(redis, config);
      const queue = new DurablePlanningQueue(repository, config);
      const children: ChildProcess[] = [];
      const run = async (faultMode: string) => {
        const child = spawn(
          process.execPath,
          [
            "--import",
            "tsx",
            fileURLToPath(
              new URL("./helpers/crashPlanningWorker.ts", import.meta.url),
            ),
          ],
          {
            cwd: fileURLToPath(new URL("..", import.meta.url)),
            env: {
              ...process.env,
              REDIS_URL: process.env.TEST_REDIS_URL,
              PLANNING_REDIS_PREFIX: config.prefix,
              PLANNING_LOCK_MS: "1000",
              PLANNING_STALLED_MS: "1000",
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
        const first = await run("stall");
        const record = await repository.submit(
          {
            structure: demoCases[0].structure,
            brief: demoCases[0].brief,
            materials: demoCases[0].materials,
          },
          "alice",
        );
        await queue.dispatch();
        await eventually(async () =>
          Boolean(await redis.get(repository.key("reached"))),
        );
        await kill(first);
        await run("resume");
        await eventually(async () => (await repository.outstanding()) === 0);
        const result = await repository.read(record.runId);
        expect(result?.status).toBe("fallback");
        expect(result?.result?.run.status).toBe("fallback");
        expect(result?.events.length).toBeGreaterThan(0);
      } finally {
        for (const child of children) await kill(child);
        await queue.close();
        const keys = await redis.keys(`${config.prefix}:*`);
        if (keys.length) await redis.del(...keys);
        await redis.quit();
      }
    }, 30000);
  },
);
