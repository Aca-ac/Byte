import { traceFallback } from "../services/diagnostics";
import {
  AgentDecisionSchema,
  AgentObservationSchema,
  AgentToolSchema,
  type AgentObservation,
  type AgentRunRecord,
  type AgentTool,
  type AgentTrace,
} from "@bod/shared";
import { providerRequestContext } from "../providers/requestContext";
import { compactContext } from "../providers/promptContext";
import { AGENT_TOOL_CAPABILITIES } from "../services/agentToolRegistry";
import { verifyEvidence, verifyGapDecision } from "../services/agentVerifier";
import { agentRuleFallback } from "../services/agentFallback";
import { AmbiguousSubmissionError } from "../workflows/durableSeedance";
import { VideoQuotaError } from "../services/videoQuota";
import type { AgentLease, AgentRunRepository } from "./repository";

export interface AgentRuntimeDeps {
  decide(context: {
    objective: string;
    observations: AgentTrace[];
  }): Promise<unknown>;
  execute(tool: AgentTool): Promise<unknown>;
}

async function finishFallback(
  repository: AgentRunRepository,
  record: AgentRunRecord,
  token: string,
  reason: string,
) {
  traceFallback(reason);
  const rule = agentRuleFallback(record.input);
  await repository.finish(
    record.runId,
    token,
    {
      answer: rule.answer,
      gapDecision: rule.gapDecision,
      fallbackReason: reason,
    },
    "fallback",
  );
}

/**
 * 可恢复的 Agent 执行循环。从 record.observations 与 record.round 续跑，
 * 每完成一次只读观察就落一次检查点；只读动作按工具契约可安全重放。
 * 付费副作用动作（side-effect-cost）在第 2 阶段不进入持久恢复路径。
 */
export async function executeAgentRun(
  repository: AgentRunRepository,
  record: AgentRunRecord,
  token: string,
  _lease: AgentLease,
  dependencies: AgentRuntimeDeps,
): Promise<void> {
  let observations = record.observations;
  for (let round = record.round; round < 4; round += 1) {
    providerRequestContext.getStore()?.signal.throwIfAborted();

    let decision;
    try {
      decision = AgentDecisionSchema.parse(
        await dependencies.decide(
          compactContext(
            { objective: record.input.objective, observations },
            24_000,
          ),
        ),
      );
    } catch {
      await finishFallback(repository, record, token, "unparseable-decision");
      return;
    }
    providerRequestContext.getStore()?.signal.throwIfAborted();

    if (decision.type === "finish") {
      const evidenceErrors = verifyEvidence(decision.evidence, observations);
      if (evidenceErrors.length > 0) {
        await finishFallback(
          repository,
          record,
          token,
          `evidence-mismatch: ${evidenceErrors[0]}`,
        );
        return;
      }
      const supportErrors = verifyGapDecision(decision.gapDecision, record.input);
      if (supportErrors.length > 0) {
        await finishFallback(
          repository,
          record,
          token,
          `invalid-decision: ${supportErrors[0]}`,
        );
        return;
      }
      await repository.finish(
        record.runId,
        token,
        { answer: decision.answer, gapDecision: decision.gapDecision },
        "completed",
      );
      return;
    }

    const tool = AgentToolSchema.parse(decision);
    if (AGENT_TOOL_CAPABILITIES[tool.name] === "side-effect-cost") {
      if (!record.input.allowVideoGeneration) {
        await finishFallback(repository, record, token, "unauthorized-paid-tool");
        return;
      }
      if (record.input.maxPaidCalls < 1) {
        await finishFallback(repository, record, token, "paid-budget-exhausted");
        return;
      }
    }
    const evidenceErrors = verifyEvidence(decision.evidence, observations);
    if (evidenceErrors.length > 0) {
      await finishFallback(
        repository,
        record,
        token,
        `evidence-mismatch: ${evidenceErrors[0]}`,
      );
      return;
    }

    let result: AgentObservation;
    try {
      result = AgentObservationSchema.parse(await dependencies.execute(tool));
    } catch (error) {
      if (error instanceof AmbiguousSubmissionError) {
        await finishFallback(repository, record, token, "needs-reconciliation");
        return;
      }
      if (error instanceof VideoQuotaError) {
        await finishFallback(
          repository,
          record,
          token,
          error.statusCode === 429 ? "video-quota-exhausted" : "video-quota-unavailable",
        );
        return;
      }
      await finishFallback(repository, record, token, "tool-execution-failed");
      return;
    }
    providerRequestContext.getStore()?.signal.throwIfAborted();
    if (result.name !== tool.name) {
      await finishFallback(repository, record, token, "observation-mismatch");
      return;
    }
    const observation: AgentTrace = {
      observationId: `obs-${observations.length + 1}`,
      decision: tool,
      result,
    };
    observations = [...observations, observation];
    await repository.observe(record.runId, token, observation, round + 1);
  }
  await finishFallback(repository, record, token, "budget-exhausted");
}
