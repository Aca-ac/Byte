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

export function planningConfig() {
  return ConfigSchema.parse({
    prefix: process.env.PLANNING_REDIS_PREFIX ?? "bod:{planning}",
    capacity: process.env.PLANNING_CAPACITY ?? 200,
    burst: process.env.PLANNING_SUBMIT_BURST ?? 20,
    refillPerSecond: process.env.PLANNING_SUBMIT_RATE ?? 5,
    retentionSeconds: process.env.PLANNING_RETENTION_SECONDS ?? 86400,
    concurrency: process.env.PLANNING_CONCURRENCY ?? 2,
    startsPerSecond: process.env.PLANNING_STARTS_PER_SECOND ?? 4,
    attempts: process.env.PLANNING_ATTEMPTS ?? 3,
    lockDuration: process.env.PLANNING_LOCK_MS ?? 30000,
    stalledInterval: process.env.PLANNING_STALLED_MS ?? 30000,
  });
}

export function planningDurableMode(): boolean {
  const mode = process.env.PLANNING_BACKEND ?? "memory";
  if (!["memory", "redis"].includes(mode))
    throw new Error("Invalid PLANNING_BACKEND");
  return mode === "redis";
}

export function planningRedisConnection(worker = false): Redis {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required in durable planning mode");
  return new Redis(url, {
    maxRetriesPerRequest: worker ? null : 1,
    connectTimeout: 3000,
    ...(worker ? {} : { commandTimeout: 5000 }),
    retryStrategy: (attempt) => (worker ? Math.min(attempt * 100, 2000) : null),
    enableReadyCheck: true,
  });
}
