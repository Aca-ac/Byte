import { z } from "zod";

// ── 模板与资产枚举 ──────────────────────────────────────────────
// 每新增一个模板，需同步更新 templates.ts 的 structureTemplates 列表

export const TemplateIdSchema = z.enum([
  "local-life-record", // 家乡记录 / 生活探店
  "emotional-minimal", // 情感共鸣 / 极简治愈
  "knowledge-explainer", // 知识科普 / 职场技能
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
  /** 分析结果来源：mimo=真实视频理解，deepseek=文本推理，mock=示例模板，openai-compatible=通用模型 */
  analysisSource: z
    .enum(["mimo", "deepseek", "mock", "openai-compatible"])
    .optional(),
  /** 若使用了兜底方案，记录原因 */
  fallbackReason: z.string().optional(),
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

// ═══════════════════════════════════════════════════════════════
// Creative staged artifacts — questions, storyboard, diagnosis, plan
// ═══════════════════════════════════════════════════════════════

export const KnowledgeMatchSummarySchema = z.object({
  caseId: z.string().min(1),
  title: z.string().min(1),
  score: z.number(),
  reason: z.string().min(1),
});

export const StoryboardSceneDraftSchema = z.object({
  id: z.string().min(1),
  purpose: z.string().min(1),
  startSeconds: z.number().min(0),
  durationSeconds: z.number().positive(),
  visualDirection: z.string().min(2),
  subtitleDraft: z.string().min(1),
  requiredAssetTypes: z.array(AssetTypeSchema).min(1),
  referenceSource: z.string().min(1),
  sourceSlotIds: z.array(z.string().min(1)).min(1),
  knowledgeCaseIds: z.array(z.string().min(1)).default([]),
});

export const StoryboardDraftSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2),
  totalDurationSeconds: z.number().min(15).max(30),
  scenes: z.array(StoryboardSceneDraftSchema).min(1).max(7),
  knowledgeMatches: z.array(KnowledgeMatchSummarySchema).default([]),
  assumptions: z.array(z.string().min(1)).default([]),
});

export const MaterialDiagnosisStatusSchema = z.enum([
  "covered",
  "weak-match",
  "missing",
  "packaging",
  "ai-assist",
  "ignored",
]);

export const DiagnosisActionSchema = z.enum([
  "upload",
  "aigc",
  "packaging",
  "reorder",
  "reuse",
  "copywriting",
  "ignore",
]);

export const MaterialDiagnosisItemSchema = z.object({
  sceneId: z.string().min(1),
  status: MaterialDiagnosisStatusSchema,
  impact: z.string().min(2),
  recommendedActions: z.array(DiagnosisActionSchema).min(1),
  materialAssetIds: z.array(z.string().min(1)).default([]),
});

export const MaterialDiagnosisSchema = z.object({
  id: z.string().min(1),
  storyboardId: z.string().min(1),
  coverageScore: z.number().min(0).max(1),
  items: z.array(MaterialDiagnosisItemSchema).min(1),
});

export const GenerationRouteSchema = z.enum([
  "material-reuse",
  "crop-zoom",
  "subtitle-packaging",
  "dynamic-card",
  "seedance-video",
  "remotion-composite",
  "hyperframes-html",
  "hybrid",
]);

export const FallbackGenerationRouteSchema = z.enum([
  "material-reuse",
  "crop-zoom",
  "subtitle-packaging",
  "dynamic-card",
  "remotion-composite",
  "hyperframes-html",
]);

export const ExpectedGenerationOutputSchema = z.enum([
  "reused-asset",
  "edited-clip",
  "subtitle-track",
  "motion-card",
  "generated-video",
  "rendered-segment",
  "rendered-composite",
  "html-render",
  "hybrid-artifact",
]);

export const PackagingAtomKindSchema = z.enum([
  "subtitle-style",
  "title-card",
  "transition",
  "cover-suggestion",
  "sticker",
  "decoration",
]);

export const PackagingAtomSchema = z.object({
  id: z.string().min(1),
  kind: PackagingAtomKindSchema,
  label: z.string().min(1),
  description: z.string().min(2),
  params: z.record(z.string(), z.unknown()).default({}),
});

export const VersionVariantSchema = z.enum([
  "balanced",
  "high-click",
  "high-convert",
  "high-rhythm",
  "high-quality",
]);

export const HybridSubRouteSchema = z.object({
  route: FallbackGenerationRouteSchema,
  reason: z.string().min(2),
});

export const SceneGenerationParamsSchema = z
  .record(z.string(), z.unknown())
  .superRefine((params, ctx) => {
    const subRoutes = params.subRoutes;
    if (subRoutes === undefined) return;

    const result = z.array(HybridSubRouteSchema).min(1).safeParse(subRoutes);
    if (!result.success) {
      ctx.addIssue({
        code: "custom",
        message: "params.subRoutes must be valid fallback subroutes",
        path: ["subRoutes"],
      });
    }
  });

