import { traceRun } from "../services/diagnostics";
import { randomUUID } from "node:crypto";
import { Worker, UnrecoverableError } from "bullmq";
import type { PlanningRunRecord } from "@bod/shared";
import { providerRequestContext } from "../providers/requestContext";
import { measureOperation } from "../services/observability";
import { buildCreativePipelineWithOptionalAi } from "../pipeline/creativeWithAi";
import { RedisPlanningRunRepository } from "./redisRepository";
import { planningConfig } from "./config";
import { executePlanningRun } from "./runtime";

export async function startPlanningWorker(options: {
  repository: RedisPlanningRunRepository;
  config: ReturnType<typeof planningConfig>;
  onError: (error: unknown) => void;
  execute?: (
    record: PlanningRunRecord,
    token: string,
    signal: AbortSignal,
  ) => Promise<void>;
}) {
  const { repository, config } = options;
  const controllers = new Set<AbortController>();
  const worker = new Worker(
    "planning",
    async (queued, bullToken) => traceRun("planning", queued.id!, async () => {
      const record = await repository.read(queued.id!);
      if (!record) throw new UnrecoverableError("Persisted planning run missing");
      if (["succeeded", "fallback", "failed"].includes(record.status)) return;
      if (!bullToken) throw new Error("Missing worker lease");
      const token = randomUUID();
      const lease = {
        key: repository.key(`planning:${record.runId}:lock`),
        token: bullToken,
      };
      await repository.claim(record.runId, token, lease);
      const claimed = (await repository.read(record.runId)) ?? record;
      const controller = new AbortController();
      controllers.add(controller);
      let checking = false;
      const watchdog = setInterval(
        () => {
          if (checking) return;
          checking = true;
          void repository.redis
            .get(lease.key)
            .then((value) => {
              if (value !== lease.token)
                controller.abort(new Error("Planning worker lease lost"));
            })
            .catch((error: unknown) => controller.abort(error))
            .finally(() => {
              checking = false;
            });
        },
        Math.min(1000, config.lockDuration / 3),
      );
      watchdog.unref();
      const run = () => options.execute
        ? options.execute(claimed, token, controller.signal)
        : executePlanningRun(repository, claimed, token, {
            run: (input, onEvent) =>
              buildCreativePipelineWithOptionalAi(input, onEvent),
          });
      try {
        await providerRequestContext.run(
          { signal: controller.signal, ownerId: claimed.ownerId },
          () => measureOperation("planning-run", run),
        );
      } finally {
        clearInterval(watchdog);
        controllers.delete(controller);
      }
    }),
    {
      connection: repository.redis,
      prefix: config.prefix,
      concurrency: config.concurrency,
      lockDuration: config.lockDuration,
      stalledInterval: config.stalledInterval,
      maxStalledCount: 2,
    },
  );
  worker.on("error", options.onError);
  let reconciling: Promise<void> | undefined;
  const reconcile = () => {
    if (reconciling) return reconciling;
    reconciling = (async () => {
      for (const runId of await repository.active()) {
        const failed = await repository.redis.zscore(
          repository.key("planning:failed"),
          runId,
        );
        if (!failed) continue;
        await repository
          .failUnleased(runId, "Planning run failed after stalled retries")
          .catch((error: unknown) => {
            if (!(error instanceof Error && /lease|terminal|version/i.test(error.message)))
              options.onError(error);
          });
      }
    })().finally(() => {
      reconciling = undefined;
    });
    return reconciling;
  };
  const timer = setInterval(() => {
    void reconcile().catch(options.onError);
  }, 1000);
  timer.unref();
  try {
    await worker.waitUntilReady();
    await reconcile();
  } catch (error) {
    clearInterval(timer);
    await worker.close(true);
    throw error;
  }
  return {
    worker,
    async close() {
      clearInterval(timer);
      for (const controller of controllers)
        controller.abort(new Error("Planning worker shutting down"));
      await worker.close();
      await reconciling?.catch(options.onError);
    },
  };
}
