import { setTimeout as delay } from "node:timers/promises";
import { AgentTraceSchema } from "@bod/shared";
import { agentConfig, agentRedisConnection } from "../../src/agent/config";
import { RedisAgentRunRepository } from "../../src/agent/redisRepository";
import { startAgentWorker } from "../../src/agent/worker";
import { executeAgentRun } from "../../src/agent/runtime";

const connection = agentRedisConnection(true);
connection.on("error", (error) => console.error(error.message));
const config = agentConfig();
const repository = new RedisAgentRunRepository(connection, config);
const mode = process.env.FAULT_MODE;

function makeObservation(index: number) {
  return AgentTraceSchema.parse({
    observationId: `obs-${index}`,
    decision: { name: "list_candidate_materials", arguments: {} },
    result: {
      name: "list_candidate_materials",
      candidates: [],
      requiredAssetTypes: [],
      allowVideoGeneration: false,
      maxPaidCalls: 0,
    },
  });
}

const service = await startAgentWorker({
  repository,
  config,
  onError: (error) => console.error(error),
  async execute(record, token, lease, _signal) {
    if (mode === "observe-1" || mode === "observe-2") {
      const target = mode === "observe-1" ? 1 : 2;
      let count = record.observations.length;
      while (count < target) {
        await repository.observe(
          record.runId,
          token,
          makeObservation(count + 1),
          count + 1,
        );
        count += 1;
      }
      await connection.set(repository.key("reached"), "observed");
      await delay(60000);
      return;
    }
    await executeAgentRun(repository, record, token, lease, {
      decide: async () => ({
        type: "tool",
        name: "list_candidate_materials",
        arguments: {},
        reason: "查看候选素材",
        evidence: [],
      }),
      execute: async () => ({
        name: "list_candidate_materials",
        candidates: [],
        requiredAssetTypes: [],
        allowVideoGeneration: false,
        maxPaidCalls: 0,
      }),
    });
  },
});
console.info("READY");
process.once("SIGTERM", () => {
  void service.close().finally(() => connection.disconnect());
});
