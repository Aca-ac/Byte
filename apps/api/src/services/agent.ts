import { traceFallback } from "./diagnostics";
import {
  AgentDecisionSchema,
  AgentInputSchema,
  AgentObservationSchema,
  AgentResultSchema,
  AgentToolSchema,
  type AgentInput,
  type AgentObservation,
  type AgentResult,
  type AgentTool,
  type AgentTrace,
} from "@bod/shared";
import { providerRequestContext } from "../providers/requestContext";
import { compactContext } from "../providers/promptContext";
import { AGENT_TOOL_CAPABILITIES } from "./agentToolRegistry";
import { verifyEvidence, verifyGapDecision } from "./agentVerifier";
import { VideoQuotaError } from "./videoQuota";

export interface AgentDependencies {
  decide: (context: {
    objective: string;
    observations: AgentTrace[];
  }) => Promise<unknown>;
  execute: (tool: AgentTool) => Promise<unknown>;
  fallback?: (reason: string) => Promise<{
    answer: string;
    gapDecision?: AgentResult["gapDecision"];
  }>;
}

async function resolveFallback(
  dependencies: AgentDependencies,
  trace: AgentTrace[],
  reason: string,
): Promise<AgentResult> {
  traceFallback(reason);
  const fallback = dependencies.fallback
    ? await dependencies.fallback(reason)
    : undefined;
  return AgentResultSchema.parse({
    status: "fallback",
    answer: fallback?.answer ?? `未能在预算内完成，已走确定性回退（${reason}）。`,
    trace,
    gapDecision: fallback?.gapDecision,
    fallbackReason: reason,
  });
}

export async function runAgent(
  input: AgentInput,
  dependencies: AgentDependencies,
): Promise<AgentResult> {
  const parsed = AgentInputSchema.parse(input);
  const trace: AgentTrace[] = [];
  for (let round = 0; round < 4; round += 1) {
    providerRequestContext.getStore()?.signal.throwIfAborted();

    let decision;
    try {
      decision = AgentDecisionSchema.parse(
        await dependencies.decide(
          compactContext(
            { objective: parsed.objective, observations: trace },
            24_000,
          ),
        ),
      );
    } catch {
      return resolveFallback(dependencies, trace, "unparseable-decision");
    }
    providerRequestContext.getStore()?.signal.throwIfAborted();

    if (decision.type === "finish") {
      const evidenceErrors = verifyEvidence(decision.evidence, trace);
      if (evidenceErrors.length > 0)
        return resolveFallback(
          dependencies,
          trace,
          `evidence-mismatch: ${evidenceErrors[0]}`,
        );
      const supportErrors = verifyGapDecision(decision.gapDecision, parsed);
      if (supportErrors.length > 0)
        return resolveFallback(
          dependencies,
          trace,
          `invalid-decision: ${supportErrors[0]}`,
        );
      return AgentResultSchema.parse({
        status: "completed",
        answer: decision.answer,
        trace,
        gapDecision: decision.gapDecision,
      });
    }

    const tool = AgentToolSchema.parse(decision);
    const capability = AGENT_TOOL_CAPABILITIES[tool.name];
    if (capability === "side-effect-cost") {
      if (!parsed.allowVideoGeneration)
        return resolveFallback(
          dependencies,
          trace,
          "unauthorized-paid-tool",
        );
      if (parsed.maxPaidCalls < 1)
        return resolveFallback(dependencies, trace, "paid-budget-exhausted");
    }
    const evidenceErrors = verifyEvidence(decision.evidence, trace);
    if (evidenceErrors.length > 0)
      return resolveFallback(
        dependencies,
        trace,
        `evidence-mismatch: ${evidenceErrors[0]}`,
      );

    let result: AgentObservation;
    try {
      result = AgentObservationSchema.parse(await dependencies.execute(tool));
    } catch (error) {
      if (error instanceof VideoQuotaError)
        return resolveFallback(
          dependencies,
          trace,
          error.statusCode === 429 ? "video-quota-exhausted" : "video-quota-unavailable",
        );
      return resolveFallback(dependencies, trace, "tool-execution-failed");
    }
    providerRequestContext.getStore()?.signal.throwIfAborted();

    if (result.name !== tool.name)
      return resolveFallback(
        dependencies,
        trace,
        "observation-mismatch",
      );
    trace.push({
      observationId: `obs-${trace.length + 1}`,
      decision: tool,
      result,
    });
  }
  return resolveFallback(dependencies, trace, "budget-exhausted");
}
