import { setTimeout as delay } from "node:timers/promises";
import { planningConfig, planningRedisConnection } from "../../src/planning/config";
import { RedisPlanningRunRepository } from "../../src/planning/redisRepository";
import { startPlanningWorker } from "../../src/planning/worker";

const connection = planningRedisConnection(true);
connection.on("error", (error) => console.error(error.message));
const config = planningConfig();
const repository = new RedisPlanningRunRepository(connection, config);
const mode = process.env.FAULT_MODE;

const service = await startPlanningWorker({
  repository,
  config,
  onError: (error) => console.error(error),
  execute:
    mode === "stall"
      ? async (record, token, _signal) => {
          await repository.appendEvent(record.runId, token, {
            type: "stage",
            payload: "material-understanding",
          });
          await connection.set(repository.key("reached"), "stalled");
          await delay(60000);
        }
      : undefined,
});
console.info("READY");
process.once("SIGTERM", () => {
  void service.close().finally(() => connection.disconnect());
});
