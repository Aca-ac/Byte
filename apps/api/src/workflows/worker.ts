import { traceRun } from "../services/diagnostics";
import { randomUUID } from "node:crypto";
import { Worker, UnrecoverableError } from "bullmq";
import type { WorkflowJob } from "@bod/shared";
import type { SeedanceProvider } from "../providers/types";
import { providerRequestContext } from "../providers/requestContext";
import {
  defaultDownloadClip,
  processWorkflowJob,
  type WorkflowExecContext,
} from "../routes/video";
import { measureOperation } from "../services/observability";
import { VideoQuotaError } from "../services/videoQuota";
import { RedisWorkflowRepository } from "./redisRepository";
import { workflowConfig } from "./config";
import {
  AmbiguousSubmissionError,
  checkpointedSeedance,
} from "./durableSeedance";

export async function startWorkflowWorker(options: {
  repository: RedisWorkflowRepository;
  config: ReturnType<typeof workflowConfig>;
  seedance: SeedanceProvider;
  onError: (error: unknown) => void;
  execute?: (job: WorkflowJob, context: WorkflowExecContext) => Promise<void>;
}) {
  const { repository, config } = options;
  const controllers = new Set<AbortController>();
  const worker = new Worker(
    "video",
    async (queued, bullToken) => traceRun("workflows", queued.id!, async () => {
      const record = await repository.read(queued.id!);
      if (!record) throw new UnrecoverableError("Persisted workflow missing");
      if (record.job.status.status === "failed")
        throw new UnrecoverableError(
          record.job.status.failureReason ?? "Workflow failed",
        );
      if (["succeeded", "fallback"].includes(record.job.status.status)) return;
      if (!bullToken) throw new Error("Missing worker lease");
      const token = randomUUID();
      const lease = {
        key: repository.key(`video:${queued.id}:lock`),
        token: bullToken,
      };
      await repository.claim(record.job.jobId, token, lease);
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
                controller.abort(new Error("Worker lease lost"));
            })
            .catch((error: unknown) => controller.abort(error))
            .finally(() => {
              checking = false;
            });
        },
        Math.min(1000, config.lockDuration / 3),
      );
      watchdog.unref();
      const context: WorkflowExecContext = {
        durable: true,
        signal: controller.signal,
        ownerId: record.job.ownerId ?? "demo",
        seedance: checkpointedSeedance(options.seedance, {
          read: async (sceneId) =>
            (await repository.read(record.job.jobId))?.checkpoints[sceneId],
          save: (sceneId, checkpoint) =>
            repository.saveCheckpoint(
              record.job.jobId,
              token,
              sceneId,
              checkpoint,
            ),
        }),
        downloadClip: defaultDownloadClip,
        pollIntervalMs: 3000,
        pollTimeoutMs: 600000,
        notify: (patch, message) =>
          repository.update(record.job.jobId, token, patch, message),
      };
      try {
        await providerRequestContext.run(
          { signal: controller.signal, ownerId: context.ownerId },
          () =>
            measureOperation("workflow", () =>
              options.execute
                ? options.execute(record.job, context)
                : processWorkflowJob({
                    jobId: record.job.jobId,
                    scenePlans: record.job.scenePlans,
                    ctx: context,
                  }),
            ),
        );
      } catch (error) {
        if (controller.signal.aborted) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        const fatal = error instanceof AmbiguousSubmissionError || error instanceof VideoQuotaError;
        if (fatal || queued.attemptsMade + 1 >= (queued.opts.attempts ?? 1)) {
          await repository.update(
            record.job.jobId,
            token,
            {
              status: {
                status: "failed",
                progress: 0,
                failureReason: reason,
                updatedAt: new Date().toISOString(),
              },
            },
            reason,
          );
        } else {
          await repository.update(
            record.job.jobId,
            token,
            {
              status: {
                status: "queued",
                progress: 0,
                updatedAt: new Date().toISOString(),
              },
            },
            `安全重试: ${reason}`,
          );
        }
        if (fatal) throw new UnrecoverableError(reason);
        throw error;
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
      for (const id of await repository.active()) {
        const reason = await repository.redis.hget(
          repository.key(`video:${id}`),
          "failedReason",
        );
        if (
          reason &&
          (await repository.redis.zscore(repository.key("video:failed"), id))
        ) {
          await repository.failUnleased(id, reason).catch((error: unknown) => {
            if (
              !(
                error instanceof Error &&
                /lease|terminal|version/i.test(error.message)
              )
            )
              options.onError(error);
          });
        }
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
        controller.abort(new Error("Worker shutting down"));
      await worker.close();
      await reconciling?.catch(options.onError);
    },
  };
}
