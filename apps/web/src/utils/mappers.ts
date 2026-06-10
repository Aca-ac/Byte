import type {
  ViralStructure,
  GeneratedTimeline,
  TimelineScene,
} from "@bod/shared";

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

export function mapViralStructureToAnalysisViewModel(
  structure: ViralStructure,
): AnalysisViewModel {
  // Highlights from explainability notes
  const highlights: AnalysisHighlight[] = structure.explainabilityNotes
    .slice(0, 5)
    .map((note, i) => ({
      icon: ["zap", "target", "type", "trending-up", "flag"][i % 5],
      title: `要点 ${i + 1}`,
      description: note,
    }));

  // Reusable slots
  const reusableSlots: ReusableSlot[] = structure.slots.map((slot, i) => ({
    id: slot.id,
    index: i + 1,
    phase: PHASE_LABELS[slot.phase] ?? slot.phase,
    role: slot.role,
    beat: slot.beat,
    targetDuration: slot.targetDurationSeconds,
    visualNeed: slot.visualNeed,
    packaging: slot.packaging,
    originalPurpose: slot.beat,
    transferHint: `可替换为你的${slot.role}内容`,
  }));

  // Rhythm insight
  const rhythmInsight: RhythmInsight = {
    averageShotSeconds: structure.pacing.averageShotSeconds,
    subtitleDensity: structure.style.subtitleDensity,
    toneKeywords: structure.style.toneKeywords,
    packagingElements: [
      ...new Set(structure.slots.flatMap((s) => s.packaging)),
    ],
  };

  // Migration suggestion
  const requiredMaterials = structure.slots.flatMap((s) => s.requiredAssetTypes);
  const migrationSuggestion: MigrationSuggestion = {
    suitableContent: `适合${structure.style.toneKeywords.join("、")}风格的内容`,
    requiredMaterials: [...new Set(requiredMaterials)].map((t) => {
      const labels: Record<string, string> = {
        video: "短视频素材",
        image: "图片素材",
        text: "文案/字幕",
        audio: "音频/配乐",
      };
      return labels[t] ?? t;
    }),
    aiAssistAreas: structure.slots
      .filter((s) => s.confidence < 0.7)
      .map((s) => `${s.role}片段可用 AI 补充`),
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
}

export interface MaterialDiagnosisViewModel {
  items: DiagnosisItem[];
  coveragePercent: number;
  coveredCount: number;
  totalCount: number;
}

export function mapGapReportToMaterialDiagnosisViewModel(
  timeline: GeneratedTimeline,
): MaterialDiagnosisViewModel {
  const scenes = timeline.scenes;
  const totalCount = scenes.length;

  const items: DiagnosisItem[] = scenes.map((scene) => {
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

    return {
      sceneId: scene.id,
      sceneTitle: scene.title,
      scenePurpose: scene.title,
      status,
      impact,
      suggestions,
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
      purpose: scene.title,
      visualDescription: scene.visualDirection,
      subtitle: scene.script,
      material: scene.materialAssetIds.length > 0 ? "已分配素材" : "待补充",
      packagingStyle: scene.packaging.join(", ") || "标准",
      generationRoute,
      referenceSource: slot
        ? `参考原视频的${slot.role}结构`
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
        ? `素材不足，采用${scene?.gapHandledBy}策略`
        : scene
          ? "直接复用原结构"
          : "未匹配",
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
