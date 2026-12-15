import { Queue } from "bullmq";
import { RedisPlanningRunRepository } from "./redisRepository";
import { planningConfig, planningRedisConnection } from "./config";
import { registerQueueMetrics } from "../services/observability";

export class DurablePlanningQueue {
  readonly queue: Queue;
  private dispatching?: Promise<void>;
  private timer?: ReturnType<typeof setInterval>;
  private snapshot = { running: 0, waiting: 0 };
  constructor(
    readonly repository: RedisPlanningRunRepository,
    readonly config: ReturnType<typeof planningConfig>,
  ) {
    this.queue = new Queue("planning", {
      connection: repository.redis,
      prefix: config.prefix,
      defaultJobOptions: {
        attempts: config.attempts,
        backoff: { type: "exponential", delay: 1000, jitter: 0.5 },
        removeOnComplete: { age: config.retentionSeconds },
        removeOnFail: { age: config.retentionSeconds },
      },
    });
    registerQueueMetrics("durable-planning", () => this.snapshot);
  }
  async start(onError: (error: unknown) => void): Promise<void> {
    this.queue.on("error", onError);
    await this.repository.redis.ping();
    await this.queue.setGlobalConcurrency(this.config.concurrency);
    await this.queue.setGlobalRateLimit(this.config.startsPerSecond, 1000);
    await this.dispatch();
    this.timer = setInterval(() => {
      void this.dispatch().catch(onError);
    }, 500);
    this.timer.unref();
  }
  dispatch(): Promise<void> {
    if (this.dispatching) return this.dispatching;
    this.dispatching = (async () => {
      const ids = await this.repository.pending();
      for (const runId of ids.slice(0, 200)) {
        await this.queue.add("planning-run", { runId }, { jobId: runId });
        await this.repository.published(runId);
      }
      const [running, outstanding] = await Promise.all([
        this.queue.getActiveCount(),
        this.repository.outstanding(),
      ]);
      this.snapshot = { running, waiting: Math.max(0, outstanding - running) };
    })().finally(() => {
      this.dispatching = undefined;
    });
    return this.dispatching;
  }
  async close(): Promise<void> {
    clearInterval(this.timer);
    await this.dispatching?.catch(() => undefined);
    await this.queue.close();
  }
}

export async function openDurablePlanningQueue(
  onError: (error: unknown) => void,
) {
  const config = planningConfig();
  const connection = planningRedisConnection();
  connection.on("error", onError);
  const repository = new RedisPlanningRunRepository(connection, config);
  const queue = new DurablePlanningQueue(repository, config);
  try {
    await queue.start(onError);
  } catch (error) {
    await queue.close();
    connection.disconnect();
    throw error;
  }
  return {
    repository,
    queue,
    close: async () => {
      await queue.close();
      connection.disconnect();
    },
  };
}