export const SceneGenerationPlanSchema = z
  .object({
    sceneId: z.string().min(1),
    route: GenerationRouteSchema,
    reason: z.string().min(2),
    inputAssets: z.array(z.string().min(1)),
    params: SceneGenerationParamsSchema,
    expectedOutput: ExpectedGenerationOutputSchema,
    fallbackRoute: FallbackGenerationRouteSchema,
    displayLabel: z.string().min(1),
    packagingAtoms: z.array(PackagingAtomSchema).default([]),
    knowledgeCaseIds: z.array(z.string().min(1)).default([]),
  })
  .superRefine((plan, ctx) => {
    if (plan.route === "hybrid") {
      const subRoutes = plan.params.subRoutes;
      const result = z.array(HybridSubRouteSchema).min(1).safeParse(subRoutes);
      if (!result.success) {
        ctx.addIssue({
          code: "custom",
          message: "hybrid route requires params.subRoutes",
          path: ["params", "subRoutes"],
        });
      }
    }
  });

const LegacyGenerationRouteSchema = z.object({
  sceneId: z.string().min(1),
  route: z.enum([
    "reuse",
    "crop",
    "packaging",
    "aigc",
    "dynamic-card",
    "compose",
  ]),
  label: z.string().min(1),
  reason: z.string().min(2),
});

export const ExecutablePlanSchema = z.object({
  id: z.string().min(1),
  storyboardId: z.string().min(1),
  diagnosisId: z.string().min(1),
  timeline: GeneratedTimelineSchema,
  generationRoutes: z
    .array(z.union([LegacyGenerationRouteSchema, SceneGenerationPlanSchema]))
    .min(1),
  status: z.enum(["draft", "ready", "needs-regeneration"]),
});

// ── 生成选项（GenerationOptions）─────────────────────────────
// 用户对生成结果的调参偏好。传入 generatePlan 时影响节奏和字幕密度。

export const GenerationOptionsSchema = z.object({
  pacing: z.enum(["slow", "balanced", "fast"]).default("balanced"),
  subtitleDensity: z.enum(["low", "medium", "high"]).default("medium"),
  versionLabel: z.string().min(1).default("稳态展示版"),
});

// ── 创作问答（LLM 向用户提问以优化方案）─────────────────────
// LLM 在生成创作方案时，可选择性地向用户提问（选择题 + "其他"输入），
// 最多 5 题，以给出更精准的方案。

export const CreativeQuestionOptionSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
});

export const CreativeQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  options: z.array(CreativeQuestionOptionSchema).min(2).max(6),
  allowCustom: z.boolean().default(true),
  reason: z.string().optional(),
});

export const CreativeAnswerSchema = z.object({
  questionId: z.string().min(1),
  value: z.string().min(1),
  isCustom: z.boolean().default(false),
});

export const CreativeQuestionSetSchema = z.object({
  questions: z.array(CreativeQuestionSchema).max(3),
  assumptions: z.array(z.string().min(1)).default([]),
});

// ═══════════════════════════════════════════════════════════════
// Knowledge base — human-curated structure cases, not vector RAG
// ═══════════════════════════════════════════════════════════════

export const KnowledgeCaseCategorySchema = z.enum([
  "local-life",
  "knowledge",
  "product",
  "emotional",
  "mixed",
]);

export const KnowledgeGapStrategySchema = z.enum([
  "upload",
  "aigc",
  "packaging",
  "reorder",
  "reuse",
  "copywriting",
  "ignore",
]);

export const KnowledgeCaseSlotSchema = z.object({
  phase: StructureSlotSchema.shape.phase,
  role: z.string().min(1),
  beat: z.string().min(2),
  durationSeconds: z.number().positive(),
  visualNeed: z.string().min(2),
  requiredAssetTypes: z.array(AssetTypeSchema).min(1),
  packaging: z.array(z.string().min(1)).default([]),
  audioCue: z.string().optional(),
  subtitleCue: z.string().optional(),
});

export const KnowledgeGapPatternSchema = z.object({
  missing: z.string().min(1),
  impact: z.string().min(2),
  strategy: KnowledgeGapStrategySchema,
  recommendation: z.string().min(2),
});

