import { z } from "zod";
import {
  ContentBriefSchema,
  GapReportSchema,
  GeneratedTimelineSchema,
  GenerationOptionsSchema,
  MaterialAssetSchema,
  TemplateIdSchema,
  VideoMetadataSchema,
  ViralStructureSchema,
} from "@bod/shared";
import type {
  ContentBrief,
  GapReport,
  GeneratedTimeline,
  GenerationOptions,
  MaterialAsset,
  SceneBoundary,
  TemplateId,
  VideoMetadata,
  ViralStructure,
} from "@bod/shared";
import type {
  AudioAnalysisResult,
  HighlightScore,
  SegmentRecommendation,
  ShotClassification,
} from "../analysis/types";

// ── AI Provider 契约（Prompt Contract）────────────────────────
// 这是 AI 能力层的接口定义。所有 AI provider（真实或 mock）都必须实现这个契约。
// 接口分为三步：
//
//   1. analyzeSample — 分析样本视频，产出 ViralStructure（结构骨架）
//   2. generatePlan   — 结合用户 brief + 素材，产出 GapReport + GeneratedTimeline
//   3. adjustPlan     —（可选）根据人工调整重新生成计划
//
// prompt 模板的具体内容在各 provider 实现中（openAiCompatibleProvider / mockProvider）。
// 修改这里的接口签名，需要同步更新所有 provider 实现。

// ═══════════════════════════════════════════════════════════════
// MiMo Provider — 视频理解专用提供者
// ═══════════════════════════════════════════════════════════════

/** MiMo 视频理解的输入：视频路径/URL + 样本元信息 */
export const VideoUnderstandingInputSchema = z.object({
  videoFilePath: z.string().optional(),
  sampleName: z.string().min(1),
  templateId: TemplateIdSchema,
  durationSeconds: z.number().positive().optional(),
  videoMetadata: VideoMetadataSchema.optional(),
});

export interface VideoUnderstandingInput {
  videoFilePath?: string;
  sampleName: string;
  templateId: TemplateId;
  durationSeconds?: number;
  videoMetadata?: VideoMetadata;
}

/** 视频理解中识别到的场景描述 */
export const VideoSceneDescriptionSchema = z.object({
  sceneIndex: z.number().int().min(0),
  startTimeSeconds: z.number().min(0),
  endTimeSeconds: z.number().positive(),
  description: z.string().min(2),
  objects: z.array(z.string().min(1)),
  actions: z.array(z.string().min(1)),
  onScreenText: z.array(z.string().min(1)),
  shotType: z
    .enum(["wide", "medium", "close_up", "detail", "motion", "static", "fast_cut"])
    .default("medium"),
});

export type VideoSceneDescription = z.infer<typeof VideoSceneDescriptionSchema>;

/** MiMo 视频理解的输出：详细的视频内容分析 */
export const VideoUnderstandingOutputSchema = z.object({
  id: z.string().min(1),
  sampleName: z.string().min(1),
  analyzedAt: z.string().min(1),
  durationSeconds: z.number().positive(),
  scenes: z.array(VideoSceneDescriptionSchema).min(1),
  overallSummary: z.string().min(8),
  styleNotes: z.array(z.string().min(1)),
  detectedStructure: z.object({
    estimatedPhases: z.array(z.string().min(1)),
    rhythmPattern: z.enum(["fast_cut", "slow_build", "balanced", "irregular"]),
    dominantShotTypes: z.array(z.string().min(1)),
  }),
  processingNotes: z.array(z.string().min(1)),
});

export interface VideoUnderstandingOutput {
  id: string;
  sampleName: string;
  analyzedAt: string;
  durationSeconds: number;
  scenes: VideoSceneDescription[];
  overallSummary: string;
  styleNotes: string[];
  detectedStructure: {
    estimatedPhases: string[];
    rhythmPattern: "fast_cut" | "slow_build" | "balanced" | "irregular";
    dominantShotTypes: string[];
  };
  processingNotes: string[];
}

/** MiMo 结构分析的输入 */
export const StructureAnalysisInputSchema = z.object({
  videoUnderstanding: VideoUnderstandingOutputSchema,
  templateId: TemplateIdSchema,
  sampleName: z.string().min(1),
  durationSeconds: z.number().positive().optional(),
});

export interface StructureAnalysisInput {
  videoUnderstanding: VideoUnderstandingOutput;
  templateId: TemplateId;
  sampleName: string;
  durationSeconds?: number;
}

/** MiMo Provider 接口 */
export interface MiMoProvider {
  name: string;
  understandVideo(
    input: VideoUnderstandingInput,
  ): Promise<VideoUnderstandingOutput>;
  analyzeStructure(input: StructureAnalysisInput): Promise<ViralStructure>;
}

