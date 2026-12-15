import type {
  AgentEvidence,
  AgentParsedInput,
  AgentTrace,
  GapDecision,
} from "@bod/shared";

function resolvePath(target: unknown, path: string): unknown {
  const segments = path.split(".").filter((segment) => segment.length > 0);
  let current: unknown = target;
  for (const segment of segments) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0) return undefined;
      current = current[index];
      continue;
    }
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function valuesEqual(actual: unknown, expected: string): boolean {
  if (actual === undefined || actual === null) return false;
  if (typeof actual === "number") {
    const expectedNumber = Number(expected);
    return Number.isFinite(expectedNumber) && actual === expectedNumber;
  }
  if (typeof actual === "boolean") return String(actual) === expected;
  return String(actual) === expected;
}

/**
 * 校验每条 evidence 的 observationId 能定位到一次真实观察，
 * field 路径可解析，且实际值与声明值一致。
 * 返回错误列表；空数组表示全部通过。
 */
export function verifyEvidence(
  evidence: readonly AgentEvidence[],
  trace: readonly AgentTrace[],
): string[] {
  const byId = new Map(trace.map((entry) => [entry.observationId, entry]));
  const errors: string[] = [];
  for (const item of evidence) {
    const entry = byId.get(item.observationId);
    if (!entry) {
      errors.push(`observation ${item.observationId} does not exist`);
      continue;
    }
    const actual = resolvePath(entry.result, item.field);
    if (actual === undefined) {
      errors.push(`field ${item.field} is not present in ${item.observationId}`);
      continue;
    }
    if (!valuesEqual(actual, item.value)) {
      errors.push(
        `field ${item.field} in ${item.observationId} is ${String(actual)}, not ${item.value}`,
      );
    }
  }
  return errors;
}

/**
 * 校验结构化 gap 决策是否被可信请求上下文支持：
 * - reuse：素材 ID 必须在候选列表内，且类型属于场景所需类型。
 * - paid-generation：必须已授权且预算充足。
 * - subtitle-card：始终允许。
 * 候选与授权均来自可信请求，而不是模型可伪造的观察。
 */
export function verifyGapDecision(
  decision: GapDecision | undefined,
  input: AgentParsedInput,
): string[] {
  if (!decision) return [];
  if (decision.type === "subtitle-card") return [];
  if (decision.type === "paid-generation") {
    if (!input.allowVideoGeneration) return ["paid generation is not authorized"];
    if (input.maxPaidCalls < 1) return ["paid generation budget is exhausted"];
    return [];
  }
  const candidate = input.candidateMaterials.find(
    (asset) => asset.id === decision.assetId,
  );
  if (!candidate) return [`reused asset ${decision.assetId} is not a candidate`];
  const required = input.scene?.requiredAssetTypes ?? [];
  if (required.length > 0 && !required.includes(candidate.type)) {
    return [
      `reused asset ${decision.assetId} type ${candidate.type} does not satisfy required types`,
    ];
  }
  return [];
}