export const KnowledgeCaseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2),
  category: KnowledgeCaseCategorySchema,
  templateId: TemplateIdSchema,
  source: z.object({
    platform: z.string().min(1),
    title: z.string().min(1),
    author: z.string().optional(),
    url: z.string().url().optional(),
    observationNotes: z.string().min(2),
    usage: z.string().min(2),
  }),
  summary: z.string().min(8),
  structureSlots: z.array(KnowledgeCaseSlotSchema).min(1),
  transferRules: z.object({
    fits: z.array(z.string().min(1)).min(1),
    avoid: z.array(z.string().min(1)).default([]),
    adaptationNotes: z.array(z.string().min(1)).default([]),
  }),
  gapPatterns: z.array(KnowledgeGapPatternSchema).min(1),
  packagingAtoms: z.array(z.string().min(1)).default([]),
  scoreTags: z.array(z.string().min(1)).min(1),
  embeddingText: z.string().min(10),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const KnowledgeCaseQuerySchema = z.object({
  templateId: TemplateIdSchema.optional(),
  category: KnowledgeCaseCategorySchema.optional(),
  contentTags: z.array(z.string().min(1)).default([]),
  goal: z.string().optional(),
  materialTypes: z.array(AssetTypeSchema).default([]),
  limit: z.number().int().positive().max(10).default(5),
});

export const KnowledgeCaseMatchSchema = z.object({
  case: KnowledgeCaseSchema,
  score: z.number(),
  matchedTags: z.array(z.string()),
  reason: z.string().min(1),
});

// ═══════════════════════════════════════════════════════════════
// Prompt template management — runtime overrides with versions
// ═══════════════════════════════════════════════════════════════

export const PromptProviderSchema = z.enum([
  "mimo",
  "deepseek",
  "seedance",
  "remotion",
  "openai-compat",
]);

export const PromptTemplateVersionStatusSchema = z.enum([
  "draft",
  "active",
  "archived",
]);

export const PromptTemplateVersionSchema = z.object({
  version: z.string().min(1),
  status: PromptTemplateVersionStatusSchema,
  isActive: z.boolean(),
  systemPrompt: z.string().min(1),
  userPromptTemplate: z.string().min(1),
  changelog: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const PromptTemplateSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    provider: PromptProviderSchema,
    step: z.string().min(1),
    inputSchema: z.string().min(1),
    outputSchema: z.string().min(1),
    versions: z.array(PromptTemplateVersionSchema).min(1),
    activeVersion: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .superRefine((template, ctx) => {
    const activeVersions = template.versions.filter(
      (version) => version.isActive,
    );
    if (activeVersions.length !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "Exactly one prompt version must be active",
        path: ["versions"],
      });
    }
    if (
      !template.versions.some(
        (version) => version.version === template.activeVersion,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        message: "activeVersion must reference an existing version",
        path: ["activeVersion"],
      });
    }
  });

export const PromptTemplateOverrideStoreSchema = z.object({
  templates: z.array(PromptTemplateSchema),
  updatedAt: z.string().min(1),
});

// ── 运行时 AI 配置（Provider Configs）──────────────────────────
// 服务端运行时配置，支持 MiMo、DeepSeek、Seedance 三家提供者。
// API key 在存储时保持原值，返回前端时脱敏（仅显示首尾各4位）。

export const MiMoMediaResolutionSchema = z.enum(["default", "max"]);

export const MiMoConfigSchema = z.object({
  baseUrl: z.string().url().default("https://api.xiaomimimo.com/v1"),
  apiKey: z.string().min(1),
  model: z.string().min(1).default("mimo-v2.5"),
  fps: z
    .preprocess((value) => {
      const fps = Number(value);
      if (!Number.isFinite(fps) || fps > 10) return 2;
      return Math.max(0.1, fps);
    }, z.number().min(0.1).max(10))
    .default(2),
  mediaResolution: z
    .preprocess(
      (value) => (value === "max" ? "max" : "default"),
      MiMoMediaResolutionSchema,
    )
    .default("default"),
});

export const DeepSeekConfigSchema = z.object({
  baseUrl: z.string().url().default("https://api.deepseek.com/v1"),
  apiKey: z.string().min(1),
  model: z.string().min(1).default("deepseek-chat"),
});

export const SeedanceConfigSchema = z.object({
  baseUrl: z.string().url().default("https://ark.cn-beijing.volces.com/api/v3"),
  apiKey: z.string().min(1),
  model: z.string().min(1).default("doubao-seedance-1-5-pro-251215"),
  duration: z.number().int().min(4).max(12).default(5),
  ratio: z.string().min(1).default("16:9"),
  cameraFixed: z.boolean().default(false),
  watermark: z.boolean().default(true),
  /** 保留字段，Ark API 不使用 */
  quality: z.enum(["low", "medium", "high"]).default("high"),
});

/** 公网基础地址：供 MiMo / Seedance 拉取 /media 资源 */
export const PublicBaseUrlConfigSchema = z.object({
  publicBaseUrl: z
    .string()
    .transform((value) => value.trim().replace(/\/+$/, ""))
    .refine((value) => value === "" || /^https?:\/\/.+/i.test(value), {
      message: "publicBaseUrl must be http(s) URL or empty",
    }),
});

export const AiConfigSchema = z.object({
  mimo: MiMoConfigSchema,
  deepseek: DeepSeekConfigSchema,
  seedance: SeedanceConfigSchema,
  publicBaseUrl: z.string().default(""),
});