// ═══════════════════════════════════════════════════════════════
// DeepSeek Provider — 推理与规划专用提供者
// ═══════════════════════════════════════════════════════════════

/** 单个素材的理解结果 */
export const MaterialUnderstandingItemSchema = z.object({
  assetId: z.string().min(1),
  slotId: z.string().min(1),
  relevanceScore: z.number().min(0).max(1),
  reasoning: z.string().min(2),
  suggestedUse: z.string().min(2),
});

export type MaterialUnderstandingItem = z.infer<
  typeof MaterialUnderstandingItemSchema
>;

/** DeepSeek 素材理解的输入 */
export const MaterialUnderstandingInputSchema = z.object({
  materials: z.array(MaterialAssetSchema).min(1),
  structure: ViralStructureSchema,
  brief: ContentBriefSchema,
});

export interface MaterialUnderstandingInput {
  materials: MaterialAsset[];
  structure: ViralStructure;
  brief: ContentBrief;
}

/** DeepSeek 素材理解的输出 */
export const MaterialUnderstandingOutputSchema = z.object({
  id: z.string().min(1),
  analyzedMaterials: z.array(MaterialUnderstandingItemSchema),
  coverageAssessment: z.string().min(2),
  coverageScore: z.number().min(0).max(1),
  materialGaps: z.array(
    z.object({
      slotId: z.string().min(1),
      slotRole: z.string().min(1),
      reason: z.string().min(2),
    }),
  ),
  recommendations: z.array(z.string().min(1)),
});

export interface MaterialUnderstandingOutput {
  id: string;
  analyzedMaterials: MaterialUnderstandingItem[];
  coverageAssessment: string;
  coverageScore: number;
  materialGaps: Array<{
    slotId: string;
    slotRole: string;
    reason: string;
  }>;
  recommendations: string[];
}

/** DeepSeek 迁移规划的输入 */
export const TransferPlanningInputSchema = z.object({
  structure: ViralStructureSchema,
  brief: ContentBriefSchema,
  materialUnderstanding: MaterialUnderstandingOutputSchema,
  options: GenerationOptionsSchema.optional(),
});

export interface TransferPlanningInput {
  structure: ViralStructure;
  brief: ContentBrief;
  materialUnderstanding: MaterialUnderstandingOutput;
  options?: GenerationOptions;
}

/** DeepSeek 迁移规划的输入（内联 fragment，复用顶层 schema） */
export type TransferPlanningOutput = {
  gapReport: GapReport;
  timeline: GeneratedTimeline;
};

/** DeepSeek Provider 接口 */
export interface DeepSeekProvider {
  name: string;
  understandMaterials(
    input: MaterialUnderstandingInput,
  ): Promise<MaterialUnderstandingOutput>;
  planTransfer(
    input: TransferPlanningInput,
  ): Promise<TransferPlanningOutput>;
}

/** 分析样本视频的输入：样本名 + 模板类型 + 可选时长 + FFmpeg 分析数据 */
export interface AnalyzeSampleInput {
  sampleName: string;
  templateId: TemplateId;
  durationSeconds?: number;
  videoMetadata?: VideoMetadata;
  sceneBoundaries?: SceneBoundary[];
  audio?: AudioAnalysisResult;
  shotClassifications?: ShotClassification[];
  highlights?: HighlightScore[];
  recommendations?: SegmentRecommendation[];
}

/** 生成计划的输入：结构骨架 + 内容简报 + 用户素材 + 生成选项 */
export interface GeneratePlanInput {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options: GenerationOptions;
}

/** 生成计划的输出：素材缺口报告 + 可执行时间线 */
export interface GeneratePlanOutput {
  gapReport: GapReport;
  timeline: GeneratedTimeline;
}

/** 人工调整参数：允许用户覆盖 hook 风格、卖点顺序、包装风格、节奏和结尾表达 */
export interface Adjustments {
  /** Override the hook scene's approach, e.g. "更抓人的问题开场" */
  hookStyle?: string;
  /** Reorder selling points / key messages */
  sellingPointOrder?: string[];
  /** Override visual packaging style, e.g. "极简白字" */
  packagingStyle?: string;
  /** Override pacing */
  pacing?: "slow" | "balanced" | "fast";
  /** Override the ending/CTA expression, e.g. "留悬念" */
  endingExpression?: string;
}

/** 调整计划的输入：原始输入 + 人工调整参数 */
export interface AdjustPlanInput {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options: GenerationOptions;
  adjustments: Adjustments;
}

