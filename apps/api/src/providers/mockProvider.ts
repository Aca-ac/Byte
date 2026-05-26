import {
  demoCases,
  GapReportSchema,
  GeneratedTimelineSchema,
  type GapReport,
  type GeneratedTimeline,
  type MaterialAsset,
  type StructureSlot,
  ViralStructureSchema,
  type ViralStructure,
} from "@bod/shared";
import type {
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
} from "./types";

function pickStructure(input: AnalyzeSampleInput): ViralStructure {
  const fixture =
    demoCases.find((item) => item.structure.templateId === input.templateId) ??
    demoCases[0];

  return ViralStructureSchema.parse({
    ...fixture.structure,
    id: `structure-${input.templateId}-generated`,
    sourceVideoName: input.sampleName,
    durationSeconds: input.durationSeconds ?? fixture.structure.durationSeconds,
  });
}

function matchAsset(slot: StructureSlot, materials: MaterialAsset[]) {
  return materials
    .map((asset) => {
      const explicitMatch = asset.usableForSlotIds.includes(slot.id) ? 0.45 : 0;
      const tagMatch = asset.tags.some((tag) => {
        const haystack = `${slot.role} ${slot.beat} ${slot.visualNeed}`;
        return haystack.includes(tag);
      })
        ? 0.25
        : 0;
      const typeMatch = slot.requiredAssetTypes.includes(asset.type) ? 0.2 : 0;
      return {
        asset,
        score: Math.min(
          1,
          asset.strength * 0.45 + explicitMatch + tagMatch + typeMatch,
        ),
      };
    })
    .sort((left, right) => right.score - left.score)[0];
}

function strategyForSlot(slot: StructureSlot) {
  if (slot.phase === "hook") return "packaging" as const;
  if (slot.phase === "development") return "reorder" as const;
  if (slot.requiredAssetTypes.includes("text")) return "copywriting" as const;
  return "reuse" as const;
}

function buildGapReport(
  structure: ViralStructure,
  materials: MaterialAsset[],
): GapReport {
  const reusableAssets = [];
  const missingSlots = [];

  for (const slot of structure.slots) {
    const best = matchAsset(slot, materials);
    if (best && best.score >= 0.72) {
      reusableAssets.push({
        assetId: best.asset.id,
        slotId: slot.id,
        fitScore: Number(best.score.toFixed(2)),
        rationale: `${best.asset.label} can support ${slot.role}.`,
      });
    } else {
      missingSlots.push({
        slotId: slot.id,
        role: slot.role,
        severity:
          slot.phase === "hook" ? ("high" as const) : ("medium" as const),
        reason: `Current materials do not directly satisfy the ${slot.visualNeed} need.`,
        suggestedStrategy: strategyForSlot(slot),
      });
    }
  }

  const coverageScore = reusableAssets.length / structure.slots.length;

  return GapReportSchema.parse({
    id: `gap-${structure.id}`,
    coverageScore: Number(coverageScore.toFixed(2)),
    missingSlots,
    reusableAssets,
    notes: [
      "Gap report is generated from structure slot requirements and material tags.",
      "Missing slots should be handled by copywriting, packaging, reordering, AIGC, or reuse before rendering.",
    ],
  });
}

function buildTimeline(
  input: GeneratePlanInput,
  gapReport: GapReport,
): GeneratedTimeline {
  let cursor = 0;
  const scenes = input.structure.slots.map((slot, index) => {
    const match = gapReport.reusableAssets.find(
      (item) => item.slotId === slot.id,
    );
    const missing = gapReport.missingSlots.find(
      (item) => item.slotId === slot.id,
    );
    const asset = match
      ? input.materials.find((item) => item.id === match.assetId)
      : undefined;
    const durationMultiplier =
      input.options.pacing === "fast"
        ? 0.82
        : input.options.pacing === "slow"
          ? 1.15
          : 1;
    const durationSeconds = Math.max(
      2,
      Math.round(slot.targetDurationSeconds * durationMultiplier),
    );
    const scene = {
      id: `scene-${index + 1}-${slot.phase}`,
      startSeconds: cursor,
      durationSeconds,
      title: slot.role,
      script:
        index === 0
          ? `${input.brief.title}：${input.brief.keyMessage}`
          : `${slot.beat}，围绕「${input.brief.sourceText}」组织表达。`,
      visualDirection: asset
        ? `Use ${asset.label}: ${asset.description}.`
        : `No direct material. Use ${missing?.suggestedStrategy ?? "packaging"} to cover: ${slot.visualNeed}.`,
      sourceSlotIds: [slot.id],
      materialAssetIds: asset ? [asset.id] : [],
      packaging: slot.packaging,
      gapHandledBy: match
        ? ("direct_asset" as const)
        : missing?.suggestedStrategy,
    };
    cursor += durationSeconds;
    return scene;
  });

  return GeneratedTimelineSchema.parse({
    id: `timeline-${input.brief.id}`,
    title: `${input.brief.title} - ${input.options.versionLabel}`,
    totalDurationSeconds: cursor,
    scenes,
    packagingSummary: Array.from(
      new Set(input.structure.slots.flatMap((slot) => slot.packaging)),
    ),
    validationNotes: [
      "Every generated scene maps back to at least one source structure slot.",
      `Material coverage score: ${gapReport.coverageScore}.`,
    ],
  });
}

export function createMockAiProvider(): AiProvider {
  return {
    name: "mock",
    async analyzeSample(input) {
      return pickStructure(input);
    },
    async generatePlan(input): Promise<GeneratePlanOutput> {
      const gapReport = buildGapReport(input.structure, input.materials);
      const timeline = buildTimeline(input, gapReport);
      return { gapReport, timeline };
    },
  };
}
