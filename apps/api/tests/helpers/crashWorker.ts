import { setTimeout as delay } from "node:timers/promises";
import { redisConnection, workflowConfig } from "../../src/workflows/config";
import { RedisWorkflowRepository } from "../../src/workflows/redisRepository";
import { startWorkflowWorker } from "../../src/workflows/worker";

const connection = redisConnection(true);
connection.on("error", (error) => console.error(error.message));
const config = workflowConfig();
const repository = new RedisWorkflowRepository(connection, config);
const mode = process.env.FAULT_MODE;
const now = () => new Date().toISOString();
const service = await startWorkflowWorker({
  repository,
  config,
  onError: (error) => console.error(error),
  seedance: {
    name: "synthetic-crash-provider",
    async createTask() {
      await connection.incr(repository.key("creates"));
      if (mode === "ambiguous") {
        await connection.set(repository.key("reached"), "submitting");
        await delay(60000);
      }
      return {
        taskId: "saved-supplier-id",
        status: "queued",
        createdAt: now(),
        updatedAt: now(),
      };
    },
    async pollTask(taskId) {
      await connection.incr(repository.key("polls"));
      return {
        taskId,
        status: "succeeded",
        resultUrl: "https://example.invalid/synthetic.mp4",
        createdAt: now(),
        updatedAt: now(),
      };
    },
  },
  async execute(job, context) {
    if (mode === "stall") {
      await connection.set(repository.key("reached"), "stalled");
      await delay(60000);
      return;
    }
    await context.seedance.createTask({
      sceneId: "scene",
      prompt: "synthetic",
      durationSeconds: 4,
      ratio: "16:9",
    });
    if (mode === "checkpoint") {
      await connection.set(repository.key("reached"), "submitted");
      await delay(60000);
    }
    await context.notify!(
      { status: { status: "succeeded", progress: 100, updatedAt: now() } },
      `Synthetic recovery ${job.jobId}`,
    );
  },
});
console.info("READY");
process.once("SIGTERM", () => {
  void service.close().finally(() => connection.disconnect());
});
