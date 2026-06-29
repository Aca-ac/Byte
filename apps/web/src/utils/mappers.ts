import type {
  ViralStructure,
  GeneratedTimeline,
  TimelineScene,
  MaterialAsset,
  MaterialDiagnosis,
} from "@bod/shared";
import { cleanDisplayText, dedupeDisplayTexts } from "@bod/shared";

// ── Analysis View Model ───────────────────────────────────────

export interface AnalysisHighlight {
  icon: string;
  title: string;
  description: string;
}

export interface ReusableSlot {
  id: string;
  index: number;
  phase: string;
  role: string;
  beat: string;
  targetDuration: number;
  visualNeed: string;
  packaging: string[];
  originalPurpose: string;
  transferHint: string;
}

export interface RhythmInsight {
  averageShotSeconds: number;
  subtitleDensity: string;
  toneKeywords: string[];
  packagingElements: string[];
}

export interface MigrationSuggestion {
  suitableContent: string;
  requiredMaterials: string[];
  aiAssistAreas: string[];
}

export interface AnalysisViewModel {
  highlights: AnalysisHighlight[];
  reusableSlots: ReusableSlot[];
  rhythmInsight: RhythmInsight;
  migrationSuggestion: MigrationSuggestion;
}

const PHASE_LABELS: Record<string, string> = {
  hook: "开场吸引",
  setup: "痛点展开",
  development: "卖点展示",
  proof: "效果证明",
  transition: "过渡衔接",
  cta: "行动引导",
};

const ASSET_TYPE_LABELS: Record<string, string> = {
  video: "视频",
  image: "图片",
  text: "文案/字幕",
  audio: "音频",
};

function compact(value: string, maxLength: number): string {
  const normalized = cleanDisplayText(value);
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1)}…`;
}

function normalizeForSimilarity(value: string): string {
  return cleanDisplayText(value)
    .toLowerCase()
    .replace(/[#*_`>\-\s，。！？、；：,.!?:;()[\]{}"'“”‘’]/g, "");
}

function isDuplicateText(value: string, seen: string[]): boolean {
  const normalized = normalizeForSimilarity(value);
  if (normalized.length === 0) return true;
  return seen.some((item) => {
    if (item === normalized) return true;
    if (normalized.length < 18 || item.length < 18) return false;
    return item.includes(normalized) || normalized.includes(item);
  });
}

// Notes that are provenance/meta rather than creative insight. They duplicate
// the source badge and the summary card, so they should not become "key points".
const META_NOTE_PREFIXES = [
  "分析来源",
  "兜底原因",
  "视频解析摘要",
  "视频理解摘要",
  "文本深度分析依据",
];

function buildAnalysisHighlights(structure: ViralStructure): AnalysisHighlight[] {
  const seen = [normalizeForSimilarity(structure.sampleSummary)];
  const insightNotes = structure.explainabilityNotes.filter(
    (note) => !META_NOTE_PREFIXES.some((prefix) => note.trimStart().startsWith(prefix)),
  );
  const candidates = [
    ...insightNotes,
    ...structure.style.toneKeywords.map((keyword) => `风格关键词：${keyword}`),
    `平均镜头 ${structure.pacing.averageShotSeconds}s，字幕密度 ${structure.style.subtitleDensity}`,
    ...structure.slots.slice(0, 3).map((slot) =>
      `${slot.role}：${slot.beat}；画面需求 ${slot.visualNeed}`,
    ),
  ];

  return candidates
    .map((note) => cleanDisplayText(note))
    .filter((note) => {
      if (isDuplicateText(note, seen)) return false;
      seen.push(normalizeForSimilarity(note));
      return true;
    })
    .slice(0, 5)
    .map((note, i) => ({
      icon: ["zap", "target", "type", "trending-up", "flag"][i % 5],
      title: `要点 ${i + 1}`,
      description: note,
    }));
}

function slotTransferHint(slot: ViralStructure["slots"][number]): string {
  const role = cleanDisplayText(slot.role, { fallback: "片段" });
  const packaging =
    slot.packaging.length > 0
      ? `，包装上保留 ${dedupeDisplayTexts(slot.packaging).slice(0, 2).join("、")}`
      : "";
  return `保留「${role}」的结构功能：${compact(slot.beat, 90)}；新素材需覆盖 ${compact(slot.visualNeed, 70)}${packaging}。`;
}

