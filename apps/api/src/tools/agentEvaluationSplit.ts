import { KnowledgeCaseSchema, type KnowledgeCase } from "@bod/shared";
import { contentHash } from "../services/contentHash";

export const holdoutCandidateSources = [
  "emotional-03",
  "knowledge-04",
  "knowledge-07",
  "local-life-04",
  "mixed-02",
  "product-03",
] as const;

export function isolateEvaluationKnowledge(
  input: readonly KnowledgeCase[],
  heldOutSourceIds: readonly string[] = holdoutCandidateSources,
) {
  const corpus = input.map((item) => KnowledgeCaseSchema.parse(item));
  const byId = new Map(corpus.map((item) => [item.id, item]));
  if (byId.size !== corpus.length)
    throw new Error("Duplicate knowledge case ID");

  const heldOut = new Set(heldOutSourceIds);
  const sourceUrls = new Set<string>();
  const sourceTitles = new Set<string>();
  for (const id of heldOut) {
    const item = byId.get(id);
    if (!item) throw new Error(`Unknown holdout source: ${id}`);
    if (item.source.url) sourceUrls.add(item.source.url);
    sourceTitles.add(item.source.title);
  }

  const excludedCaseIds: string[] = [];
  const cases = [...corpus]
    .sort((left, right) => left.id.localeCompare(right.id))
    .filter((item) => {
      const excluded =
        heldOut.has(item.id) ||
        (item.source.url !== undefined && sourceUrls.has(item.source.url)) ||
        sourceTitles.has(item.source.title);
      if (excluded) excludedCaseIds.push(item.id);
      return !excluded;
    });
  return { cases, excludedCaseIds, snapshotHash: contentHash(cases) };
}
