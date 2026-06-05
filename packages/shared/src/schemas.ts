import { z } from "zod";

// ── 模板与资产枚举 ──────────────────────────────────────────────
// 每新增一个模板，需同步更新 templates.ts 的 structureTemplates 列表

export const TemplateIdSchema = z.enum([
  "local-life-record",     // 家乡记录 / 生活探店
  "emotional-minimal",     // 情感共鸣 / 极简治愈
  "knowledge-explainer",   // 知识科普 / 职场技能
]);

export const AssetTypeSchema = z.enum(["video", "image", "text", "audio"]);

// ── 结构槽位（StructureSlot）───────────────────────────────────
// 视频结构的核心原子单元。每个 slot 对应视频中的一个「节拍」，
// 定义了它属于哪个 phase、承担什么 role、需要什么素材。
// slots 是 AI 分析样本视频后拆解出的结构骨架，也是后续生成时间线的输入。

export const StructureSlotSchema = z.object({
  id: z.string().min(1),
  phase: z.enum(["hook", "setup", "development", "proof", "transition", "cta"]),
  role: z.string().min(2),
  beat: z.string().min(2),
  targetDurationSeconds: z.number().positive(),
  visualNeed: z.string().min(2),
  requiredAssetTypes: z.array(AssetTypeSchema).min(1),
  packaging: z.array(z.string().min(1)),
  audioCue: z.string().optional(),
  confidence: z.number().min(0).max(1),
});

// ── 节奏曲线点 ────────────────────────────────────────────────
// 描述视频在某一时刻的情绪/节奏强度（0~1），
// 用于在时间线上表达「哪里该快、哪里该慢」。

export const RhythmPointSchema = z.object({
  atSecond: z.number().min(0),
  intensity: z.number().min(0).max(1),
  note: z.string().min(1),
});

// ── 病毒结构（ViralStructure）─────────────────────────────────
// 视频结构协议的核心对象。由 AI 对样本视频分析后产出，
// 描述了一个视频的「骨架」：包含哪些槽位、节奏曲线、风格标签等。
// 它不包含具体素材，只定义「需要什么」——这是与 GeneratedTimeline 的关键区别。

export const ViralStructureSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2),
  templateId: TemplateIdSchema,
  sourceVideoName: z.string().min(1),
  sampleSummary: z.string().min(8),
  durationSeconds: z.number().positive(),
  slots: z.array(StructureSlotSchema).min(3),
  pacing: z.object({
    averageShotSeconds: z.number().positive(),
    rhythmCurve: z.array(RhythmPointSchema).min(2),
  }),
  style: z.object({
    toneKeywords: z.array(z.string().min(1)).min(1),
    subtitleDensity: z.enum(["low", "medium", "high"]),
    packagingTags: z.array(z.string().min(1)),
  }),
  explainabilityNotes: z.array(z.string().min(1)),
});

// ── 内容简报（ContentBrief）───────────────────────────────────
// 用户输入的主题意图。定义了「我要拍什么、给谁看、传达什么信息」。
// ContentBrief + ViralStructure 共同驱动 generatePlan 的输入。

export const ContentBriefSchema = z.object({
  id: z.string().min(1),
  templateId: TemplateIdSchema,
  title: z.string().min(2),
  audience: z.string().min(2),
  goal: z.string().min(2),
  keyMessage: z.string().min(2),
  sourceText: z.string().min(2),
  constraints: z.array(z.string().min(1)).default([]),
});

// ── 素材资产（MaterialAsset）──────────────────────────────────
// 用户提供的可用素材（视频片段、图片、文案等）。
// usableForSlotIds 标注该素材适合填补哪些结构槽位，
// strength 表示素材本身的质量/可用度（0~1）。
// filePath 为上传后的服务端存储路径（可选）。

export const AnalysisStatusSchema = z.enum([
  "pending",
  "analyzing",
  "ready",
  "error",
]);

export const MaterialAssetSchema = z.object({
  id: z.string().min(1),
  type: AssetTypeSchema,
  label: z.string().min(1),
  description: z.string().min(2),
  tags: z.array(z.string().min(1)),
  usableForSlotIds: z.array(z.string().min(1)).default([]),
  strength: z.number().min(0).max(1),
  filePath: z.string().optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  publicUrl: z.string().optional(),
  analysisStatus: AnalysisStatusSchema.optional(),
});

// ── 视频元数据（VideoMetadata）────────────────────────────────
// 由 ffprobe 提取的视频文件基础信息。
// 在 analyze-sample 流程中作为可选输入传入，帮助 AI 更精准地分配时长。

export const VideoMetadataSchema = z.object({
  durationSeconds: z.number().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  codec: z.string().min(1),
  bitrate: z.number().int().positive().optional(),
  format: z.string().min(1),
});