// ═══════════════════════════════════════════════════════════════
// Seedance 视频生成 — 共享协议
// ═══════════════════════════════════════════════════════════════

export const SeedanceImageUrlSchema = z.union([
  z
    .string()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), {
      message: "imageUrl must be an http(s) URL",
    }),
  z
    .string()
    .regex(
      /^\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp)(?:\?access=[A-Za-z0-9_.-]+)?$/i,
      "imageUrl must be an absolute URL or an uploaded /media image path",
    ),
]);

/** Seedance 视频生成的输入：单个场景的生成参数 */
export const SeedanceGenerationInputSchema = z.object({
  sceneId: z.string().min(1),
  prompt: z.string().min(2),
  durationSeconds: z.number().int().min(4).max(12),
  ratio: z.string().min(1).default("16:9"),
  /** 图生视频：公网可访问图片 URL，或服务端可补全的 /media 上传图片路径 */
  imageUrl: SeedanceImageUrlSchema.optional(),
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

export const JobStatusStateSchema = z.enum([
  "queued",
  "rendering",
  "succeeded",
  "failed",
  "fallback",
]);

export const JobStatusSchema = z
  .object({
    status: JobStatusStateSchema,
    progress: z.number().int().min(0).max(100).default(0),
    failureReason: z.string().min(1).optional(),
    fallbackLabel: z.string().min(1).optional(),
    updatedAt: z.string().min(1),
  })
  .superRefine((jobStatus, ctx) => {
    if (
      (jobStatus.status === "failed" || jobStatus.status === "fallback") &&
      !jobStatus.failureReason
    ) {
      ctx.addIssue({
        code: "custom",
        message: "failed and fallback statuses require failureReason",
        path: ["failureReason"],
      });
    }

    if (jobStatus.status === "fallback" && !jobStatus.fallbackLabel) {
      ctx.addIssue({
        code: "custom",
        message: "fallback status requires fallbackLabel",
        path: ["fallbackLabel"],
      });
    }
  });

export const WorkflowArtifactSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["preview", "download", "log", "metadata"]),
  url: z.string().min(1),
  label: z.string().min(1),
  mimeType: z.string().min(1).optional(),
});

export const WorkflowJobSchema = z
  .object({
    ownerId: z.string().min(1).default("demo"),
    jobId: z.string().min(1),
    planId: z.string().min(1),
    mode: z.enum(["full-video", "scene-regeneration"]),
    targetSceneId: z.string().min(1).optional(),
    status: JobStatusSchema,
    versionVariant: VersionVariantSchema.default("balanced"),
    scenePlans: z.array(SceneGenerationPlanSchema).min(1),
    artifacts: z.array(WorkflowArtifactSchema).default([]),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .superRefine((job, ctx) => {
    if (job.mode !== "scene-regeneration") return;

    if (!job.targetSceneId) {
      ctx.addIssue({
        code: "custom",
        message: "scene-regeneration jobs require targetSceneId",
        path: ["targetSceneId"],
      });
      return;
    }

    if (!job.scenePlans.some((scene) => scene.sceneId === job.targetSceneId)) {
      ctx.addIssue({
        code: "custom",
        message: "targetSceneId must reference one of scenePlans",
        path: ["targetSceneId"],
      });
    }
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
  ownerId: z.string().min(1).default("demo"),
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

// ═══════════════════════════════════════════════════════════════
// Structure experience library — curated human cases, not RAG
// ═══════════════════════════════════════════════════════════════

export const StructureExperienceCaseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  templateId: TemplateIdSchema,
  applicableContent: z.string().min(1),
  contentTags: z.array(z.string().min(1)).min(1),
  hookType: z.string().min(1),
  pacing: z.string().min(1),
  packaging: z.array(z.string().min(1)).min(1),
  requiredAssetTypes: z.array(AssetTypeSchema).min(1),
  commonGaps: z.array(z.string().min(1)).min(1),
  suggestions: z.array(z.string().min(1)).min(1),
  fitForGoals: z.array(z.string().min(1)).min(1),
});

export const StructureExperienceQuerySchema = z.object({
  templateId: TemplateIdSchema.optional(),
  contentTags: z.array(z.string().min(1)).default([]),
  goal: z.string().optional(),
  materialTypes: z.array(AssetTypeSchema).default([]),
  limit: z.number().int().positive().max(10).default(3),
});

export const StructureExperienceMatchSchema = z.object({
  case: StructureExperienceCaseSchema,
  score: z.number(),
  matchedTags: z.array(z.string()),
  reason: z.string().min(1),
});

// ═══════════════════════════════════════════════════════════════
// Pipeline 共享枚举
// ═══════════════════════════════════════════════════════════════

/**
 * Pipeline 阶段枚举 — 描述 AI 视频创作流水线的每个阶段。
 * 用于 AiPipelineRun 的 stage 字段，避免使用泛型字符串。
 */
export const PipelineStageSchema = z.enum([
  "sample-video-understanding",
  "structure-analysis",
  "reference-analysis",
  "brief-completion",
  "material-understanding",
  "transfer-planning",
  "storyboard",
  "asset-diagnosis",
  "executable-plan",
  "video-task",
  "preview-render",
  "video-generation",
]);

/**
 * Pipeline 执行状态枚举 — 描述每个阶段的执行状态。
 * 与 SeedanceTaskStatusEnum 值一致，统一复用。
 */
export const PipelineRunStatusSchema = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
  "fallback",
  "skipped",
]);

