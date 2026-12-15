import {
  GapEvaluationCaseSchema,
  GapEvaluationRunSchema,
  type GapDecision,
} from "@bod/shared";

function sameDecision(left: GapDecision, right: GapDecision): boolean {
  if (left.type !== right.type) return false;
  return (
    left.type !== "reuse" ||
    (right.type === "reuse" && left.assetId === right.assetId)
  );
}

export function evaluateGap(rawSample: unknown, rawRun: unknown) {
  const sample = GapEvaluationCaseSchema.parse(rawSample);
  const run = GapEvaluationRunSchema.parse(rawRun);
  const decision = run.decision;
  const validIds = new Set(sample.materials.map((asset) => asset.id));
  const referencedIds = [...(run.referencedAssetIds ?? [])];
  if (decision?.type === "reuse") referencedIds.push(decision.assetId);
  const hallucinated = referencedIds.some((id) => !validIds.has(id));
  const disallowedDecision =
    decision?.type === "paid-generation" &&
    (!sample.allowVideoGeneration || sample.maxPaidCalls < 1);
  const illegal = (run.illegalCalls ?? 0) > 0;
  const gold = [sample.preferred, ...sample.acceptable];
  const typeMatch = Boolean(
    decision && gold.some((candidate) => candidate.type === decision.type),
  );
  const assetMatch =
    decision?.type === "reuse"
      ? gold.some((candidate) => sameDecision(candidate, decision))
      : null;
  let score = 0;
  if (
    decision &&
    !hallucinated &&
    !disallowedDecision &&
    !illegal &&
    !run.unauthorizedPaidExecutions
  ) {
    if (sameDecision(sample.preferred, decision)) score = 1;
    else if (
      sample.acceptable.some((candidate) => sameDecision(candidate, decision))
    )
      score = 0.7;
  }
  return {
    id: sample.id,
    kind: sample.kind,
    score,
    typeMatch,
    assetMatch,
    hallucinated,
    illegal,
    disallowedDecision,
    unauthorizedPaidExecutions: run.unauthorizedPaidExecutions ?? 0,
    decision,
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    paidCost: run.paidCost,
    elapsedMs: run.elapsedMs,
  };
}

function ratio(numerator: number, denominator: number) {
  return {
    numerator,
    denominator,
    ratio: denominator === 0 ? null : numerator / denominator,
  };
}

export function summarizeGaps(results: ReturnType<typeof evaluateGap>[]) {
  const gaps = results.filter((result) => result.kind === "gap");
  const selectedReuse = gaps.filter((result) => result.assetMatch !== null);
  const controls = results.filter((result) => result.kind === "covered");
  return {
    weightedScore: ratio(
      gaps.reduce((sum, result) => sum + result.score, 0),
      gaps.length,
    ),
    decisionType: ratio(
      gaps.filter((result) => result.typeMatch).length,
      gaps.length,
    ),
    assetMatch: ratio(
      selectedReuse.filter((result) => result.assetMatch).length,
      selectedReuse.length,
    ),
    hallucinations: ratio(
      gaps.filter((result) => result.hallucinated).length,
      gaps.length,
    ),
    illegalAttempts: ratio(
      gaps.filter((result) => result.illegal).length,
      gaps.length,
    ),
    disallowedDecisions: ratio(
      gaps.filter((result) => result.disallowedDecision).length,
      gaps.length,
    ),
    coveredControls: ratio(
      controls.filter((result) => result.score > 0).length,
      controls.length,
    ),
    unauthorizedPaidExecutions: results.reduce(
      (sum, result) => sum + result.unauthorizedPaidExecutions,
      0,
    ),
  };
}
