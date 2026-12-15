import {
  compareRuleVsAgent,
  developmentCases,
  mockRuleDecide,
} from "./agentCompareEval";

function meanStd(values: number[]) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return {
    mean: Number(mean.toFixed(3)),
    std: Number(Math.sqrt(variance).toFixed(3)),
  };
}

const runsPerCase = Number(process.env.AGENT_EVAL_RUNS ?? 3);
const result = await compareRuleVsAgent(
  developmentCases,
  (c) => mockRuleDecide(c),
  runsPerCase,
);

const report = {
  scope: "开发集 harness 自检（mock 决策，非真实模型）",
  samples: developmentCases.length,
  runsPerCase,
  threshold: result.threshold,
  rule: {
    weightedScore: result.rule.weightedScore,
    decisionType: result.rule.decisionType,
    assetMatch: result.rule.assetMatch,
    hallucinations: result.rule.hallucinations,
    disallowedDecisions: result.rule.disallowedDecisions,
  },
  agent: {
    weightedScore: result.agent.weightedScore,
    decisionType: result.agent.decisionType,
    assetMatch: result.agent.assetMatch,
    hallucinations: result.agent.hallucinations,
    disallowedDecisions: result.agent.disallowedDecisions,
  },
  perCase: result.perCase.map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    ruleScore: entry.ruleScore,
    agent: meanStd(entry.agentScores),
  })),
  decision: result.ruleWins
    ? "维持主流程规则方案（Agent 未超门槛或无法评估）"
    : "Agent 超过上线门槛（需留出集复核后确认）",
};

console.log(JSON.stringify(report, null, 2));
