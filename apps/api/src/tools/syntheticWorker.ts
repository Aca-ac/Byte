import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { createMockSeedanceProvider } from "../providers/mockSeedanceProvider";
import { workflowConfig } from "../workflows/config";
import { RedisWorkflowRepository } from "../workflows/redisRepository";
import { startWorkflowWorker } from "../workflows/worker";

if (process.env.SYNTHETIC_WORKFLOW_LOAD !== "true")
  throw new Error("Synthetic worker requires explicit load harness opt-in");
const redis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
redis.on("error", (error) => console.error(error.message));
const config = workflowConfig();
const repository = new RedisWorkflowRepository(redis, config);
const service = await startWorkflowWorker({
  repository,
  config,
  seedance: createMockSeedanceProvider(),
  onError: (error) => console.error(error),
  async execute(job, context) {
    const startedAt = Date.now();
    await redis.eval(
      "local running=redis.call('INCR',KEYS[1]); local old=tonumber(redis.call('GET',KEYS[2]) or '0'); if running>old then redis.call('SET',KEYS[2],running) end; return running",
      2,
      repository.key("synthetic:running"),
      repository.key("synthetic:max"),
    );
    try {
      await delay(200, undefined, { signal: context.signal });
      await context.notify!(
        {
          status: {
            status: "succeeded",
            progress: 100,
            updatedAt: new Date().toISOString(),
          },
        },
        "Synthetic task completed; no media generated",
      );
      await redis.rpush(
        repository.key("synthetic:samples"),
        JSON.stringify({
          jobId: job.jobId,
          submittedAt: Date.parse(job.createdAt),
          startedAt,
          completedAt: Date.now(),
          workerRssBytes: process.memoryUsage().rss,
        }),
      );
    } finally {
      await redis.decr(repository.key("synthetic:running"));
    }
  },
});
console.info("READY");
process.once("SIGTERM", () => {
  void service.close().finally(() => redis.disconnect());
});
