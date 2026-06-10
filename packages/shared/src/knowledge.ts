import {
  KnowledgeCaseQuerySchema,
  KnowledgeCaseSchema,
  type AssetType,
  type KnowledgeCase,
  type KnowledgeCaseMatch,
  type TemplateId,
} from "./schemas";

export type KnowledgeCaseSearchInput = {
  templateId?: TemplateId;
  category?: KnowledgeCase["category"];
  contentTags?: string[];
  goal?: string;
  materialTypes?: AssetType[];
  limit?: number;
};

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function tokensFrom(values: string[]): Set<string> {
  const tokens = new Set<string>();
  for (const value of values) {
    const normalized = normalize(value);
    if (!normalized) continue;
    tokens.add(normalized);
    for (const token of normalized.split(/[^a-z0-9\u4e00-\u9fa5]+/u)) {
      if (token.length >= 2) tokens.add(token);
    }
  }
  return tokens;
}

function overlap(left: Set<string>, right: Set<string>): string[] {
  return [...left].filter((token) => right.has(token));
}

function caseTokens(knowledgeCase: KnowledgeCase): Set<string> {
  return tokensFrom([
    knowledgeCase.title,
    knowledgeCase.category,
    knowledgeCase.summary,
    knowledgeCase.embeddingText,
    ...knowledgeCase.scoreTags,
    ...knowledgeCase.packagingAtoms,
    ...knowledgeCase.transferRules.fits,
    ...knowledgeCase.transferRules.avoid,
    ...knowledgeCase.transferRules.adaptationNotes,
    ...knowledgeCase.structureSlots.flatMap((slot) => [
      slot.phase,
      slot.role,
      slot.beat,
      slot.visualNeed,
      ...slot.requiredAssetTypes,
      ...slot.packaging,
      slot.audioCue ?? "",
      slot.subtitleCue ?? "",
    ]),
    ...knowledgeCase.gapPatterns.flatMap((gap) => [
      gap.missing,
      gap.impact,
      gap.strategy,
      gap.recommendation,
    ]),
  ]);
}

export function rankKnowledgeCases(
  cases: unknown[],
  input: KnowledgeCaseSearchInput,
): KnowledgeCaseMatch[] {
  const query = KnowledgeCaseQuerySchema.parse({
    contentTags: input.contentTags ?? [],
    materialTypes: input.materialTypes ?? [],
    ...input,
  });
  const parsedCases = cases.map((item) => KnowledgeCaseSchema.parse(item));
  const queryTokens = tokensFrom(query.contentTags);
  const goalTokens = tokensFrom(query.goal ? [query.goal] : []);
  const materialTypes = new Set(query.materialTypes);

  return parsedCases
    .map((knowledgeCase) => {
      let score = 0;
      const reasonParts: string[] = [];

      if (query.templateId && knowledgeCase.templateId === query.templateId) {
        score += 6;
        reasonParts.push("template match");
      }
      if (query.category && knowledgeCase.category === query.category) {
        score += 3;
        reasonParts.push("category match");
      }

      const tokens = caseTokens(knowledgeCase);
      const matchedTags = overlap(queryTokens, tokens);
      const matchedGoals = overlap(goalTokens, tokens);
      const matchedMaterials = knowledgeCase.structureSlots
        .flatMap((slot) => slot.requiredAssetTypes)
        .filter((type) => materialTypes.has(type));

      if (matchedTags.length > 0) {
        score += matchedTags.length * 2;
        reasonParts.push(`tag match: ${matchedTags.slice(0, 4).join(", ")}`);
      }
      if (matchedGoals.length > 0) {
        score += matchedGoals.length * 1.5;
        reasonParts.push(`goal match: ${matchedGoals.slice(0, 3).join(", ")}`);
      }
      if (matchedMaterials.length > 0) {
        score += new Set(matchedMaterials).size;
        reasonParts.push(`material match: ${[...new Set(matchedMaterials)].join(", ")}`);
      }

      return {
        case: knowledgeCase,
        score,
        matchedTags,
        reason:
          reasonParts.join("; ") ||
          "fallback deterministic match from curated knowledge cases",
      };
    })
    .sort((a, b) => b.score - a.score || a.case.id.localeCompare(b.case.id))
    .slice(0, query.limit);
}

export function summarizeKnowledgeCaseForPrompt(input: unknown): string {
  const knowledgeCase = KnowledgeCaseSchema.parse(input);
  const slots = knowledgeCase.structureSlots
    .slice(0, 5)
    .map((slot) => `${slot.phase}:${slot.role}/${slot.beat}`)
    .join(" | ");
  const gaps = knowledgeCase.gapPatterns
    .slice(0, 3)
    .map((gap) => `${gap.missing}->${gap.strategy}:${gap.recommendation}`)
    .join(" | ");

  return [
    `[${knowledgeCase.id}] ${knowledgeCase.title}`,
    `Category: ${knowledgeCase.category}; Template: ${knowledgeCase.templateId}`,
    `Summary: ${knowledgeCase.summary}`,
    `Fits: ${knowledgeCase.transferRules.fits.join(", ")}`,
    `Avoid: ${knowledgeCase.transferRules.avoid.join(", ") || "none"}`,
    `Slots: ${slots}`,
    `Gap patterns: ${gaps}`,
    `Packaging atoms: ${knowledgeCase.packagingAtoms.join(", ")}`,
  ].join("\n");
}
