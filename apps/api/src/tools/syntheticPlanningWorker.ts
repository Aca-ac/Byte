import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { demoCases } from "@bod/shared";
import { buildCreativePipelineWithOptionalAi } from "../pipeline/creativeWithAi";
import { planningConfig } from "../planning/config";
import { RedisPlanningRunRepository } from "../planning/redisRepository";
import { startPlanningWorker } from "../planning/worker";

if (process.env.SYNTHETIC_PLANNING_LOAD !== "true")
  throw new Error("Synthetic planning worker requires explicit load harness opt-in");
const latencyMs = Number(process.env.SYNTHETIC_LATENCY_MS ?? 500);
const redis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
redis.on("error", (error) => console.error(error.message));
const config = planningConfig();
const repository = new RedisPlanningRunRepository(redis, config);

// 启动时用确定性规划器（无模型/付费调用）构造一个合法结果，供压测复用。
const sample = await buildCreativePipelineWithOptionalAi({
  structure: demoCases[0].structure,
  brief: demoCases[0].brief,
  materials: demoCases[0].materials,
});

const service = await startPlanningWorker({
  repository,
  config,
  onError: (error) => console.error(error),
  async execute(record, token, signal) {
    const startedAt = Date.now();
    await redis.eval(
      "local running=redis.call('INCR',KEYS[1]); local old=tonumber(redis.call('GET',KEYS[2]) or '0'); if running>old then redis.call('SET',KEYS[2],running) end; return running",
      2,
      repository.key("synthetic:running"),
      repository.key("synthetic:max"),
    );
    try {
      await delay(latencyMs, undefined, { signal });
      await repository.finish(
        record.runId,
        token,
        sample,
        sample.run.status === "fallback" ? "fallback" : "succeeded",
      );
      await redis.rpush(
        repository.key("synthetic:samples"),
        JSON.stringify({
          runId: record.runId,
          submittedAt: Date.parse(record.createdAt),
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
