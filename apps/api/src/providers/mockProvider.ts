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
  GeneratePlanStreamChunk,
} from "./types";

// ---- structure analysis ---------------------------------------------------

function pickStructure(input: AnalyzeSampleInput): ViralStructure {
  const fixture =
    demoCases.find((item) => item.structure.templateId === input.templateId) ??
    demoCases[0];

  const effectiveDuration =
    input.durationSeconds ??
    input.videoMetadata?.durationSeconds ??
    fixture.structure.durationSeconds;

  const durationRatio =
    effectiveDuration !== fixture.structure.durationSeconds &&
    fixture.structure.durationSeconds > 0
      ? effectiveDuration / fixture.structure.durationSeconds
      : 1;

  const scaledSlots = fixture.structure.slots.map((slot) => ({
    ...slot,
    targetDurationSeconds: Math.max(
      2,
      Math.round(slot.targetDurationSeconds * durationRatio),
    ),
  }));

  const scaledRhythmCurve = fixture.structure.pacing.rhythmCurve.map(
    (point) => ({
      ...point,
      atSecond: Math.round(point.atSecond * durationRatio),
    }),
  );

  return ViralStructureSchema.parse({
    ...fixture.structure,
    id: `structure-${input.templateId}-${Date.now()}`,
    sourceVideoName: input.sampleName,
    durationSeconds: effectiveDuration,
    slots: scaledSlots,
    pacing: {
      ...fixture.structure.pacing,
      rhythmCurve: scaledRhythmCurve,
    },
  });
}

// ---- material ranking -----------------------------------------------------

interface RankedMatch {
  asset: MaterialAsset;
  score: number;
  breakdown: {
    explicitSlot: number;
    tagOverlap: number;
    typeMatch: number;
    strength: number;
  };
}