// ── 场景边界（SceneBoundary）──────────────────────────────────
// 由 FFmpeg scene detection 提取的镜头切换点。
// 用于辅助 shot classification 和 highlight scoring。

export const SceneBoundarySchema = z.object({
  sceneIndex: z.number().int().min(0),
  startTimeSeconds: z.number().min(0),
  endTimeSeconds: z.number().positive(),
});

// ── 素材缺口报告（GapReport）──────────────────────────────────
// 将用户素材与结构槽位匹配后，产出的缺口分析结果。
// - missingSlots: 没有合适素材覆盖的槽位，附带补全策略建议
// - reusableAssets: 可复用的素材及匹配度评分
// - coverageScore: 素材覆盖率 = 可复用数 / 总槽位数
//
// suggestedStrategy 补全策略枚举：
//   reorder     — 通过调整素材顺序复用
//   copywriting — 用文案/字幕填充
//   packaging   — 用包装元素（标题卡、动画等）替代
//   aigc        — 用 AI 生成内容补足
//   reuse       — 复用已有素材的其他角度

export const GapReportSchema = z.object({
  id: z.string().min(1),
  coverageScore: z.number().min(0).max(1),
  missingSlots: z.array(
    z.object({
      slotId: z.string().min(1),
      role: z.string().min(1),
      severity: z.enum(["low", "medium", "high"]),
      reason: z.string().min(2),
      suggestedStrategy: z.enum([
        "reorder",
        "copywriting",
        "packaging",
        "aigc",
        "reuse",
      ]),
    }),
  ),
  reusableAssets: z.array(
    z.object({
      assetId: z.string().min(1),
      slotId: z.string().min(1),
      fitScore: z.number().min(0).max(1),
      rationale: z.string().min(2),
    }),
  ),
  notes: z.array(z.string().min(1)),
});

// ── 时间线场景（TimelineScene）────────────────────────────────
// 时间线的最小执行单元。每个 scene 对应一个结构槽位的「具象化」：
// 不再是「需要什么素材」，而是「这段画面具体怎么拍、用什么素材」。
// gapHandledBy 标注该场景的素材缺口是如何被解决的。

export const TimelineSceneSchema = z.object({
  id: z.string().min(1),
  startSeconds: z.number().min(0),
  durationSeconds: z.number().positive(),
  title: z.string().min(1),
  script: z.string().min(2),
  visualDirection: z.string().min(2),
  sourceSlotIds: z.array(z.string().min(1)).min(1),
  materialAssetIds: z.array(z.string().min(1)).default([]),
  packaging: z.array(z.string().min(1)),
  gapHandledBy: z
    .enum([
      "direct_asset",
      "reorder",
      "copywriting",
      "packaging",
      "aigc",
      "reuse",
    ])
    .optional(),
});

// ── 生成的时间线（GeneratedTimeline）─────────────────────────
// 最终输出物：将 ViralStructure 的骨架 + ContentBrief 的意图
// + MaterialAsset 的素材 三者融合后，生成的可执行拍摄/剪辑计划。

export const GeneratedTimelineSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2),
  totalDurationSeconds: z.number().positive(),
  scenes: z.array(TimelineSceneSchema).min(1),
  packagingSummary: z.array(z.string().min(1)),
  validationNotes: z.array(z.string().min(1)),
});

// ── 生成选项（GenerationOptions）─────────────────────────────
// 用户对生成结果的调参偏好。传入 generatePlan 时影响节奏和字幕密度。

export const GenerationOptionsSchema = z.object({
  pacing: z.enum(["slow", "balanced", "fast"]).default("balanced"),
  subtitleDensity: z.enum(["low", "medium", "high"]).default("medium"),
  versionLabel: z.string().min(1).default("稳态展示版"),
});

// ── 运行时 AI 配置（Provider Configs）──────────────────────────
// 服务端运行时配置，支持 MiMo、DeepSeek、Seedance 三家提供者。
// API key 在存储时保持原值，返回前端时脱敏（仅显示首尾各4位）。

export const MiMoConfigSchema = z.object({
  baseUrl: z.string().url().default("https://api.volcengine.com/v1"),
  apiKey: z.string().min(1),
  model: z.string().min(1).default("mimo-v1"),
  fps: z.number().int().positive().default(30),
  mediaResolution: z.string().min(1).default("1080p"),
});

export const DeepSeekConfigSchema = z.object({
  baseUrl: z.string().url().default("https://api.deepseek.com/v1"),
  apiKey: z.string().min(1),
  model: z.string().min(1).default("deepseek-chat"),
});

