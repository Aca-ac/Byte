import { Redis } from "ioredis";
import type { FastifyInstance } from "fastify";
import { workflowConfig, durableMode } from "../workflows/config";
import { agentConfig, agentDurableMode } from "../agent/config";
import { planningConfig, planningDurableMode } from "../planning/config";

export function enabledQueues() {
  const queues: string[] = [];
  if (durableMode()) queues.push(workflowConfig().prefix + ":video");
  if (agentDurableMode()) queues.push(agentConfig().prefix + ":agent");
  if (planningDurableMode()) queues.push(planningConfig().prefix + ":planning");
  return queues;
}

export const release = process.env.BOD_RELEASE_SHA ?? "local";

function heartbeat(queue: string, version: string) {
  return queue + ":ready:" + version;
}

export async function pulseWorker(redis: Redis, queues: string[], version: string, ttl = 15000) {
  await Promise.all(queues.map(queue => redis.set(heartbeat(queue, version), "1", "PX", ttl)));
}

export async function workerReady(redis: Redis, queues: string[], version: string) {
  const states = await Promise.all(queues.map(async queue =>
    await redis.get(heartbeat(queue, version)) === "1" &&
    !(await redis.hexists(queue + ":meta", "paused")),
  ));
  return states.every(Boolean);
}

export function registerReadiness(app: FastifyInstance) {
  const queues = enabledQueues();
  const redis = queues.length && process.env.REDIS_URL
    ? new Redis(process.env.REDIS_URL, { connectTimeout: 1500, commandTimeout: 1500,
        enableOfflineQueue: false, maxRetriesPerRequest: 0 })
    : undefined;
  redis?.on("error", () => undefined);
  app.addHook("onClose", async () => redis?.disconnect());
  const ready = async () => !queues.length || Boolean(redis &&
    await workerReady(redis, queues, release).catch(() => false));
  app.get("/ready", async (_, reply) => {
    const ok = await ready();
    return reply.code(ok ? 200 : 503).send({ ready: ok, release, queues: queues.length });
  });
  return ready;
}
