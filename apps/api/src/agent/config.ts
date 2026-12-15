import { z } from "zod";
import { Redis } from "ioredis";

const ConfigSchema = z.object({
  prefix: z.string().regex(/^[a-zA-Z0-9_-]+:\{[a-zA-Z0-9_-]+\}$/),
  concurrency: z.coerce.number().int().min(1).max(32),
  attempts: z.coerce.number().int().min(1).max(10),
  lockDuration: z.coerce.number().int().min(1000),
  stalledInterval: z.coerce.number().int().min(1000),
  retentionSeconds: z.coerce.number().int().min(60),
});

export function agentConfig() {
  return ConfigSchema.parse({
    prefix: process.env.AGENT_REDIS_PREFIX ?? "bod:{agents}",
    concurrency: process.env.AGENT_CONCURRENCY ?? 2,
    attempts: process.env.AGENT_ATTEMPTS ?? 3,
    lockDuration: process.env.AGENT_LOCK_MS ?? 30000,
    stalledInterval: process.env.AGENT_STALLED_MS ?? 30000,
    retentionSeconds: process.env.AGENT_RETENTION_SECONDS ?? 86400,
  });
}

export function agentDurableMode(): boolean {
  const mode = process.env.AGENT_BACKEND ?? "memory";
  if (!["memory", "redis"].includes(mode))
    throw new Error("Invalid AGENT_BACKEND");
  return mode === "redis";
}

export function agentRedisConnection(worker = false): Redis {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required in durable agent mode");
  return new Redis(url, {
    maxRetriesPerRequest: worker ? null : 1,
    connectTimeout: 3000,
    ...(worker ? {} : { commandTimeout: 5000 }),
    retryStrategy: (attempt) => (worker ? Math.min(attempt * 100, 2000) : null),
    enableReadyCheck: true,
  });
}
