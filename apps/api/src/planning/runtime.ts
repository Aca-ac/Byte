import type {
  CreativePipelineResult,
  CreativeStreamEvent,
  PlanningRunInput,
  PlanningRunRecord,
} from "@bod/shared";
import type { PlanningRunRepository } from "./repository";

export interface PlanningRuntimeDeps {
  run(
    input: PlanningRunInput,
    onEvent: (event: CreativeStreamEvent) => Promise<void>,
  ): Promise<CreativePipelineResult>;
}

/**
 * 执行一次 canonical 规划。模型阶段/场景事件落库，最终结果与终态一并落库。
 * 规划管道内部已处理确定性回退，因此正常返回必有有效结果（succeeded 或 fallback）。
 */
export async function executePlanningRun(
  repository: PlanningRunRepository,
  record: PlanningRunRecord,
  token: string,
  dependencies: PlanningRuntimeDeps,
): Promise<void> {
  const onEvent = async (event: CreativeStreamEvent) => {
    await repository.appendEvent(record.runId, token, event);
  };
  const result = await dependencies.run(record.input, onEvent);
  const status = result.run.status === "fallback" ? "fallback" : "succeeded";
  await repository.finish(record.runId, token, result, status);
}
