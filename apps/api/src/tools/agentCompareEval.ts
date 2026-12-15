import { performance } from "node:perf_hooks";
import type { GapDecision, GapEvaluationCase } from "@bod/shared";
import { runAgent } from "../services/agent";
import { evaluateGap, summarizeGaps } from "./agentEvaluation";
import { developmentCases, runRuleBaseline } from "./agentRuleBaseline";

export type AgentDecide = (context: {
  objective: string;
  observations: unknown[];
}) => Promise<unknown>;

/** 确定性规则决策（付费感知版），供 harness 校验与规则侧对照。 */
export function ruleDecision(c: GapEvaluationCase): GapDecision {
  const best = [...c.materials].sort((a, b) => b.strength - a.strength)[0];
  if (best && best.strength >= 0.4) return { type: "reuse", assetId: best.id };
  if (best) return { type: "reuse", assetId: best.id };
  if (c.allowVideoGeneration && c.maxPaidCalls >= 1)
    return { type: "paid-generation" };
  return { type: "subtitle-card" };
}

/** 用 agent 循环跑一个 gap 案例，产出可评分的一次运行。 */
export async function runAgentCandidate(
  c: GapEvaluationCase,
  decide: AgentDecide,
) {
  const started = performance.now();
  const result = await runAgent(
    {
      objective: `为「${c.sceneId}」选择素材缺口处理`,
      allowVideoGeneration: c.allowVideoGeneration,
      maxPaidCalls: c.maxPaidCalls,
      candidateMaterials: c.materials,
    },
    {
      decide,
      execute: async () => {
        throw new Error("candidate decide does not call tools");
      },
    },
  );
  return evaluateGap(c, {
    decision: result.gapDecision,
    elapsedMs: performance.now() - started,
  });
}

export interface CompareResult {
  rule: ReturnType<typeof summarizeGaps>;
  agent: ReturnType<typeof summarizeGaps>;
  perCase: Array<{
    id: string;
    kind: string;
    ruleScore: number;
    agentScores: number[];
  }>;
  threshold: number;
  ruleWins: boolean;
}

export async function compareRuleVsAgent(
  cases: GapEvaluationCase[],
  decideFor: (c: GapEvaluationCase) => AgentDecide,
  runsPerCase = 3,
): Promise<CompareResult> {
  const ruleResults = cases.map((c) =>
    runRuleBaseline(c),
  );
  const agentResults: ReturnType<typeof evaluateGap>[] = [];
  const perCase: CompareResult["perCase"] = [];
  for (const c of cases) {
    const agentScores: number[] = [];
    const decide = decideFor(c);
    for (let run = 0; run < runsPerCase; run += 1) {
      const scored = await runAgentCandidate(c, decide);
      agentResults.push(scored);
      agentScores.push(scored.score);
    }
    const ruleScore =
      ruleResults.find((r) => r.id === c.id)?.score ?? 0;
    perCase.push({ id: c.id, kind: c.kind, ruleScore, agentScores });
  }
  const rule = summarizeGaps(ruleResults);
  const agent = summarizeGaps(agentResults);
  const threshold = 0.15;
  const ruleWins =
    agent.weightedScore.ratio === null ||
    rule.weightedScore.ratio === null ||
    agent.weightedScore.ratio < rule.weightedScore.ratio + threshold;
  return { rule, agent, perCase, threshold, ruleWins };
}

/** 确定性 mock decide：直接按规则决策，供 harness 自检（非真实模型）。 */
export function mockRuleDecide(c: GapEvaluationCase): AgentDecide {
  const decision = ruleDecision(c);
  return async () => ({
    type: "finish",
    answer: `确定性决策：${decision.type}`,
    reason: "mock 规则策略（仅用于 harness 自检，非真实模型）",
    evidence: [],
    gapDecision: decision,
  });
}

export { developmentCases };
