import {
  AgentDecisionSchema,
  AgentInputSchema,
  AgentObservationSchema,
  AgentResultSchema,
  type AgentInput,
  type AgentTool,
  type AgentTrace,
} from "@bod/shared";
import { providerRequestContext } from "../providers/requestContext";
import { compactContext } from "../providers/promptContext";

export async function runAgent(
  input: AgentInput,
  dependencies: {
    decide: (context: {
      objective: string;
      observations: AgentTrace[];
    }) => Promise<unknown>;
    execute: (tool: AgentTool) => Promise<unknown>;
  },
) {
  const parsed = AgentInputSchema.parse(input);
  const trace: AgentTrace[] = [];
  for (let round = 0; round < 4; round += 1) {
    providerRequestContext.getStore()?.signal.throwIfAborted();
    const decision = AgentDecisionSchema.parse(
      await dependencies.decide(
        compactContext(
          { objective: parsed.objective, observations: trace },
          24_000,
        ),
      ),
    );
    providerRequestContext.getStore()?.signal.throwIfAborted();
    if (decision.type === "finish")
      return AgentResultSchema.parse({
        status: "completed",
        answer: decision.answer,
        trace,
      });
    if (decision.name === "call_seedance" && !parsed.allowVideoGeneration)
      throw new Error("Video generation permission is required in the request");
    const result = AgentObservationSchema.parse(
      await dependencies.execute(decision),
    );
    providerRequestContext.getStore()?.signal.throwIfAborted();
    if (result.name !== decision.name)
      throw new Error("Tool observation mismatch");
    trace.push({ decision, result });
  }
  return AgentResultSchema.parse({
    status: "budget-exhausted",
    answer: "已达到工具预算，请查看已完成的观察。",
    trace,
  });
}