function requiredMaterialLine(slot: ViralStructure["slots"][number]): string {
  const types = slot.requiredAssetTypes
    .map((type) => ASSET_TYPE_LABELS[type] ?? type)
    .join(" / ");
  return `${cleanDisplayText(slot.role, { fallback: "片段" })}：需要 ${types}，画面重点是 ${compact(slot.visualNeed, 70)}`;
}

export function mapViralStructureToAnalysisViewModel(
  structure: ViralStructure,
): AnalysisViewModel {
  const highlights = buildAnalysisHighlights(structure);

  // Reusable slots
  const reusableSlots: ReusableSlot[] = structure.slots.map((slot, i) => ({
    id: slot.id,
    index: i + 1,
    phase: PHASE_LABELS[slot.phase] ?? slot.phase,
    role: cleanDisplayText(slot.role, { fallback: `${PHASE_LABELS[slot.phase] ?? slot.phase}` }),
    beat: cleanDisplayText(slot.beat, { fallback: slot.role }),
    targetDuration: slot.targetDurationSeconds,
    visualNeed: cleanDisplayText(slot.visualNeed, { fallback: slot.beat }),
    packaging: dedupeDisplayTexts(slot.packaging),
    originalPurpose: cleanDisplayText(slot.beat, { fallback: slot.role }),
    transferHint: slotTransferHint(slot),
  }));

  // Rhythm insight
  const rhythmInsight: RhythmInsight = {
    averageShotSeconds: structure.pacing.averageShotSeconds,
    subtitleDensity: structure.style.subtitleDensity,
    toneKeywords: dedupeDisplayTexts(structure.style.toneKeywords),
    packagingElements: dedupeDisplayTexts(
      structure.slots.flatMap((s) => s.packaging),
    ),
  };

  // Migration suggestion
  const primaryRoles = structure.slots
    .slice(0, 3)
    .map((slot) => `「${cleanDisplayText(slot.role, { fallback: "片段" })}」`)
    .join("、");
  const primaryNeeds = structure.slots
    .slice(0, 3)
    .map((slot) => compact(slot.visualNeed, 40))
    .join("；");
  const migrationSuggestion: MigrationSuggestion = {
    suitableContent: `适合能承接 ${primaryRoles} 这组节拍的选题；内容需要拍到 ${primaryNeeds}。`,
    requiredMaterials: structure.slots.map(requiredMaterialLine),
    aiAssistAreas: structure.slots
      .filter((s) => s.confidence < 0.72 || s.requiredAssetTypes.includes("text"))
      .map((s) => {
        const packaging = s.packaging.slice(0, 2).join("、") || "字幕包装";
        return `若缺少「${cleanDisplayText(s.role, { fallback: "片段" })}」素材，优先用 ${cleanDisplayText(packaging)} 补足 ${compact(s.visualNeed, 60)}`;
      }),
  };

  return { highlights, reusableSlots, rhythmInsight, migrationSuggestion };
}

// ── Material Diagnosis View Model ─────────────────────────────

export type DiagnosisStatus = "covered" | "weak" | "missing" | "ai-assist" | "packaging";

export interface DiagnosisItem {
  sceneId: string;
  sceneTitle: string;
  scenePurpose: string;
  status: DiagnosisStatus;
  impact: string;
  suggestions: string[];
  /** Matched user materials, resolved so the card can show their covers. */
  materials: MaterialAsset[];
}

export interface MaterialDiagnosisViewModel {
  items: DiagnosisItem[];
  coveragePercent: number;
  coveredCount: number;
  totalCount: number;
}

