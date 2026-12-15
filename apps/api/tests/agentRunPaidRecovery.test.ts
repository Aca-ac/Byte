import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { AgentInputSchema } from "@bod/shared";
import { RedisAgentRunRepository } from "../src/agent/redisRepository";
import { DurableAgentQueue } from "../src/agent/queue";
import { agentConfig } from "../src/agent/config";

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

function paidInput() {
  return AgentInputSchema.parse({
    objective: "为雨窗段生成氛围镜头",
    allowVideoGeneration: true,
    maxPaidCalls: 1,
    scene: {
      id: "scene-emotion-2",
      requiredAssetTypes: ["video"],
      visualNeed: "雨水滑过窗面的动态镜头",
    },
    candidateMaterials: [],
  });
}

describe.skipIf(!process.env.TEST_REDIS_URL)(
  "real process agent paid-action recovery",
  () => {
    it.each(["ambiguous", "checkpoint"])(
      "never re-creates a supplier task when killed in the %s window",
      async (mode) => {
        const redis = new Redis(process.env.TEST_REDIS_URL!, {
          maxRetriesPerRequest: null,
        });
        const config = {
          ...agentConfig(),
          prefix: `bod:{agent-paid-${randomUUID()}}`,
          lockDuration: 1000,
          stalledInterval: 1000,
        };
        const repository = new RedisAgentRunRepository(redis, config);
        const queue = new DurableAgentQueue(repository, config);
        const children: ChildProcess[] = [];
        const run = async (faultMode: string) => {
          const child = spawn(
            process.execPath,
            [
              "--import",
              "tsx",
              fileURLToPath(
                new URL("./helpers/crashAgentPaidWorker.ts", import.meta.url),
              ),
            ],
            {
              cwd: fileURLToPath(new URL("..", import.meta.url)),
              env: {
                ...process.env,
                REDIS_URL: process.env.TEST_REDIS_URL,
                AGENT_REDIS_PREFIX: config.prefix,
                AGENT_LOCK_MS: "1000",
                AGENT_STALLED_MS: "1000",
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
          const record = await repository.submit(paidInput(), "alice");
          await queue.dispatch();
          await eventually(async () =>
            Boolean(await redis.get(repository.key("reached"))),
          );
          await kill(first);
          await run("resume");
          await eventually(async () => (await repository.outstanding()) === 0);
          const result = await repository.read(record.runId);
          expect(await redis.get(repository.key("creates"))).toBe("1");
          if (mode === "checkpoint") {
            expect(await redis.get(repository.key("polls"))).toBe("1");
            expect(result?.status).toBe("completed");
          } else {
            expect(await redis.get(repository.key("polls"))).toBeNull();
            expect(result?.status).toBe("fallback");
            expect(result?.result?.fallbackReason).toBe("needs-reconciliation");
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