export const SeedanceConfigSchema = z.object({
  baseUrl: z.string().url().default("https://api.volcengine.com/v1"),
  apiKey: z.string().min(1),
  model: z.string().min(1).default("seedance-v1"),
  duration: z.number().int().positive().default(10),
  ratio: z.string().min(1).default("16:9"),
  quality: z.enum(["low", "medium", "high"]).default("high"),
});

export const AiConfigSchema = z.object({
  mimo: MiMoConfigSchema,
  deepseek: DeepSeekConfigSchema,
  seedance: SeedanceConfigSchema,
});

// ═══════════════════════════════════════════════════════════════
// Seedance 视频生成 — 共享协议
// ═══════════════════════════════════════════════════════════════

/** Seedance 视频生成的输入：单个场景的生成参数 */
export const SeedanceGenerationInputSchema = z.object({
  sceneId: z.string().min(1),
  prompt: z.string().min(2),
  durationSeconds: z.number().int().positive(),
  ratio: z.string().min(1).default("16:9"),
});

/** Seedance 任务状态枚举 */
export const SeedanceTaskStatusEnum = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
]);

/** Seedance 任务状态 */
export const SeedanceTaskStatusSchema = z.object({
  taskId: z.string().min(1),
  status: SeedanceTaskStatusEnum,
  progress: z.number().int().min(0).max(100).optional(),
  resultUrl: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

/** 视频生成 job 状态 */
export const VideoJobStatusEnum = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
  "fallback",
]);

/** 视频生成 job */
export const VideoJobSchema = z.object({
  jobId: z.string().min(1),
  status: VideoJobStatusEnum,
  input: SeedanceGenerationInputSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  resultUrl: z.string().optional(),
  error: z.string().optional(),
  fallbackUsed: z.boolean().default(false),
  seedanceTaskId: z.string().optional(),
});

/** POST /api/video/generate 请求体（与 SeedanceGenerationInputSchema 完全一致） */
export const VideoGenerateRequestSchema = SeedanceGenerationInputSchema;

/** POST /api/video/generate 响应 */
export const VideoGenerateResponseSchema = z.object({
  jobId: z.string().min(1),
  status: VideoJobStatusEnum,
  createdAt: z.string().min(1),
});

/** GET /api/video/jobs/:id 响应 */
export const VideoJobStatusResponseSchema = z.object({
  jobId: z.string().min(1),
  status: VideoJobStatusEnum,
  input: SeedanceGenerationInputSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  progress: z.number().int().min(0).max(100).optional(),
  resultUrl: z.string().optional(),
  error: z.string().optional(),
  fallbackUsed: z.boolean().default(false),
});

// ── 类型导出 ──────────────────────────────────────────────────
// 所有类型由 z.infer 从 schema 推导，保持单一真相源。
// 外部模块只需 import 这些类型即可获得完整的类型安全。

export type TemplateId = z.infer<typeof TemplateIdSchema>;
export type AssetType = z.infer<typeof AssetTypeSchema>;
export type StructureSlot = z.infer<typeof StructureSlotSchema>;
export type ViralStructure = z.infer<typeof ViralStructureSchema>;
export type ContentBrief = z.infer<typeof ContentBriefSchema>;
export type MaterialAsset = z.infer<typeof MaterialAssetSchema>;
export type GapReport = z.infer<typeof GapReportSchema>;
export type TimelineScene = z.infer<typeof TimelineSceneSchema>;
export type GeneratedTimeline = z.infer<typeof GeneratedTimelineSchema>;
export type AnalysisStatus = z.infer<typeof AnalysisStatusSchema>;
export type GenerationOptions = z.infer<typeof GenerationOptionsSchema>;
export type VideoMetadata = z.infer<typeof VideoMetadataSchema>;
export type SceneBoundary = z.infer<typeof SceneBoundarySchema>;
export type MiMoConfig = z.infer<typeof MiMoConfigSchema>;
export type DeepSeekConfig = z.infer<typeof DeepSeekConfigSchema>;
export type SeedanceConfig = z.infer<typeof SeedanceConfigSchema>;
export type AiConfig = z.infer<typeof AiConfigSchema>;
export type SeedanceGenerationInput = z.infer<typeof SeedanceGenerationInputSchema>;
export type SeedanceTaskStatusEnum = z.infer<typeof SeedanceTaskStatusEnum>;
export type SeedanceTaskStatus = z.infer<typeof SeedanceTaskStatusSchema>;
export type VideoJobStatusEnum = z.infer<typeof VideoJobStatusEnum>;
export type VideoJob = z.infer<typeof VideoJobSchema>;
export type VideoGenerateRequest = z.infer<typeof VideoGenerateRequestSchema>;
export type VideoGenerateResponse = z.infer<typeof VideoGenerateResponseSchema>;
export type VideoJobStatusResponse = z.infer<typeof VideoJobStatusResponseSchema>;
