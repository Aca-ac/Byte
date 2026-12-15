import { Queue } from "bullmq";
import { RedisAgentRunRepository } from "./redisRepository";
import { agentConfig, agentRedisConnection } from "./config";

export class DurableAgentQueue {
  readonly queue: Queue;
  private dispatching?: Promise<void>;
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    readonly repository: RedisAgentRunRepository,
    readonly config: ReturnType<typeof agentConfig>,
  ) {
    this.queue = new Queue("agent", {
      connection: repository.redis,
      prefix: config.prefix,
      defaultJobOptions: {
        attempts: config.attempts,
        backoff: { type: "exponential", delay: 1000, jitter: 0.5 },
        removeOnComplete: { age: config.retentionSeconds },
        removeOnFail: { age: config.retentionSeconds },
      },
    });
  }
  async start(onError: (error: unknown) => void): Promise<void> {
    this.queue.on("error", onError);
    await this.repository.redis.ping();
    await this.queue.setGlobalConcurrency(this.config.concurrency);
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
        await this.queue.add("agent-run", { runId }, { jobId: runId });
        await this.repository.published(runId);
      }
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

export async function openDurableAgentQueue(
  onError: (error: unknown) => void,
) {
  const config = agentConfig();
  const connection = agentRedisConnection();
  connection.on("error", onError);
  const repository = new RedisAgentRunRepository(connection, config);
  const queue = new DurableAgentQueue(repository, config);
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