export function mapGapReportToMaterialDiagnosisViewModel(
  timeline: GeneratedTimeline,
  materials: MaterialAsset[] = [],
): MaterialDiagnosisViewModel {
  const scenes = timeline.scenes;
  const totalCount = scenes.length;
  const materialById = new Map(materials.map((asset) => [asset.id, asset]));

  const items: DiagnosisItem[] = scenes.map((scene, index) => {
    const strategy = scene.gapHandledBy;
    let status: DiagnosisStatus;
    let impact: string;
    let suggestions: string[];

    switch (strategy) {
      case "direct_asset":
      case "reuse":
        status = "covered";
        impact = "素材充足，可直接使用";
        suggestions = [];
        break;
      case "copywriting":
        status = "weak";
        impact = "缺少文案素材，会影响信息传达";
        suggestions = ["补充文案素材", "使用 AI 生成文案卡"];
        break;
      case "packaging":
        status = "packaging";
        impact = "可用包装补足，不影响整体效果";
        suggestions = ["使用标题卡补足", "添加字幕包装"];
        break;
      case "aigc":
        status = "missing";
        impact = "缺少关键素材，会影响用户理解";
        suggestions = [
          "使用 AI 生成对应镜头",
          "改为步骤字幕卡",
          "重排结构，弱化该片段",
        ];
        break;
      case "reorder":
        status = "weak";
        impact = "素材顺序需要调整";
        suggestions = ["调整素材顺序", "补充过渡素材"];
        break;
      default:
        status = "covered";
        impact = "素材充足";
        suggestions = [];
    }

    const title = cleanDisplayText(scene.title, { fallback: `片段 ${index + 1}` });
    return {
      sceneId: scene.id,
      sceneTitle: title,
      scenePurpose: cleanDisplayText(scene.script, { fallback: title }),
      status,
      impact,
      suggestions,
      materials: scene.materialAssetIds
        .map((assetId) => materialById.get(assetId))
        .filter((asset): asset is MaterialAsset => Boolean(asset)),
    };
  });

  const coveredCount = items.filter(
    (i) => i.status === "covered",
  ).length;

  return {
    items,
    coveragePercent:
      totalCount > 0 ? Math.round((coveredCount / totalCount) * 100) : 100,
    coveredCount,
    totalCount,
  };
}

function normalizeDiagnosisStatus(
  status: MaterialDiagnosis["items"][number]["status"],
): DiagnosisStatus {
  if (status === "covered") return "covered";
  if (status === "weak-match") return "weak";
  if (status === "packaging") return "packaging";
  if (status === "ai-assist") return "ai-assist";
  return "missing";
}

function actionLabel(action: MaterialDiagnosis["items"][number]["recommendedActions"][number]): string {
  const labels = {
    upload: "补充上传素材",
    aigc: "使用 AI 生成镜头",
    packaging: "用字幕/标题包装补足",
    reorder: "调整素材顺序",
    reuse: "复用当前素材",
    copywriting: "补充文案卡",
    ignore: "暂时忽略",
  } satisfies Record<
    MaterialDiagnosis["items"][number]["recommendedActions"][number],
    string
  >;
  return labels[action];
}

function sameSceneId(left: string, right: string): boolean {
  if (left === right) return true;
  // Diagnosis items use "draft-" ids while the executable timeline uses
  // "scene-" ids for the same scene — strip either prefix before comparing.
  const strip = (id: string) => id.replace(/^(draft|scene)-/, "");
  return strip(left) === strip(right);
}

export function mapMaterialDiagnosisToViewModel(
  diagnosis: MaterialDiagnosis,
  timeline: GeneratedTimeline,
  materials: MaterialAsset[],
): MaterialDiagnosisViewModel {
  const materialById = new Map(materials.map((asset) => [asset.id, asset]));
  const items: DiagnosisItem[] = diagnosis.items.map((item, index) => {
    // Real-model timelines (DeepSeek) give scenes ids that don't share a suffix
    // with the storyboard "draft-" ids, so id matching can miss. Diagnosis items
    // are emitted in scene order, so fall back to positional match before giving
    // up — this stops the card title from showing a raw id like "draft-…-7".
    const scene =
      timeline.scenes.find((candidate) => sameSceneId(candidate.id, item.sceneId)) ??
      timeline.scenes.find((candidate) =>
        candidate.sourceSlotIds.some((slotId) => sameSceneId(slotId, item.sceneId)),
      ) ??
      timeline.scenes[index];

    const fallbackTitle = `片段 ${index + 1}`;
    const sceneTitle = cleanDisplayText(scene?.title ?? "", { fallback: fallbackTitle });

    // Prefer the materials the diagnosis explicitly matched; fall back to the
    // scene's assigned assets so a covered card still shows its footage cover.
    const matchedIds =
      item.materialAssetIds.length > 0
        ? item.materialAssetIds
        : scene?.materialAssetIds ?? [];

    return {
      sceneId: item.sceneId,
      sceneTitle,
      scenePurpose: cleanDisplayText(scene?.script ?? "", { fallback: sceneTitle }),
      status: normalizeDiagnosisStatus(item.status),
      impact: cleanDisplayText(item.impact, { fallback: "素材诊断已完成。" }),
      suggestions: item.recommendedActions.map(actionLabel),
      materials: matchedIds
        .map((assetId) => materialById.get(assetId))
        .filter((asset): asset is MaterialAsset => Boolean(asset)),
    };
  });
  const coveredCount = items.filter((item) => item.status === "covered").length;
  return {
    items,
    coveragePercent: Math.round(diagnosis.coverageScore * 100),
    coveredCount,
    totalCount: items.length,
  };
}

