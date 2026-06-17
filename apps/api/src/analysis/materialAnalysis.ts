import type { MaterialAsset, ViralStructure } from "@bod/shared";

// ── Lightweight material analysis ────────────────────────────────
// Deterministic, metadata + filename based analysis that advances an uploaded
// asset from "pending" to "ready" and enriches it with tags / slot mapping.
//
// This is honest "轻量分析" — it does NOT claim deep visual understanding.
// Deep visual understanding for image/video is delegated to MiMo (multimodal)
// in production, because DeepSeek is text-only and cannot see images. The MiMo
// hook lives behind isMiMoConfigured() at the call site; this heuristic is the
// always-available fallback and the local-dev path.

interface TypeHint {
  tags: string[];
  note: string;
  phases: string[]; // structure slot phases this asset type can serve
}

const KEYWORD_HINTS: Array<{ re: RegExp; tags: string[]; phases: string[] }> = [
  { re: /logo|品牌|二维码|qr/i, tags: ["品牌", "CTA"], phases: ["cta"] },
  { re: /价格|优惠|促销|price|sale|折扣/i, tags: ["价格", "卖点"], phases: ["cta", "proof"] },
  { re: /对比|前后|before|after|效果/i, tags: ["效果对比"], phases: ["proof"] },
  { re: /封面|cover|开场|hook/i, tags: ["封面", "开场"], phases: ["hook"] },
  { re: /特写|close|细节|detail/i, tags: ["特写"], phases: ["development", "proof"] },
  { re: /过程|教程|步骤|step|how|演示/i, tags: ["使用过程"], phases: ["development"] },
];

function baseHintForType(type: MaterialAsset["type"]): TypeHint {
  switch (type) {
    case "video":
      return {
        tags: ["视频片段"],
        note: "视频素材，可用于过程展示或动态镜头。",
        phases: ["hook", "development", "proof"],
      };
    case "image":
      return {
        tags: ["图片"],
        note: "图片素材，适合特写、封面或卖点卡。",
        phases: ["proof", "development", "cta"],
      };
    case "audio":
      // Audio carries no frames — it must never be routed through a
      // video/image analysis path. It serves BGM / voiceover only.
      return {
        tags: ["音频"],
        note: "音频素材，可用作背景音乐或旁白，不直接提供画面。",
        phases: [],
      };
    case "text":
    default:
      return {
        tags: ["文案"],
        note: "文案素材，可用于字幕、标题卡或行动号召。",
        phases: ["setup", "cta"],
      };
  }
}

/** Analyze a single material asset; always returns a "ready" asset. */
export function analyzeMaterialAsset(
  asset: MaterialAsset,
  structure?: ViralStructure,
): MaterialAsset {
  const base = baseHintForType(asset.type);
  const haystack = `${asset.label} ${asset.description} ${asset.tags.join(" ")}`;
  const tags = new Set<string>([...asset.tags, ...base.tags]);
  const phases = new Set<string>(base.phases);

  for (const hint of KEYWORD_HINTS) {
    if (hint.re.test(haystack)) {
      hint.tags.forEach((tag) => tags.add(tag));
      hint.phases.forEach((phase) => phases.add(phase));
    }
  }

  // When a reference structure is available, map the asset to concrete slot
  // ids so the brief checklist and material diagnosis reflect real uploads.
  let usableForSlotIds = asset.usableForSlotIds;
  if (structure) {
    const matched = structure.slots
      .filter(
        (slot) =>
          slot.requiredAssetTypes.includes(asset.type) || phases.has(slot.phase),
      )
      .map((slot) => slot.id);
    usableForSlotIds = Array.from(new Set([...usableForSlotIds, ...matched]));
  }

  return {
    ...asset,
    tags: Array.from(tags).slice(0, 8),
    description:
      asset.description && asset.description.length > 2
        ? asset.description
        : base.note,
    usableForSlotIds,
    analysisStatus: "ready",
  };
}

/** Analyze a batch of materials. */
export function analyzeMaterials(
  assets: MaterialAsset[],
  structure?: ViralStructure,
): MaterialAsset[] {
  return assets.map((asset) => analyzeMaterialAsset(asset, structure));
}
