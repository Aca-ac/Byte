import type { AgentParsedInput, GapDecision } from "@bod/shared";

function deterministicGapDecision(input: AgentParsedInput): GapDecision {
  const required = input.scene?.requiredAssetTypes ?? [];
  const best = input.candidateMaterials
    .filter((asset) => required.includes(asset.type))
    .sort((a, b) => b.strength - a.strength)[0];
  if (best) return { type: "reuse", assetId: best.id };
  return { type: "subtitle-card" };
}

/**
 * 付费禁用的确定性回退：模型输出不可解析、证据校验失败、
 * 决策无效或预算耗尽时走这里。该路径永不发起付费生成。
 */
export function agentRuleFallback(input: AgentParsedInput): {
  answer: string;
  gapDecision?: GapDecision;
} {
  if (!input.scene) {
    return { answer: "无法在预算内完成决策，已返回确定性回退。" };
  }
  const decision = deterministicGapDecision(input);
  const answer =
    decision.type === "reuse"
      ? `确定性回退：复用素材「${decision.assetId}」承接该镜头。`
      : "确定性回退：使用字幕卡保留文案，不发起付费生成。";
  return { answer, gapDecision: decision };
}