function jaccardOverlap(tagsA: string[], tagsB: string[]): number {
  const setA = new Set(tagsA.map((t) => t.toLowerCase()));
  const setB = new Set(tagsB.map((t) => t.toLowerCase()));
  if (setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  return intersection / setB.size;
}

function extractSlotKeywords(slot: StructureSlot): string[] {
  const text = `${slot.role} ${slot.beat} ${slot.visualNeed}`.toLowerCase();
  // split on Chinese/English word boundaries and punctuation
  return [...new Set(text.split(/[\s,，、。/；;]+/).filter(Boolean))];
}

function rankMaterialsForSlot(
  slot: StructureSlot,
  materials: MaterialAsset[],
): RankedMatch[] {
  const slotKeywords = extractSlotKeywords(slot);

  return materials
    .map((asset) => {
      const explicitSlot =
        asset.usableForSlotIds.length === 0
          ? 0.3 // no explicit mapping → neutral
          : asset.usableForSlotIds.includes(slot.id)
            ? 1.0
            : 0.0;

      const tagOverlap = jaccardOverlap(asset.tags, slotKeywords);

      const typeMatch = slot.requiredAssetTypes.includes(asset.type) ? 1.0 : 0.2;

      // weighted: explicit mapping most important, then tag semantics, then type, then strength
      const score = Number(
        (
          explicitSlot * 0.35 +
          tagOverlap * 0.30 +
          typeMatch * 0.20 +
          asset.strength * 0.15
        ).toFixed(4),
      );

      return {
        asset,
        score,
        breakdown: { explicitSlot, tagOverlap, typeMatch, strength: asset.strength },
      };
    })
    .sort((a, b) => b.score - a.score);
}

// ---- strategy selection ---------------------------------------------------

type GapStrategy = "reorder" | "copywriting" | "packaging" | "aigc" | "reuse";

function selectStrategy(
  slot: StructureSlot,
  ranked: RankedMatch[],
): { strategy: GapStrategy; note: string } {
  const best = ranked[0];

  // strong direct match → reuse
  if (best && best.score >= 0.70) {
    return {
      strategy: "reuse",
      note: `${best.asset.label} (score ${best.score.toFixed(2)}) directly supports ${slot.role}.`,
    };
  }

  // weak match with image/video → packaging can bridge the gap
  if (
    best &&
    best.score >= 0.40 &&
    ["video", "image"].includes(best.asset.type)
  ) {
    return {
      strategy: "packaging",
      note: `${best.asset.label} partially matches ${slot.role} (score ${best.score.toFixed(2)}); packaging can strengthen the visual.`,
    };
  }

  // text asset available → use copywriting
  const textMatch = ranked.find((r) => r.asset.type === "text" && r.score >= 0.25);
  if (textMatch) {
    return {
      strategy: "copywriting",
      note: `No direct visual for ${slot.role}; use text asset "${textMatch.asset.label}" as caption/subtitle fill.`,
    };
  }

  // slot is in early phases → reorder to reduce dependency
  if (slot.phase === "hook" || slot.phase === "setup") {
    return {
      strategy: "packaging",
      note: `No material for opening slot ${slot.role}; use title card and motion graphics as stand-in.`,
    };
  }

  if (slot.phase === "development" || slot.phase === "proof") {
    return {
      strategy: "reorder",
      note: `No material for ${slot.role}; consider bringing forward a weaker-but-available slot, or use AIGC fill.`,
    };
  }

  // fallback
  return {
    strategy: "reuse",
    note: `Last resort for ${slot.role}: repurpose any available asset via cropping/zooming.`,
  };
}

// ---- gap report -----------------------------------------------------------

function buildGapReport(
  structure: ViralStructure,
  materials: MaterialAsset[],
): GapReport {
  const reusableAssets: GapReport["reusableAssets"] = [];
  const missingSlots: GapReport["missingSlots"] = [];
  let totalScore = 0;

  for (const slot of structure.slots) {
    const ranked = rankMaterialsForSlot(slot, materials);
    const best = ranked[0];
    totalScore += best?.score ?? 0;

    if (best && best.score >= 0.55) {
      reusableAssets.push({
        assetId: best.asset.id,
        slotId: slot.id,
        fitScore: best.score,
        rationale: `${best.asset.label} → ${slot.role} (tag overlap ${best.breakdown.tagOverlap.toFixed(2)}, type match ${best.breakdown.typeMatch.toFixed(2)}).`,
      });
    } else {
      const { strategy, note } = selectStrategy(slot, ranked);
      missingSlots.push({
        slotId: slot.id,
        role: slot.role,
        severity:
          slot.phase === "hook" || slot.phase === "cta"
            ? "high"
            : slot.phase === "proof"
              ? "medium"
              : "low",
        reason: note,
        suggestedStrategy: strategy,
      });
    }
  }

  const coverageScore =
    structure.slots.length > 0
      ? Number((totalScore / structure.slots.length).toFixed(2))
      : 0;

  return GapReportSchema.parse({
    id: `gap-${structure.id}`,
    coverageScore,
    missingSlots,
    reusableAssets,
    notes: [
      `Coverage score ${coverageScore} across ${structure.slots.length} slots with ${materials.length} materials.`,
      missingSlots.length === 0
        ? "All slots have sufficient material coverage."
        : `${missingSlots.length} slot(s) need gap handling: ${missingSlots.map((s) => s.suggestedStrategy).join(", ")}.`,
      "Scoring weights: explicit slot mapping 35%, tag overlap 30%, type match 20%, asset strength 15%.",
    ],
  });
}

// ---- script generation ----------------------------------------------------

const PHASE_SCRIPTS: Record<string, (brief: GeneratePlanInput["brief"]) => string> = {
  hook: (b) => `${b.title}，${b.keyMessage.slice(0, 20)}...`,
  setup: (b) => `很多人以为${b.sourceText.slice(0, 15)}就够了，其实不然。`,
  development: (b) => `拆开来看，${b.keyMessage}`,
  proof: (b) => `看一个例子：${b.sourceText.slice(0, 20)}`,
  transition: () => `换个角度。`,
  cta: (b) => `所以，${b.goal}，从今天开始。`,
};

function buildSceneScript(
  slot: StructureSlot,
  brief: GeneratePlanInput["brief"],
  _assetLabel?: string,
): string {
  const templateFn = PHASE_SCRIPTS[slot.phase];
  if (templateFn) return templateFn(brief);
  return `${brief.title} — ${slot.beat}`;
}

// ---- timeline -------------------------------------------------------------

function buildTimeline(
  input: GeneratePlanInput,
  gapReport: GapReport,
): GeneratedTimeline {
  let cursor = 0;
  const reusableMap = new Map(
    gapReport.reusableAssets.map((r) => [r.slotId, r]),
  );
  const missingMap = new Map(
    gapReport.missingSlots.map((m) => [m.slotId, m]),
  );

  const scenes = input.structure.slots.map((slot, index) => {
    const match = reusableMap.get(slot.id);
    const missing = missingMap.get(slot.id);
    const asset = match
      ? input.materials.find((m) => m.id === match.assetId)
      : undefined;

    const pacingMultiplier =
      input.options.pacing === "fast"
        ? 0.82
        : input.options.pacing === "slow"
          ? 1.15
          : 1;

    const durationSeconds = Math.max(
      2,
      Math.round(slot.targetDurationSeconds * pacingMultiplier),
    );

    const script = buildSceneScript(
      slot,
      input.brief,
      asset?.label ?? missing?.suggestedStrategy,
    );

    const scene = {
      id: `scene-${index + 1}-${slot.phase}`,
      startSeconds: cursor,
      durationSeconds,
      title: slot.role,
      script,
      visualDirection: asset
        ? `${asset.label}: ${asset.description}`
        : `无直接素材，使用${missing?.suggestedStrategy ?? "packaging"}方式补充${slot.visualNeed}`,
      sourceSlotIds: [slot.id],
      materialAssetIds: asset ? [asset.id] : [],
      packaging: slot.packaging,
      gapHandledBy: match
        ? ("direct_asset" as const)
        : (missing?.suggestedStrategy as
            | "reorder"
            | "copywriting"
            | "packaging"
            | "aigc"
            | "reuse"
            | undefined),
    };

    cursor += durationSeconds;
    return scene;
  });

  return GeneratedTimelineSchema.parse({
    id: `timeline-${input.brief.id}`,
    title: `${input.brief.title} - ${input.options.versionLabel ?? "标准版"}`,
    totalDurationSeconds: cursor,
    scenes,
    packagingSummary: Array.from(
      new Set(input.structure.slots.flatMap((slot) => slot.packaging)),
    ),
    validationNotes: [
      `每个 scene 都映射回至少一个结构槽位`,
      `素材覆盖率: ${gapReport.coverageScore}`,
      `缺口数量: ${gapReport.missingSlots.length}`,
    ],
  });
}

// ---- provider factory -----------------------------------------------------

export function createMockAiProvider(): AiProvider {
  return {
    name: "mock",

    async analyzeSample(input) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return pickStructure(input);
    },

    async generatePlan(input): Promise<GeneratePlanOutput> {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const gapReport = buildGapReport(input.structure, input.materials);
      const timeline = buildTimeline(input, gapReport);
      return { gapReport, timeline };
    },

    async *generatePlanStream(
      input: GeneratePlanInput,
    ): AsyncIterable<GeneratePlanStreamChunk> {
      const gapReport = buildGapReport(input.structure, input.materials);
      const timeline = buildTimeline(input, gapReport);

      yield { type: "gapReport", payload: gapReport };

      for (const scene of timeline.scenes) {
        await new Promise((resolve) => setTimeout(resolve, 80));
        yield { type: "scene", payload: scene };
      }

      yield { type: "timeline", payload: timeline };
      yield { type: "done" };
    },
  };
}
