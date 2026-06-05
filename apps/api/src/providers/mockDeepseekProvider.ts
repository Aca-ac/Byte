import {
  GapReportSchema,
  GeneratedTimelineSchema,
} from "@bod/shared";
import {
  rankMaterialsForSlot,
  selectStrategy,
  detectVersionStyle,
  VERSION_SCRIPTS,
} from "./sharedMockUtils";
import type {
  DeepSeekProvider,
  MaterialUnderstandingInput,
  MaterialUnderstandingOutput,
  MaterialUnderstandingItem,
  TransferPlanningInput,
  TransferPlanningOutput,
} from "./types";
import { MaterialUnderstandingOutputSchema } from "./types";

// ── Mock DeepSeek Provider ─────────────────────────────────────
// 确定性 mock 实现，用于本地开发和测试。
// understandMaterials 调用共享的 rankMaterialsForSlot 进行素材-槽位匹配，
// planTransfer 基于素材理解结果和 demoCases 风格的脚本模板生成时间线。

// ── 素材理解 ──────────────────────────────────────────────────

function buildMaterialUnderstanding(
  input: MaterialUnderstandingInput,
): MaterialUnderstandingOutput {
  const analyzedMaterials: MaterialUnderstandingItem[] = [];
  const materialGaps: MaterialUnderstandingOutput["materialGaps"] = [];
  const slotCoverageScores: number[] = [];

  for (const slot of input.structure.slots) {
    const rankings = rankMaterialsForSlot(slot, input.materials);
    const best = rankings[0];

    if (best && best.score > 0) {
      analyzedMaterials.push({
        assetId: best.asset.id,
        slotId: slot.id,
        relevanceScore: best.score,
        reasoning: `${best.asset.label} → ${slot.role} (匹配度 ${best.score.toFixed(2)})`,
        suggestedUse:
          best.score >= 0.70
            ? `直接用于 ${slot.role} 场景`
            : `作为 ${slot.role} 的备选素材`,
      });
      slotCoverageScores.push(best.score);
    }

    if (!best || best.score < 0.50) {
      materialGaps.push({
        slotId: slot.id,
        slotRole: slot.role,
        reason: best
          ? `最佳匹配 "${best.asset.label}" 得分 ${best.score.toFixed(2)}，低于阈值 0.50`
          : `槽位 "${slot.role}" 无可匹配素材`,
      });
      if (!best) slotCoverageScores.push(0);
    }
  }

  const coverageScore =
    slotCoverageScores.length > 0
      ? Number(
          (
            slotCoverageScores.reduce((sum, s) => sum + s, 0) /
            slotCoverageScores.length
          ).toFixed(2),
        )
      : 0;

  const totalSlots = input.structure.slots.length;
  const coveredSlots = totalSlots - materialGaps.length;

  return MaterialUnderstandingOutputSchema.parse({
    id: `mu-${input.structure.id}`,
    analyzedMaterials,
    coverageAssessment:
      materialGaps.length === 0
        ? `所有 ${totalSlots} 个槽位已覆盖`
        : `${coveredSlots}/${totalSlots} 个槽位有合适素材，${materialGaps.length} 个槽位存在缺口`,
    coverageScore,
    materialGaps,
    recommendations:
      materialGaps.length > 0
        ? [
            `${materialGaps.length} 个槽位需要补充素材`,
            ...materialGaps.map(
              (g) => `${g.slotRole}: ${g.reason}`,
            ),
          ]
        : ["素材覆盖充足"],
  });
}

// ── 迁移规划生成（确定性 mock）─────────────────────────────────

