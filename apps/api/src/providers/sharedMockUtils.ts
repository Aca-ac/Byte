import type { MaterialAsset, StructureSlot, GenerationOptions } from "@bod/shared";

// ── 共享 Mock 工具 ────────────────────────────────────────────
// 被 mockProvider 和 mockDeepseekProvider 共用的工具函数。
// 包含 Jaccard 相似度、槽位关键词提取、素材排序、脚本模板等。

// ── Jaccard 相似度 ──────────────────────────────────────────────

export function jaccardOverlap(tagsA: string[], tagsB: string[]): number {
  const setA = new Set(tagsA.map((t) => t.toLowerCase()));
  const setB = new Set(tagsB.map((t) => t.toLowerCase()));
  if (setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  return intersection / setB.size;
}

// ── 槽位关键词提取 ──────────────────────────────────────────────

export function extractSlotKeywords(slot: Pick<StructureSlot, "role" | "beat" | "visualNeed">): string[] {
  const text = `${slot.role} ${slot.beat} ${slot.visualNeed}`.toLowerCase();
  return [...new Set(text.split(/[\s,，、。/；;]+/).filter(Boolean))];
}

// ── 素材排序 ────────────────────────────────────────────────────

export interface RankedMatch {
  asset: MaterialAsset;
  score: number;
  breakdown: {
    explicitSlot: number;
    tagOverlap: number;
    typeMatch: number;
    strength: number;
  };
}

/** 对一个槽位中的所有素材进行评分排序 */
export function rankMaterialsForSlot(
  slot: Pick<StructureSlot, "id" | "requiredAssetTypes" | "role" | "beat" | "visualNeed">,
  materials: MaterialAsset[],
): RankedMatch[] {
  const slotKeywords = extractSlotKeywords(slot);

  return materials
    .map((asset) => {
      const explicitSlot =
        asset.usableForSlotIds.length === 0
          ? 0.3
          : asset.usableForSlotIds.includes(slot.id)
            ? 1.0
            : 0.0;

      const tagOverlap = jaccardOverlap(asset.tags, slotKeywords);

      const typeMatch = slot.requiredAssetTypes.includes(asset.type) ? 1.0 : 0.2;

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

// ── 补全策略决策 ──────────────────────────────────────────────

export type GapStrategy = "reorder" | "copywriting" | "packaging" | "aigc" | "reuse";

export function selectStrategy(
  slot: Pick<StructureSlot, "id" | "phase" | "role" | "requiredAssetTypes">,
  ranked: RankedMatch[],
): { strategy: GapStrategy; note: string } {
  const best = ranked[0];

  if (best && best.score >= 0.70) {
    return {
      strategy: "reuse",
      note: `${best.asset.label} (score ${best.score.toFixed(2)}) directly supports ${slot.role}.`,
    };
  }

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

  const textMatch = ranked.find((r) => r.asset.type === "text" && r.score >= 0.25);
  if (textMatch) {
    return {
      strategy: "copywriting",
      note: `No direct visual for ${slot.role}; use text asset "${textMatch.asset.label}" as caption/subtitle fill.`,
    };
  }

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

  return {
    strategy: "reuse",
    note: `Last resort for ${slot.role}: repurpose any available asset via cropping/zooming.`,
  };
}

// ── 版本脚本模板 ────────────────────────────────────────────────

export type VersionStyle = "balanced" | "fast" | "emotional";

export function detectVersionStyle(options: GenerationOptions): VersionStyle {
  if (options.versionLabel?.includes("共鸣")) return "emotional";
  if (options.versionLabel?.includes("节奏")) return "fast";
  if (options.pacing === "fast") return "fast";
  if (options.pacing === "slow") return "emotional";
  return "balanced";
}

interface ContentBriefLike {
  title: string;
  sourceText: string;
  keyMessage: string;
  goal: string;
}

export const VERSION_SCRIPTS: Record<
  VersionStyle,
  Record<string, (b: ContentBriefLike) => string>
> = {
  balanced: {
    hook: (b) => `${b.title}，${b.keyMessage.slice(0, 20)}...`,
    setup: (b) => `很多人以为${b.sourceText.slice(0, 15)}就够了，其实不然。`,
    development: (b) => `拆开来看，${b.keyMessage}`,
    proof: (b) => `看一个例子：${b.sourceText.slice(0, 20)}`,
    transition: () => `换个角度。`,
    cta: (b) => `所以，${b.goal}，从今天开始。`,
  },
  fast: {
    hook: (b) => `${b.title.slice(0, 12)}，你一定没见过！`,
    setup: (b) => `还在${b.sourceText.slice(0, 8)}？完全错了！`,
    development: (b) => `记住这一条：${b.keyMessage.slice(0, 18)}`,
    proof: (b) => `直接看效果！${b.sourceText.slice(0, 12)}`,
    transition: () => `还没完！`,
    cta: (b) => `现在就去${b.goal.slice(0, 12)}！`,
  },
  emotional: {
    hook: (b) => `你有没有这种感觉...${b.title.slice(0, 15)}`,
    setup: (b) => `其实我们都在${b.sourceText.slice(0, 12)}里找答案。`,
    development: (b) => `真正打动人的是，${b.keyMessage}`,
    proof: (b) => `讲个故事吧：${b.sourceText.slice(0, 18)}`,
    transition: () => `你也有过这种时刻吧？`,
    cta: (b) => `愿我们都能${b.goal}。`,
  },
};