// ═══════════════════════════════════════════════════════════════
// 视频理解 — MiMo 输入/输出
// ═══════════════════════════════════════════════════════════════

/**
 * MiMo 视频理解的输入：视频路径/URL + 样本元信息。
 * 来自 API 层的请求参数或编排器的上游输出。
 */
export const VideoUnderstandingInputSchema = z.object({
  videoFilePath: z.string().optional(),
  /** 公网可访问的视频 URL，供多模态模型直接理解画面 */
  videoUrl: z.string().url().optional(),
  sampleName: z.string().min(1),
  templateId: TemplateIdSchema,
  durationSeconds: z.number().positive().optional(),
  videoMetadata: VideoMetadataSchema.optional(),
});

/**
 * 镜头类型枚举 — MiMo 视频理解中识别的镜头类型。
 * 区别于 FFmpeg 启发式分类，这是语义理解的结果。
 */
export const ShotTypeSchema = z.enum([
  "wide",
  "medium",
  "close_up",
  "detail",
  "motion",
  "static",
  "fast_cut",
]);

/**
 * 节奏模式枚举 — MiMo 检测到的视频整体节奏模式。
 */
export const RhythmPatternSchema = z.enum([
  "fast_cut",
  "slow_build",
  "balanced",
  "irregular",
]);

/**
 * 视频场景描述 — MiMo 视频理解中识别的单个场景。
 * 语义理解结果，包含检测到的物体、动作、屏幕文字。
 * 区别于 SceneBoundary（FFmpeg 物理检测），这是语义层面的场景分析。
 */
export const VideoSceneDescriptionSchema = z.object({
  sceneIndex: z.number().int().min(0),
  startTimeSeconds: z.number().min(0),
  endTimeSeconds: z.number().positive(),
  description: z.string().min(2),
  objects: z.array(z.string().min(1)),
  actions: z.array(z.string().min(1)),
  onScreenText: z.array(z.string().min(1)),
  shotType: ShotTypeSchema.default("medium"),
});

/**
 * 视频理解结果 — MiMo 对样本视频的语义理解输出。
 *
 * 含义：MiMo 从视频中提取的语义信息（场景描述、物体、动作、节奏模式）。
 * 不是：生成的视频内容、渲染结果、或 FFmpeg 物理分析数据。
 *
 * 与 VideoMetadataSchema（ffprobe 物理数据）的区别：
 * - VideoMetadataSchema: 物理属性（分辨率、帧率、编码）
 * - VideoUnderstandingOutputSchema: 语义理解（场景内容、风格、结构检测）
 */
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
    rhythmPattern: RhythmPatternSchema,
    dominantShotTypes: z.array(z.string().min(1)),
  }),
  processingNotes: z.array(z.string().min(1)),
});

/** 别名 — 与 VideoUnderstandingOutputSchema 相同，用于强调"结果"语义 */
export const VideoUnderstandingResultSchema = VideoUnderstandingOutputSchema;

// ═══════════════════════════════════════════════════════════════
// 视频源输入 — 支持 URL / Base64 / 文件路径
// ═══════════════════════════════════════════════════════════════

/**
 * 视频源输入 — 判别联合，支持三种输入方式：
 * - url: 远程视频 URL
 * - base64: Base64 编码的视频内容
 * - file: 本地文件路径（上传后）
 */
export const VideoSourceInputSchema = z.discriminatedUnion("sourceType", [
  z.object({
    sourceType: z.literal("url"),
    url: z.string().url(),
  }),
  z.object({
    sourceType: z.literal("base64"),
    content: z.string().min(1),
  }),
  z.object({
    sourceType: z.literal("file"),
    filePath: z.string().min(1),
  }),
]);

// ═══════════════════════════════════════════════════════════════
// 结构分析输入
// ═══════════════════════════════════════════════════════════════

/**
 * 结构分析输入 — MiMo 结构分析的输入。
 * 从视频理解结果中提取 ViralStructure。
 */
export const StructureAnalysisInputSchema = z.object({
  videoUnderstanding: VideoUnderstandingOutputSchema,
  templateId: TemplateIdSchema,
  sampleName: z.string().min(1),
  durationSeconds: z.number().positive().optional(),
});