function buildTransferPlan(
  input: TransferPlanningInput,
): TransferPlanningOutput {
  const { structure, brief, materialUnderstanding } = input;

  // 从 materialUnderstanding 构建 gapReport
  const reusableMap = new Map(
    materialUnderstanding.analyzedMaterials.map((am) => [am.slotId, am]),
  );

  const reusableAssets = materialUnderstanding.analyzedMaterials
    .filter((am) => am.relevanceScore >= 0.55)
    .map((am) => ({
      assetId: am.assetId,
      slotId: am.slotId,
      fitScore: am.relevanceScore,
      rationale: am.reasoning,
    }));

  const missingSlots = materialUnderstanding.materialGaps.map((gap) => {
    const slot = structure.slots.find((s) => s.id === gap.slotId);
    // 使用共享的 selectStrategy 来决定补全策略
    const { strategy } = selectStrategy(
      slot ?? { id: gap.slotId, phase: "development", role: gap.slotRole, requiredAssetTypes: [] },
      [], // 空 ranked list → selectStrategy 会根据 phase fallback
    );
    return {
      slotId: gap.slotId,
      role: gap.slotRole,
      severity: (slot?.phase === "hook" || slot?.phase === "cta"
        ? "high"
        : slot?.phase === "proof"
          ? "medium"
          : "low") as "low" | "medium" | "high",
      reason: gap.reason,
      suggestedStrategy: strategy,
    };
  });

  const gapReport = GapReportSchema.parse({
    id: `gap-${structure.id}`,
    coverageScore: materialUnderstanding.coverageScore,
    missingSlots,
    reusableAssets,
    notes: [
      `${materialUnderstanding.coverageAssessment}`,
      `DeepSeek mock: 基于素材理解结果生成缺口报告`,
      `覆盖 ${reusableAssets.length}/${structure.slots.length} 个槽位`,
      ...materialUnderstanding.recommendations,
    ],
  });

  // 从 structure + brief 构建 timeline
  const style = detectVersionStyle(
    input.options ?? { pacing: "balanced", subtitleDensity: "medium", versionLabel: "稳态展示版" },
  );
  const scripts = VERSION_SCRIPTS[style] ?? VERSION_SCRIPTS.balanced;

  const pacingMultiplier =
    input.options?.pacing === "fast"
      ? 0.78
      : input.options?.pacing === "slow"
        ? 1.22
        : 1;

  let cursor = 0;
  const scenes = structure.slots.map((slot, index) => {
    const match = reusableMap.get(slot.id);
    const durationSeconds = Math.max(
      2,
      Math.round(slot.targetDurationSeconds * pacingMultiplier),
    );

    const templateFn = scripts[slot.phase];
    const script = templateFn
      ? templateFn(brief)
      : `${brief.title} — ${slot.beat}`;

    // 根据素材匹配情况决定 gapHandledBy
    const gapEntry = missingSlots.find((m) => m.slotId === slot.id);

    const scene = {
      id: `scene-${index + 1}-${slot.phase}`,
      startSeconds: cursor,
      durationSeconds,
      title: slot.role,
      script,
      visualDirection: match
        ? `使用匹配素材: ${match.suggestedUse}`
        : `无直接素材，使用${gapEntry?.suggestedStrategy ?? "packaging"}方案`,
      sourceSlotIds: [slot.id],
      materialAssetIds: match ? [match.assetId] : [],
      packaging: slot.packaging,
      gapHandledBy: match
        ? ("direct_asset" as const)
        : (gapEntry?.suggestedStrategy as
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

  const timeline = GeneratedTimelineSchema.parse({
    id: `timeline-${brief.id}`,
    title: `${brief.title} - ${input.options?.versionLabel ?? "标准版"}`,
    totalDurationSeconds: cursor,
    scenes,
    packagingSummary: Array.from(
      new Set(scenes.flatMap((s) => s.packaging)),
    ),
    validationNotes: [
      `DeepSeek mock: 基于素材理解和结构分析生成时间线`,
      `素材覆盖率: ${materialUnderstanding.coverageScore}`,
      `风格: ${style}`,
      `${structure.slots.length} 个槽位 → ${scenes.length} 个场景`,
    ],
  });

  return { gapReport, timeline };
}

// ── Mock DeepSeek Provider 工厂 ─────────────────────────────────

export function createMockDeepSeekProvider(): DeepSeekProvider {
  return {
    name: "mock-deepseek",

    async understandMaterials(
      input: MaterialUnderstandingInput,
    ): Promise<MaterialUnderstandingOutput> {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return buildMaterialUnderstanding(input);
    },

    async planTransfer(
      input: TransferPlanningInput,
    ): Promise<TransferPlanningOutput> {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return buildTransferPlan(input);
    },
  };
}