/** AI Provider 接口。新增 provider 需实现此接口。可选方法（streaming/adjust）可不实现。 */
export interface AiProvider {
  name: string;
  analyzeSample(input: AnalyzeSampleInput): Promise<ViralStructure>;
  generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput>;
  generatePlanStream?(
    input: GeneratePlanInput,
  ): AsyncIterable<GeneratePlanStreamChunk>;
  adjustPlan?(input: AdjustPlanInput): Promise<GeneratePlanOutput>;
}

/** 流式生成的 chunk 类型：逐场景推送，最终推送完整 timeline */
export interface GeneratePlanStreamChunk {
  type: "gapReport" | "timeline" | "scene" | "done" | "error";
  payload?: unknown;
}

// ═══════════════════════════════════════════════════════════════
// AI Orchestrator — 多模型编排器类型
// ═══════════════════════════════════════════════════════════════

/** 视频生成准备：Seedance job 参数（不实际调用 Seedance） */
export const VideoGenerationPrepSchema = z.object({
  readyForGeneration: z.boolean(),
  scenesForGeneration: z.array(
    z.object({
      sceneId: z.string().min(1),
      sceneTitle: z.string().min(1),
      prompt: z.string().min(2),
      durationSeconds: z.number().positive(),
      ratio: z.string().min(1).default("16:9"),
      sourceSlotPhase: z.string().min(1),
    }),
  ),
  estimatedTotalDuration: z.number().positive(),
  notes: z.array(z.string().min(1)),
});

export interface VideoGenerationPrep {
  readyForGeneration: boolean;
  scenesForGeneration: Array<{
    sceneId: string;
    sceneTitle: string;
    prompt: string;
    durationSeconds: number;
    ratio: string;
    sourceSlotPhase: string;
  }>;
  estimatedTotalDuration: number;
  notes: string[];
}

/** 单步时间统计 */
export const StepTimingSchema = z.object({
  stepName: z.string().min(1),
  durationMs: z.number().int().nonnegative(),
});

export type StepTiming = z.infer<typeof StepTimingSchema>;

/** 编排器输入 */
export const OrchestratorInputSchema = z.object({
  sampleName: z.string().min(1),
  templateId: TemplateIdSchema,
  videoFilePath: z.string().optional(),
  videoMetadata: VideoMetadataSchema.optional(),
  durationSeconds: z.number().positive().optional(),
  brief: ContentBriefSchema,
  materials: z.array(MaterialAssetSchema),
  options: GenerationOptionsSchema.optional(),
});

export interface OrchestratorInput {
  sampleName: string;
  templateId: TemplateId;
  videoFilePath?: string;
  videoMetadata?: VideoMetadata;
  durationSeconds?: number;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options?: GenerationOptions;
}

/** 编排器输出 */
export const OrchestratorOutputSchema = z.object({
  ok: z.boolean(),
  videoUnderstanding: VideoUnderstandingOutputSchema.optional(),
  structure: ViralStructureSchema.optional(),
  materialUnderstanding: MaterialUnderstandingOutputSchema.optional(),
  transferPlan: z
    .object({
      gapReport: GapReportSchema,
      timeline: GeneratedTimelineSchema,
    })
    .optional(),
  videoGenerationPrep: VideoGenerationPrepSchema.optional(),
  error: z.string().optional(),
  failedStep: z.string().optional(),
  timing: z.array(StepTimingSchema),
});

export interface OrchestratorOutput {
  ok: boolean;
  videoUnderstanding?: VideoUnderstandingOutput;
  structure?: ViralStructure;
  materialUnderstanding?: MaterialUnderstandingOutput;
  transferPlan?: TransferPlanningOutput;
  videoGenerationPrep?: VideoGenerationPrep;
  error?: string;
  failedStep?: string;
  timing: StepTiming[];
}

// ═══════════════════════════════════════════════════════════════
// Seedance / Video Job — 从 @bod/shared 重导出共享协议
// ═══════════════════════════════════════════════════════════════

export {
  SeedanceGenerationInputSchema,
  SeedanceTaskStatusEnum,
  SeedanceTaskStatusSchema,
  VideoJobStatusEnum,
  VideoJobSchema,
  VideoGenerateRequestSchema,
  VideoGenerateResponseSchema,
  VideoJobStatusResponseSchema,
} from "@bod/shared";

export type {
  SeedanceGenerationInput,
  SeedanceTaskStatus,
  VideoJob,
  VideoGenerateRequest,
  VideoGenerateResponse,
  VideoJobStatusResponse,
} from "@bod/shared";

/** Seedance Provider 接口 */
export interface SeedanceProvider {
  name: string;
  createTask(input: import("@bod/shared").SeedanceGenerationInput): Promise<import("@bod/shared").SeedanceTaskStatus>;
  pollTask(taskId: string): Promise<import("@bod/shared").SeedanceTaskStatus>;
}