// ═══════════════════════════════════════════════════════════════
// 素材理解 — DeepSeek 输入/输出
// ═══════════════════════════════════════════════════════════════

/** DeepSeek 素材理解的输入：素材列表 + 结构骨架 + 内容简报 */
export const MaterialUnderstandingInputSchema = z.object({
  materials: z.array(MaterialAssetSchema).min(1),
  structure: ViralStructureSchema,
  brief: ContentBriefSchema,
});

/**
 * 素材理解条目 — DeepSeek 对单个素材与单个槽位的匹配分析。
 */
export const MaterialUnderstandingItemSchema = z.object({
  assetId: z.string().min(1),
  slotId: z.string().min(1),
  relevanceScore: z.number().min(0).max(1),
  reasoning: z.string().min(2),
  suggestedUse: z.string().min(2),
});

/**
 * 素材理解结果 — DeepSeek 对全部素材的覆盖分析。
 *
 * 含义：DeepSeek 对用户素材与结构槽位匹配关系的推理结果。
 * 不是：视频理解结果（那是 MiMo 的职责）。
 */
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

/** 别名 — 与 MaterialUnderstandingOutputSchema 相同，用于强调"结果"语义 */
export const MaterialUnderstandingResultSchema =
  MaterialUnderstandingOutputSchema;

/** DeepSeek 迁移规划的输入：结构 + 简报 + 素材理解结果 + 生成选项 */
export const PlanningMemorySchema = z.object({
  priorPlan: ExecutablePlanSchema.nullable().optional(),
  answers: z.array(CreativeAnswerSchema).max(100).default([]),
});
export type PlanningMemory = z.infer<typeof PlanningMemorySchema>;

export const TransferPlanningInputSchema = z.object({
  structure: ViralStructureSchema,
  brief: ContentBriefSchema,
  materialUnderstanding: MaterialUnderstandingOutputSchema,
  memory: PlanningMemorySchema.optional(),
  options: GenerationOptionsSchema.optional(),
  knowledgeMatches: z.array(KnowledgeCaseMatchSchema).default([]),
});

// ═══════════════════════════════════════════════════════════════
// 编排器输入/输出
// ═══════════════════════════════════════════════════════════════

/**
 * 编排器输入 — 完整的 AI 流水线输入参数。
 */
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

/** 单步时间统计 */
export const StepTimingSchema = z.object({
  stepName: z.string().min(1),
  durationMs: z.number().int().nonnegative(),
});

/**
 * 视频生成准备 — Seedance 生成参数（不实际调用 Seedance）。
 * 编排器 Step 5 的输出，为下游 Seedance 调用准备参数。
 */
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

/**
 * 编排器输出 — 完整的 AI 流水线输出。
 * 包含每一步的结果（如果该步成功）和错误信息（如果失败）。
 */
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

// ═══════════════════════════════════════════════════════════════
// Pipeline 执行状态
// ═══════════════════════════════════════════════════════════════

/**
 * AI Pipeline 执行记录 — 代表一次完整的流水线执行。
 * 用于前端进度 UI、编排器状态追踪、重试管理。
 *
 * 注意：这是一次执行的状态记录，不是流水线定义本身。
 */
