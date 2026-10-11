import type {
  ContentBrief,
  GapReport,
  GeneratedTimeline,
  GenerationOptions,
  MaterialAsset,
  MaterialDiagnosisStatus,
  KnowledgeCaseMatch,
  SceneBoundary,
  TemplateId,
  VideoMetadata,
  ViralStructure,
} from "@bod/shared";
import type { SceneRoutePlan } from "./coerceModelOutput";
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
//
// Schema 已迁移至 @bod/shared，通过下方 re-export 统一对外提供。

// ═══════════════════════════════════════════════════════════════
// MiMo Provider — 视频理解专用提供者
// ═══════════════════════════════════════════════════════════════
// VideoUnderstandingInput 类型已迁移至 @bod/shared，由 VideoUnderstandingInputSchema 推导。
// MiMoProvider 接口引用来自 @bod/shared 的类型。

/** MiMo Provider 接口 */
export interface MiMoProvider {
  name: string;
  understandVideo(
    input: import("@bod/shared").VideoUnderstandingInput,
  ): Promise<import("@bod/shared").VideoUnderstandingOutput>;
  analyzeStructure(
    input: import("@bod/shared").StructureAnalysisInput,
  ): Promise<ViralStructure>;
  /**
   * Optional: multimodal material understanding — the model actually looks at
   * the user's uploaded covers/images. Optional so the mock provider can omit
   * it and callers fall back to the text-only DeepSeek path.
   */
  understandMaterials?(
    input: import("@bod/shared").MaterialUnderstandingInput,
  ): Promise<import("@bod/shared").MaterialUnderstandingOutput>;
}

// ═══════════════════════════════════════════════════════════════
// DeepSeek Provider — 推理与规划专用提供者
// ═══════════════════════════════════════════════════════════════
// MaterialUnderstandingInput / TransferPlanningInput 类型已迁移至 @bod/shared。

/** DeepSeek 迁移规划的输出 */
export type TransferPlanningOutput = {
  gapReport: GapReport;
  timeline: GeneratedTimeline;
};

/** 单个镜头的工作流规划输入（供 LLM 充当「工作流导演」） */
export interface SceneRoutePlanningScene {
  sceneId: string;
  title: string;
  script: string;
  visualDirection: string;
  durationSeconds: number;
  packaging: string[];
  diagnosisStatus: MaterialDiagnosisStatus;
  availableAssetIds: string[];
  availableAssetTypes: string[];
}

/** 工作流路线规划的输入：选题/结构上下文 + 镜头清单 */
export interface SceneRoutePlanningInput {
  templateId: TemplateId;
  briefTitle: string;
  briefGoal: string;
  briefKeyMessage: string;
  structureTitle: string;
  scenes: SceneRoutePlanningScene[];
}

/** DeepSeek Provider 接口 */
export interface DeepSeekProvider {
  name: string;
  understandMaterials(
    input: import("@bod/shared").MaterialUnderstandingInput,
  ): Promise<import("@bod/shared").MaterialUnderstandingOutput>;
  planTransfer(
    input: import("@bod/shared").TransferPlanningInput,
  ): Promise<TransferPlanningOutput>;
  planTransferStream?(
    input: import("@bod/shared").TransferPlanningInput,
  ): AsyncIterable<import("@bod/shared").PlanStreamEvent>;
  /**
   * Optional: act as the workflow director, choosing a generation route per
   * scene. Optional so deterministic/mock providers degrade gracefully.
   */
  planSceneRoutes?(input: SceneRoutePlanningInput): Promise<SceneRoutePlan[]>;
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
  /** Upstream video-understanding result, used by text models for deep structure analysis. */
  videoUnderstanding?: import("@bod/shared").VideoUnderstandingOutput;
  /** Human-curated knowledge matches used as non-RAG creative references. */
  knowledgeMatches?: KnowledgeCaseMatch[];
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
// Seedance / Video Job — 从 @bod/shared 重导出共享协议
// ═══════════════════════════════════════════════════════════════

export {
  VideoUnderstandingInputSchema,
  VideoUnderstandingOutputSchema,
  VideoSceneDescriptionSchema,
  StructureAnalysisInputSchema,
  MaterialUnderstandingInputSchema,
  MaterialUnderstandingItemSchema,
  MaterialUnderstandingOutputSchema,
  TransferPlanningInputSchema,
  OrchestratorInputSchema,
  OrchestratorOutputSchema,
  StepTimingSchema,
  VideoGenerationPrepSchema,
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
  VideoUnderstandingInput,
  VideoUnderstandingOutput,
  VideoSceneDescription,
  StructureAnalysisInput,
  MaterialUnderstandingInput,
  MaterialUnderstandingItem,
  MaterialUnderstandingOutput,
  MaterialUnderstandingResult,
  TransferPlanningInput,
  OrchestratorInput,
  OrchestratorOutput,
  StepTiming,
  VideoGenerationPrep,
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
  cacheIdentity?: string;
  createTask(
    input: import("@bod/shared").SeedanceGenerationInput,
  ): Promise<import("@bod/shared").SeedanceTaskStatus>;
  pollTask(taskId: string): Promise<import("@bod/shared").SeedanceTaskStatus>;
}
