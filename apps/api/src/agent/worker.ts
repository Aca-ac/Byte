import { traceRun } from "../services/diagnostics";
import { randomUUID } from "node:crypto";
import { Worker, UnrecoverableError } from "bullmq";
import type { AgentRunRecord } from "@bod/shared";
import type { SeedanceProvider } from "../providers/types";
import { providerRequestContext } from "../providers/requestContext";
import { measureOperation } from "../services/observability";
import { createAgentDecide } from "../services/agentDecide";
import { createAgentToolExecutor } from "../services/agentToolRegistry";
import { checkpointedSeedance } from "../workflows/durableSeedance";
import { RedisAgentRunRepository } from "./redisRepository";
import { agentConfig } from "./config";
import { executeAgentRun } from "./runtime";

export async function startAgentWorker(options: {
  repository: RedisAgentRunRepository;
  config: ReturnType<typeof agentConfig>;
  seedance?: SeedanceProvider;
  onError: (error: unknown) => void;
  execute?: (
    record: AgentRunRecord,
    token: string,
    lease: { key: string; token: string },
    signal: AbortSignal,
  ) => Promise<void>;
}) {
  const { repository, config } = options;
  const controllers = new Set<AbortController>();
  const worker = new Worker(
    "agent",
    async (queued, bullToken) => traceRun("agent", queued.id!, async () => {
      const record = await repository.read(queued.id!);
      if (!record)
        throw new UnrecoverableError("Persisted agent run missing");
      if (["completed", "fallback", "failed"].includes(record.status)) return;
      if (!bullToken) throw new Error("Missing worker lease");
      const token = randomUUID();
      const lease = {
        key: repository.key(`agent:${record.runId}:lock`),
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
                controller.abort(new Error("Agent worker lease lost"));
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
        ? options.execute(claimed, token, lease, controller.signal)
        : (async () => {
            const seedance = options.seedance
              ? checkpointedSeedance(options.seedance, {
                  read: async (actionId) =>
                    (await repository.read(claimed.runId))?.paidActions[actionId],
                  save: (actionId, checkpoint) =>
                    repository.savePaidAction(
                      claimed.runId,
                      token,
                      actionId,
                      checkpoint,
                    ),
                })
              : undefined;
            const executor = createAgentToolExecutor({
              input: claimed.input,
              owner: claimed.ownerId,
              signal: controller.signal,
              requestId: claimed.runId,
              submitVideo: async (args) => {
                if (!seedance)
                  throw new Error("paid tool requires a configured provider");
                const actionId = `paid:${claimed.input.scene?.id ?? claimed.runId}`;
                const result = await seedance.createTask({
                  sceneId: actionId,
                  prompt: args.prompt,
                  durationSeconds: args.durationSeconds,
                  ratio: "16:9",
                });
                return { jobId: result.taskId, status: result.status };
              },
            });
            await executeAgentRun(repository, claimed, token, lease, {
              decide: createAgentDecide(claimed.input),
              execute: executor.execute,
            });
          })();
      try {
        await providerRequestContext.run(
          { signal: controller.signal, ownerId: claimed.ownerId },
          () => measureOperation("agent-run", run),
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
        // 仅当 BullMQ 已把任务判为失败（超过 stalled 重试）时才接管，
        // 避免与正常的 stalled 重投竞争。runId 即 BullMQ jobId。
        const failed = await repository.redis.zscore(
          repository.key("agent:failed"),
          runId,
        );
        if (!failed) continue;
        await repository
          .failUnleased(runId, "Agent run failed after stalled retries")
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
        controller.abort(new Error("Agent worker shutting down"));
      await worker.close();
      await reconciling?.catch(options.onError);
    },
  };
}