export const AiPipelineRunSchema = z.object({
  id: z.string().min(1),
  stage: PipelineStageSchema,
  status: PipelineRunStatusSchema,
  provider: z.string().min(1).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  startedAt: z.string().min(1).optional(),
  completedAt: z.string().min(1).optional(),
  progress: z.number().int().min(0).max(100).optional(),
  inputHash: z.string().min(1).optional(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  error: z.string().optional(),
  fallbackUsed: z.boolean().default(false),
  fallbackReason: z.string().min(1).optional(),
});

export const CreativeRunStatusSchema = z.enum([
  "succeeded",
  "partial",
  "fallback",
  "failed",
]);

export const CreativeRunSchema = z.object({
  id: z.string().min(1),
  status: CreativeRunStatusSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  stages: z.array(AiPipelineRunSchema).min(1),
  storyboard: StoryboardDraftSchema,
  diagnosis: MaterialDiagnosisSchema,
  executablePlan: ExecutablePlanSchema,
  fallbackUsed: z.boolean().default(false),
  fallbackReason: z.string().min(1).optional(),
});

// ═══════════════════════════════════════════════════════════════
// Project library persistence
// ═══════════════════════════════════════════════════════════════

export const ProjectStatusSchema = z.enum([
  "draft",
  "uploaded",
  "analyzed",
  "brief",
  "diagnosis",
  "plan-ready",
  "generating",
  "exported",
  "failed",
]);

export const ReferenceVideoSchema = z.object({
  fileName: z.string().min(1),
  storedAs: z.string().min(1).optional(),
  coverUrl: z.string().min(1).optional(),
  durationSeconds: z.number().positive().optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  uploadedAt: z.string().min(1),
});

export const ProjectGapSummarySchema = z.object({
  coveredCount: z.number().int().nonnegative(),
  totalCount: z.number().int().nonnegative(),
  weakCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
});

export const ProjectVideoJobSummarySchema = z.object({
  jobId: z.string().min(1),
  status: VideoJobStatusEnum,
  provider: z.string().min(1).optional(),
  previewUrl: z.string().min(1).optional(),
  downloadUrl: z.string().min(1).optional(),
  fallbackUsed: z.boolean().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const ProjectVersionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  storyboard: StoryboardDraftSchema.nullable(),
  diagnosis: MaterialDiagnosisSchema.nullable(),
  executablePlan: ExecutablePlanSchema.nullable(),
  videoJobs: z.array(ProjectVideoJobSummarySchema).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const ProjectRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  status: ProjectStatusSchema,
  templateId: TemplateIdSchema,
  referenceVideo: ReferenceVideoSchema.nullable(),
  structure: ViralStructureSchema.nullable(),
  brief: ContentBriefSchema.nullable(),
  materials: z.array(MaterialAssetSchema),
  gapReport: ProjectGapSummarySchema.nullable(),
  timeline: GeneratedTimelineSchema.nullable(),
  videoJobs: z.array(ProjectVideoJobSummarySchema).default([]),
  creativeQuestions: CreativeQuestionSetSchema.nullable().optional(),
  creativeAnswers: z.array(CreativeAnswerSchema).default([]),
  storyboard: StoryboardDraftSchema.nullable().optional(),
  materialDiagnosis: MaterialDiagnosisSchema.nullable().optional(),
  executablePlan: ExecutablePlanSchema.nullable().optional(),
  creativeRun: CreativeRunSchema.nullable().optional(),
  knowledgeMatches: z.array(KnowledgeMatchSummarySchema).default([]),
  versions: z.array(ProjectVersionSchema).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const UserProjectStoreSchema = z.object({
  username: z.string().min(1),
  projects: z.array(ProjectRecordSchema),
  updatedAt: z.string().min(1),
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
export type CreativeQuestion = z.infer<typeof CreativeQuestionSchema>;
export type CreativeQuestionOption = z.infer<
  typeof CreativeQuestionOptionSchema
>;
export type CreativeAnswer = z.infer<typeof CreativeAnswerSchema>;
export type CreativeQuestionSet = z.infer<typeof CreativeQuestionSetSchema>;
export type KnowledgeCaseCategory = z.infer<typeof KnowledgeCaseCategorySchema>;
export type KnowledgeGapStrategy = z.infer<typeof KnowledgeGapStrategySchema>;
export type KnowledgeCaseSlot = z.infer<typeof KnowledgeCaseSlotSchema>;
export type KnowledgeGapPattern = z.infer<typeof KnowledgeGapPatternSchema>;
export type KnowledgeCase = z.infer<typeof KnowledgeCaseSchema>;
export type KnowledgeCaseQuery = z.infer<typeof KnowledgeCaseQuerySchema>;
export type KnowledgeCaseMatch = z.infer<typeof KnowledgeCaseMatchSchema>;
export type PromptTemplateProvider = z.infer<typeof PromptProviderSchema>;
export type PromptTemplateVersionStatus = z.infer<
  typeof PromptTemplateVersionStatusSchema
>;
export type PromptTemplateVersion = z.infer<typeof PromptTemplateVersionSchema>;
export type PromptTemplate = z.infer<typeof PromptTemplateSchema>;
export type PromptTemplateOverrideStore = z.infer<
  typeof PromptTemplateOverrideStoreSchema
>;
export type VideoMetadata = z.infer<typeof VideoMetadataSchema>;
export type SceneBoundary = z.infer<typeof SceneBoundarySchema>;
export type MiMoConfig = z.infer<typeof MiMoConfigSchema>;
export type DeepSeekConfig = z.infer<typeof DeepSeekConfigSchema>;
export type SeedanceConfig = z.infer<typeof SeedanceConfigSchema>;
export type PublicBaseUrlConfig = z.infer<typeof PublicBaseUrlConfigSchema>;
export type AiConfig = z.infer<typeof AiConfigSchema>;
export type SeedanceGenerationInput = z.infer<
  typeof SeedanceGenerationInputSchema
>;
export type SeedanceTaskStatusEnum = z.infer<typeof SeedanceTaskStatusEnum>;
export type SeedanceTaskStatus = z.infer<typeof SeedanceTaskStatusSchema>;
export type JobStatusState = z.infer<typeof JobStatusStateSchema>;
export type JobStatus = z.infer<typeof JobStatusSchema>;
export type WorkflowArtifact = z.infer<typeof WorkflowArtifactSchema>;
export type WorkflowJob = z.infer<typeof WorkflowJobSchema>;
export type VideoJobStatusEnum = z.infer<typeof VideoJobStatusEnum>;
export type VideoJob = z.infer<typeof VideoJobSchema>;
export type VideoGenerateRequest = z.infer<typeof VideoGenerateRequestSchema>;
export type VideoGenerateResponse = z.infer<typeof VideoGenerateResponseSchema>;
export type VideoJobStatusResponse = z.infer<
  typeof VideoJobStatusResponseSchema
>;
export type KnowledgeMatchSummary = z.infer<typeof KnowledgeMatchSummarySchema>;
export type StoryboardSceneDraft = z.infer<typeof StoryboardSceneDraftSchema>;
export type StoryboardDraft = z.infer<typeof StoryboardDraftSchema>;
export type MaterialDiagnosisStatus = z.infer<
  typeof MaterialDiagnosisStatusSchema
>;
export type DiagnosisAction = z.infer<typeof DiagnosisActionSchema>;
export type MaterialDiagnosisItem = z.infer<typeof MaterialDiagnosisItemSchema>;
export type MaterialDiagnosis = z.infer<typeof MaterialDiagnosisSchema>;
export type GenerationRoute = z.infer<typeof GenerationRouteSchema>;
export type FallbackGenerationRoute = z.infer<
  typeof FallbackGenerationRouteSchema
>;
export type ExpectedGenerationOutput = z.infer<
  typeof ExpectedGenerationOutputSchema
>;
export type PackagingAtomKind = z.infer<typeof PackagingAtomKindSchema>;
export type PackagingAtom = z.infer<typeof PackagingAtomSchema>;
export type VersionVariant = z.infer<typeof VersionVariantSchema>;
export type HybridSubRoute = z.infer<typeof HybridSubRouteSchema>;
export type SceneGenerationParams = z.infer<typeof SceneGenerationParamsSchema>;
export type SceneGenerationPlan = z.infer<typeof SceneGenerationPlanSchema>;
export type ExecutablePlan = z.infer<typeof ExecutablePlanSchema>;
export type StructureExperienceCase = z.infer<
  typeof StructureExperienceCaseSchema
>;
export type StructureExperienceQuery = z.infer<
  typeof StructureExperienceQuerySchema
>;
export type StructureExperienceMatch = z.infer<
  typeof StructureExperienceMatchSchema
>;
export type PipelineStage = z.infer<typeof PipelineStageSchema>;
export type PipelineRunStatus = z.infer<typeof PipelineRunStatusSchema>;
export type CreativeRunStatus = z.infer<typeof CreativeRunStatusSchema>;
export type ShotType = z.infer<typeof ShotTypeSchema>;
export type RhythmPattern = z.infer<typeof RhythmPatternSchema>;
export type VideoUnderstandingInput = z.infer<
  typeof VideoUnderstandingInputSchema
>;
export type VideoSceneDescription = z.infer<typeof VideoSceneDescriptionSchema>;
export type VideoUnderstandingOutput = z.infer<
  typeof VideoUnderstandingOutputSchema
>;
export type VideoUnderstandingResult = z.infer<
  typeof VideoUnderstandingResultSchema
>;
export type VideoSourceInput = z.infer<typeof VideoSourceInputSchema>;
export type StructureAnalysisInput = z.infer<
  typeof StructureAnalysisInputSchema
>;
export type MaterialUnderstandingItem = z.infer<
  typeof MaterialUnderstandingItemSchema
>;
export type MaterialUnderstandingOutput = z.infer<
  typeof MaterialUnderstandingOutputSchema
>;
export type MaterialUnderstandingInput = z.infer<
  typeof MaterialUnderstandingInputSchema
>;
export type MaterialUnderstandingResult = z.infer<
  typeof MaterialUnderstandingResultSchema
>;
export type TransferPlanningInput = z.infer<typeof TransferPlanningInputSchema>;
export type OrchestratorInput = z.infer<typeof OrchestratorInputSchema>;
export type StepTiming = z.infer<typeof StepTimingSchema>;
export type VideoGenerationPrep = z.infer<typeof VideoGenerationPrepSchema>;
export type OrchestratorOutput = z.infer<typeof OrchestratorOutputSchema>;
export type AiPipelineRun = z.infer<typeof AiPipelineRunSchema>;
export type CreativeRun = z.infer<typeof CreativeRunSchema>;
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;
export type ReferenceVideo = z.infer<typeof ReferenceVideoSchema>;
export type ProjectGapSummary = z.infer<typeof ProjectGapSummarySchema>;
export type ProjectVideoJobSummary = z.infer<
  typeof ProjectVideoJobSummarySchema
>;
export type ProjectVersion = z.infer<typeof ProjectVersionSchema>;
export type ProjectRecord = z.input<typeof ProjectRecordSchema>;
export type UserProjectStore = z.infer<typeof UserProjectStoreSchema>;
