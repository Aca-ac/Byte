import { z } from "zod";
import { Redis } from "ioredis";

const ConfigSchema = z.object({
  prefix: z.string().regex(/^[a-zA-Z0-9_-]+:\{[a-zA-Z0-9_-]+\}$/),
  capacity: z.coerce.number().int().min(1).max(10000),
  burst: z.coerce.number().int().min(1).max(10000),
  refillPerSecond: z.coerce.number().positive(),
  retentionSeconds: z.coerce.number().int().min(60),
  concurrency: z.coerce.number().int().min(1).max(32),
  startsPerSecond: z.coerce.number().int().min(1).max(1000),
  attempts: z.coerce.number().int().min(1).max(10),
  lockDuration: z.coerce.number().int().min(1000),
  stalledInterval: z.coerce.number().int().min(1000),
});

export function workflowConfig() {
  return ConfigSchema.parse({
    prefix: process.env.WORKFLOW_REDIS_PREFIX ?? "bod:{workflows}",
    capacity: process.env.WORKFLOW_CAPACITY ?? 200,
    burst: process.env.WORKFLOW_SUBMIT_BURST ?? 20,
    refillPerSecond: process.env.WORKFLOW_SUBMIT_RATE ?? 5,
    retentionSeconds: process.env.WORKFLOW_RETENTION_SECONDS ?? 86400,
    concurrency: process.env.WORKFLOW_CONCURRENCY ?? 2,
    startsPerSecond: process.env.WORKFLOW_STARTS_PER_SECOND ?? 4,
    attempts: process.env.WORKFLOW_ATTEMPTS ?? 3,
    lockDuration: process.env.WORKFLOW_LOCK_MS ?? 30000,
    stalledInterval: process.env.WORKFLOW_STALLED_MS ?? 30000,
  });
}

export function durableMode(): boolean {
  const mode = process.env.WORKFLOW_BACKEND ?? "memory";
  if (!["memory", "redis"].includes(mode))
    throw new Error("Invalid WORKFLOW_BACKEND");
  return mode === "redis";
}

export function redisConnection(worker = false): Redis {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required in durable mode");
  return new Redis(url, {
    maxRetriesPerRequest: worker ? null : 1,
    connectTimeout: 3000,
    ...(worker ? {} : { commandTimeout: 5000 }),
    retryStrategy: (attempt) => (worker ? Math.min(attempt * 100, 2000) : null),
    enableReadyCheck: true,
  });
}
