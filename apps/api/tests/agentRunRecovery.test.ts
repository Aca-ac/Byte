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

function gapInput() {
  return AgentInputSchema.parse({
    objective: "为情绪结尾选择可用素材",
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    scene: {
      id: "scene-emotion-4",
      requiredAssetTypes: ["image"],
      visualNeed: "低密度字幕下的台灯或雨窗空镜",
    },
    candidateMaterials: [
      {
        id: "asset-rain-window",
        type: "image",
        label: "雨窗图",
        description: "雨天窗面特写",
        tags: ["雨"],
        strength: 0.8,
      },
    ],
  });
}

describe.skipIf(!process.env.TEST_REDIS_URL)(
  "real process agent run recovery",
  () => {
    it.each(["observe-1", "observe-2"])(
      "resumes a killed %s worker from the saved checkpoint and accumulates budget",
      async (mode) => {
        const redis = new Redis(process.env.TEST_REDIS_URL!, {
          maxRetriesPerRequest: null,
        });
        const config = {
          ...agentConfig(),
          prefix: `bod:{agent-crash-${randomUUID()}}`,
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
                new URL("./helpers/crashAgentWorker.ts", import.meta.url),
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
          const record = await repository.submit(gapInput(), "alice");
          await queue.dispatch();
          await eventually(async () =>
            Boolean(await redis.get(repository.key("reached"))),
          );
          await kill(first);
          await run("resume");
          await eventually(async () => (await repository.outstanding()) === 0);
          const result = await repository.read(record.runId);
          expect(result?.status).toBe("fallback");
          expect(result?.result?.fallbackReason).toBe("budget-exhausted");
          expect(result?.observations).toHaveLength(4);
          expect(result?.round).toBe(4);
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