// ── Timeline → Creation Plan View Model ───────────────────────

export interface CreationPlanScene {
  id: string;
  index: number;
  timeRange: string;
  purpose: string;
  visualDescription: string;
  subtitle: string;
  material: string;
  packagingStyle: string;
  generationRoute: string;
  referenceSource: string;
}

export interface CreationPlanViewModel {
  scenes: CreationPlanScene[];
  totalDuration: number;
  packagingSummary: string[];
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function mapTimelineToCreationPlanViewModel(
  timeline: GeneratedTimeline,
  structure: ViralStructure | null,
): CreationPlanViewModel {
  let accumulated = 0;
  const scenes: CreationPlanScene[] = timeline.scenes.map((scene, i) => {
    const start = accumulated;
    accumulated += scene.durationSeconds;
    const slot = structure?.slots.find((s) =>
      scene.sourceSlotIds.includes(s.id),
    );

    let generationRoute = "复用素材";
    if (scene.gapHandledBy === "aigc") generationRoute = "AI 生成镜头";
    else if (scene.gapHandledBy === "packaging") generationRoute = "字幕包装";
    else if (scene.gapHandledBy === "copywriting") generationRoute = "动态卡片";

    return {
      id: scene.id,
      index: i + 1,
      timeRange: `${formatTime(start)} - ${formatTime(accumulated)}`,
      purpose: cleanDisplayText(scene.title, { fallback: `片段 ${i + 1}` }),
      visualDescription: cleanDisplayText(scene.visualDirection, {
        fallback: scene.title,
      }),
      subtitle: cleanDisplayText(scene.script, { fallback: scene.title }),
      material: scene.materialAssetIds.length > 0 ? "已分配素材" : "待补充",
      packagingStyle: scene.packaging.join(", ") || "标准",
      generationRoute,
      referenceSource: slot
        ? `参考原视频的${cleanDisplayText(slot.role, { fallback: "片段" })}结构`
        : "自定义片段",
    };
  });

  return {
    scenes,
    totalDuration: timeline.totalDurationSeconds,
    packagingSummary: timeline.packagingSummary,
  };
}

// ── Mapping View Model ────────────────────────────────────────

export interface MappingEntry {
  slotId: string;
  slotRole: string;
  slotBeat: string;
  sceneId: string | null;
  sceneTitle: string | null;
  matchType: "direct" | "partial" | "gap";
  transferNote: string;
}

export interface StructureMappingViewModel {
  entries: MappingEntry[];
  unmappedScenes: TimelineScene[];
}

export function mapMappingToStructureMappingViewModel(
  structure: ViralStructure,
  timeline: GeneratedTimeline,
): StructureMappingViewModel {
  const sceneBySlot = new Map<string, TimelineScene>();
  for (const scene of timeline.scenes) {
    for (const slotId of scene.sourceSlotIds) {
      if (!sceneBySlot.has(slotId)) {
        sceneBySlot.set(slotId, scene);
      }
    }
  }

  const strategyLabels: Record<string, string> = {
    aigc: "用 AI 生成镜头补足",
    packaging: "用字幕/标题包装补足",
    copywriting: "用文案卡补足",
    reorder: "重排结构、弱化该片段",
    reuse: "复用现有素材",
    direct_asset: "直接使用素材",
  };

  const entries: MappingEntry[] = structure.slots.map((slot) => {
    const scene = sceneBySlot.get(slot.id);
    const hasGap = scene?.gapHandledBy && scene.gapHandledBy !== "direct_asset";

    return {
      slotId: slot.id,
      slotRole: slot.role,
      slotBeat: slot.beat,
      sceneId: scene?.id ?? null,
      sceneTitle: scene?.title ?? null,
      matchType: hasGap ? "gap" : scene ? "direct" : "partial",
      transferNote: hasGap
        ? `素材不足，${strategyLabels[scene?.gapHandledBy ?? ""] ?? "做补全处理"}`
        : scene
          ? "结构功能直接迁移，替换为新主题内容"
          : "未匹配到新分镜",
    };
  });

  const mappedSceneIds = new Set(
    entries.filter((e) => e.sceneId).map((e) => e.sceneId),
  );
  const unmappedScenes = timeline.scenes.filter(
    (s) => !mappedSceneIds.has(s.id),
  );

  return { entries, unmappedScenes };
}
