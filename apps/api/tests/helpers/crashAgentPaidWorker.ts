import { setTimeout as delay } from "node:timers/promises";
import { agentConfig, agentRedisConnection } from "../../src/agent/config";
import { RedisAgentRunRepository } from "../../src/agent/redisRepository";
import { startAgentWorker } from "../../src/agent/worker";
import { checkpointedSeedance } from "../../src/workflows/durableSeedance";

const connection = agentRedisConnection(true);
connection.on("error", (error) => console.error(error.message));
const config = agentConfig();
const repository = new RedisAgentRunRepository(connection, config);
const mode = process.env.FAULT_MODE;
const now = () => new Date().toISOString();

const provider = {
  name: "synthetic-agent-paid-provider",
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
  async pollTask(taskId: string) {
    await connection.incr(repository.key("polls"));
    return {
      taskId,
      status: "succeeded",
      resultUrl: "https://example.invalid/agent.mp4",
      createdAt: now(),
      updatedAt: now(),
    };
  },
};

const service = await startAgentWorker({
  repository,
  config,
  seedance: provider,
  onError: (error) => console.error(error),
  async execute(record, token, _lease, _signal) {
    const checkpointed = checkpointedSeedance(provider, {
      read: async (actionId) =>
        (await repository.read(record.runId))?.paidActions[actionId],
      save: (actionId, checkpoint) =>
        repository.savePaidAction(record.runId, token, actionId, checkpoint),
    });
    const input = {
      sceneId: "paid:scene",
      prompt: "synthetic",
      durationSeconds: 4,
      ratio: "16:9" as const,
    };
    if (mode === "ambiguous" || mode === "checkpoint") {
      await checkpointed.createTask(input);
      if (mode === "checkpoint") {
        await connection.set(repository.key("reached"), "submitted");
        await delay(60000);
      }
      return;
    }
    try {
      const result = await checkpointed.createTask(input);
      await repository.finish(
        record.runId,
        token,
        { answer: `done ${result.taskId}` },
        "completed",
      );
    } catch (error) {
      const reason =
        error instanceof Error && /ambiguous/i.test(error.message)
          ? "needs-reconciliation"
          : "tool-execution-failed";
      await repository.finish(
        record.runId,
        token,
        { answer: reason, fallbackReason: reason },
        "fallback",
      );
    }
  },
});
console.info("READY");
process.once("SIGTERM", () => {
  void service.close().finally(() => connection.disconnect());
});
