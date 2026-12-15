import { createHash } from "node:crypto";
import { Redis } from "ioredis";
import { z } from "zod";
import type { SeedanceProvider } from "../providers/types";
import { providerRequestContext } from "../providers/requestContext";
import { protectedMode } from "./session";

const increment = `
  local count = tonumber(redis.call("GET", KEYS[1]) or "0")
  if count >= tonumber(ARGV[1]) then return 0 end
  redis.call("INCR", KEYS[1])
  redis.call("PEXPIREAT", KEYS[1], ARGV[2])
  return 1
`;

export class VideoQuotaError extends Error {
  constructor(readonly statusCode: 429 | 503, message: string) {
    super(message);
  }
}

export function createVideoQuota() {
  const enabled = protectedMode();
  const redisUrl = process.env.REDIS_URL;
  const namespace = process.env.BOD_QUOTA_PREFIX ?? "bod:video-quota";
  const limit = z.coerce.number().int().min(0).max(10_000).parse(
    process.env.BOD_VIDEO_DAILY_LIMIT ?? 0,
  );
  let redis: Redis | undefined;

  return {
    wrap(provider: SeedanceProvider): SeedanceProvider {
      if (!enabled) return provider;
      return {
        name: provider.name,
        get cacheIdentity() {
          return provider.cacheIdentity;
        },
        pollTask: (taskId) => provider.pollTask(taskId),
        async createTask(input) {
          const context = providerRequestContext.getStore();
          if (!context?.ownerId || context.ownerId === "demo")
            throw new VideoQuotaError(503, "Video generation requires an account");
          context.signal.throwIfAborted();
          if (limit === 0)
            throw new VideoQuotaError(429, "Daily video generation quota exhausted");
          if (!redisUrl)
            throw new VideoQuotaError(503, "Video quota service is not configured");
          const owner = createHash("sha256").update(context.ownerId).digest("hex");
          const day = Math.floor(Date.now() / 86_400_000);
          let admitted: unknown;
          try {
            if (!redis) {
              redis = new Redis(redisUrl, {
                connectTimeout: 1500,
                commandTimeout: 2000,
                maxRetriesPerRequest: 0,
                autoResendUnfulfilledCommands: false,
              });
              redis.on("error", () => undefined);
            }
            admitted = await redis.eval(
              increment,
              1,
              namespace + ":" + day + ":" + owner,
              limit,
              (day + 1) * 86_400_000,
            );
          } catch {
            throw new VideoQuotaError(503, "Video quota service unavailable");
          }
          if (admitted !== 1)
            throw new VideoQuotaError(429, "Daily video generation quota exhausted");
          context.signal.throwIfAborted();
          return providerRequestContext.run(
            { ...context, disableRetries: true },
            () => provider.createTask(input),
          );
        },
      };
    },
    close() {
      redis?.disconnect();
    },
  };
}
