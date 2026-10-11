import { PromptTemplateSchema } from "./schemas";
import { summarizeKnowledgeCaseForPrompt } from "./knowledge";
import type {
  ContentBrief,
  MaterialAsset,
  ViralStructure,
  VideoUnderstandingInput,
  StructureAnalysisInput,
  MaterialUnderstandingInput,
  PromptTemplate,
  TransferPlanningInput,
} from "./schemas";

// ── Prompt Registry — Centralized Prompt Templates ─────────────
// Single source of truth for all AI prompt definitions.
// Providers import from @bod/shared instead of owning prompt wording.
//
// Keyed by (provider, stepName) pair for structured lookup.
// See docs/prompts/ for full contract documentation.

// ═══════════════════════════════════════════════════════════════
// Shared language rule — every model-produced, human-facing string
// (script/subtitle/title/description/summary/notes/...) must be Simplified
// Chinese. This is the single most important constraint for our Southeast-Asia
// product: without it, models mirror the input language and emit English.
// JSON keys and enum values stay in English so schema validation still works.
// ═══════════════════════════════════════════════════════════════

export const CHINESE_OUTPUT_RULE =
  "【语言要求】所有面向用户或观众的文本字段（包括但不限于 title、script、字幕、visualDirection、description、summary、overallSummary、beat、reason、impact、suggestedUse、coverageAssessment、recommendations、notes、explainabilityNotes 等）必须使用简体中文，禁止输出英文整句或中英混排；仅 JSON 的 key 名与枚举值（如 phase、route、shotType、severity）保持英文。";

// ═══════════════════════════════════════════════════════════════
// Transfer principle — the single most important quality rule for the
// creative plan. Without it, the model rewrites the reference video's literal
// subject matter (same people, objects, scenes) instead of transferring only
// its *technique* onto the user's own theme and materials. This is what made
// generated plans read like a description of the sample video.
// ═══════════════════════════════════════════════════════════════

export const TRANSFER_NOT_REPLICATE_RULE = [
  "【迁移原则：学手法，不复刻题材】参考结构（structure）记录的是样例视频的「手法」与「节奏」，不是要你照搬的内容。",
  "1. 必须迁移保留：节奏与卡点、镜头语言与运镜、转场方式、字幕密度与出现节奏、包装风格、情绪走向（hook→…→cta 的功能曲线）。",
  "2. 必须整体替换：所有具体题材（人物、物体、场景、台词、画面主体、地点等）一律改为【创作简报 brief】的主题与【用户素材 materials】的真实内容，严禁出现样例视频里的人 / 物 / 场景。",
  "3. 素材优先：每个 scene 的 title / script / visualDirection 都要围绕用户的新主题与真实素材展开，并通过 materialAssetIds 绑定具体素材；缺少素材时用 suggestedStrategy 补足，但题材仍须贴合用户主题，而不是样例题材。",
  "4. 合格判据：把样例换成完全不同的题材后，结构与节奏依然成立——这才是合格的迁移；如果方案读起来像在复述样例视频的画面，即为错误。",
].join("\n");

// ═══════════════════════════════════════════════════════════════
// MiMo System Prompt
// ═══════════════════════════════════════════════════════════════

export const MIMO_SYSTEM_PROMPT = [
  "【角色定义】你是一位专业的短视频内容观察员，负责客观记录视频画面、动作、字幕、声音、节奏和镜头语言。",
  "【任务说明】只描述实际可见和可听的信息，为后续结构分析提供事实依据。",
  "【输出约束】必须返回调用方要求的 JSON，不要用 Markdown 包裹，不要输出额外说明。",
  CHINESE_OUTPUT_RULE,
  "【注意事项】不要编造看不到的内容，不要声称完成视频渲染，不要声称完整语义理解。",
].join("\n");

// ═══════════════════════════════════════════════════════════════
// DeepSeek System Prompt
// ═══════════════════════════════════════════════════════════════

export const DEEPSEEK_SYSTEM_PROMPT = [
  "【角色定义】你是一位资深短视频结构迁移与创作方案专家，擅长把样例结构迁移到新的主题和素材。",
  "【任务说明】基于已验证的结构、素材诊断和人工整理知识案例，生成可解释、可执行的短视频方案。",
  "【输出约束】必须返回调用方要求的 JSON，不要用 Markdown 包裹，不要输出额外说明。",
  CHINESE_OUTPUT_RULE,
  "【注意事项】不要声称 RAG、多智能体或真实成片已完成；知识案例只是人工整理参考，不是向量检索。",
].join("\n");

// ═══════════════════════════════════════════════════════════════
// OpenAI-Compatible System Prompt (legacy)
// ═══════════════════════════════════════════════════════════════

export const OPENAI_COMPAT_SYSTEM_PROMPT = [
  "【角色定义】你是一位短视频结构迁移引擎，负责输出可校验的结构化 JSON。",
  "【任务说明】根据调用方提供的样例结构、创作简报、素材和调整参数，生成可迁移的短视频方案。",
  "【输出约束】只返回调用方要求的 JSON，不要使用 Markdown 包裹。",
  CHINESE_OUTPUT_RULE,
  "【注意事项】不要声称已经完成真实视频渲染，不要声称 RAG、多智能体或完整视频理解。",
].join("\n");

// ═══════════════════════════════════════════════════════════════
// Prompt Registry — keyed by (provider, stepName)
// ═══════════════════════════════════════════════════════════════

export type PromptProvider = "mimo" | "deepseek" | "openai-compat";

export interface PromptRegistryEntry {
  provider: PromptProvider;
  stepName: string;
  systemPrompt: string;
}

/** System prompt lookup table keyed by `${provider}:${stepName}` */
export const PROMPT_REGISTRY: Record<string, PromptRegistryEntry> = {
  "mimo:understandVideo": {
    provider: "mimo",
    stepName: "understandVideo",
    systemPrompt: MIMO_SYSTEM_PROMPT,
  },
  "mimo:analyzeStructure": {
    provider: "mimo",
    stepName: "analyzeStructure",
    systemPrompt: MIMO_SYSTEM_PROMPT,
  },
  "deepseek:understandMaterials": {
    provider: "deepseek",
    stepName: "understandMaterials",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
  },
  "deepseek:planTransfer": {
    provider: "deepseek",
    stepName: "planTransfer",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
  },
};

const promptNow = "2026-06-10T12:00:00.000Z";

function makePromptTemplate(input: {
  id: string;
  name: string;
  provider: PromptTemplate["provider"];
  step: string;
  inputSchema: string;
  outputSchema: string;
  systemPrompt: string;
  userPromptTemplate: string;
}): PromptTemplate {
  return PromptTemplateSchema.parse({
    id: input.id,
    name: input.name,
    provider: input.provider,
    step: input.step,
    inputSchema: input.inputSchema,
    outputSchema: input.outputSchema,
    versions: [
      {
        version: "v1",
        status: "active",
        isActive: true,
        systemPrompt: input.systemPrompt,
        userPromptTemplate: input.userPromptTemplate,
        changelog: "Default prompt template",
        createdAt: promptNow,
        updatedAt: promptNow,
      },
    ],
    activeVersion: "v1",
    createdAt: promptNow,
    updatedAt: promptNow,
  });
}

export const DEFAULT_PROMPT_TEMPLATES: PromptTemplate[] = [
  makePromptTemplate({
    id: "mimo-understand-video",
    name: "MiMo video understanding",
    provider: "mimo",
    step: "understandVideo",
    inputSchema: "VideoUnderstandingInputSchema",
    outputSchema: "VideoUnderstandingOutputSchema",
    systemPrompt: MIMO_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位专业的短视频内容观察员。",
      "【任务说明】逐段记录短视频中的画面、人物/物体、动作、镜头、屏幕文字、声音和节奏。",
      "【输入数据】{{inputJson}}",
      "【输出约束】返回严格符合 VideoUnderstandingOutputSchema 的 JSON。",
      "【注意事项】只描述实际看到和听到的内容；无法确定的信息用空数组或保守描述，不要编造。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "mimo-analyze-structure",
    name: "MiMo structure analysis",
    provider: "mimo",
    step: "analyzeStructure",
    inputSchema: "StructureAnalysisInputSchema",
    outputSchema: "ViralStructureSchema",
    systemPrompt: MIMO_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位短视频结构拆解专家。",
      "【任务说明】把上游视频理解结果转换为可迁移的 ViralStructure 结构。",
      "【输入数据】{{inputJson}}",
      "【输出约束】返回严格符合 ViralStructureSchema 的 JSON。",
      "【注意事项】每个 slot 必须能追溯到输入场景；不要复用与输入无关的演示模板角色。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "deepseek-understand-materials",
    name: "DeepSeek material understanding",
    provider: "deepseek",
    step: "understandMaterials",
    inputSchema: "MaterialUnderstandingInputSchema",
    outputSchema: "MaterialUnderstandingOutputSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位短视频素材诊断专家。",
      "【任务说明】判断用户素材能否覆盖参考结构中的每个 slot，并解释缺口。",
      "【输入数据】{{inputJson}}",
      "【输出约束】返回严格符合 MaterialUnderstandingOutputSchema 的 JSON。",
      "【注意事项】优先依据素材类型、标签、描述和强度评分；不要把不存在的素材写入结果。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "deepseek-plan-transfer",
    name: "DeepSeek transfer planning",
    provider: "deepseek",
    step: "planTransfer",
    inputSchema: "TransferPlanningInputSchema",
    outputSchema: "TransferPlanningOutputSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位 AI 短视频创作方案师。",
      "【任务说明】整合结构、创作简报、素材诊断和知识案例，生成可执行的迁移方案。",
      TRANSFER_NOT_REPLICATE_RULE,
      "【输入数据】{{inputJson}}\n【知识案例】{{knowledgeCases}}",
      "【输出约束】返回包含 gapReport 和 timeline 的严格 JSON，并在方案中引用用到的知识案例 ID。",
      "【注意事项】每个 scene 的 title / script / visualDirection 必须描述用户的新题材与素材（通过 materialAssetIds 绑定），不得复述 structure 里样例视频出现的人、物、场景；知识案例是人工整理参考，非 RAG；不要声称已经生成最终视频。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "creative-questions",
    name: "Creative follow-up questions",
    provider: "deepseek",
    step: "creativeQuestions",
    inputSchema: "ContentBriefSchema",
    outputSchema: "CreativeQuestionSetSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位短视频创作策略顾问。",
      "【任务说明】基于用户简报识别最影响成片质量的缺失信息，最多提出 3 个可跳过的追问。",
      "【输入数据】{{inputJson}}",
      "【输出约束】返回严格符合 CreativeQuestionSetSchema 的 JSON。",
      "【注意事项】只问会改变分镜、素材诊断或行动号召的问题；不要提出泛泛而谈的问题。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "storyboard",
    name: "Storyboard draft",
    provider: "deepseek",
    step: "storyboard",
    inputSchema: "PipelineContextSchema",
    outputSchema: "StoryboardDraftSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位短视频分镜策划。",
      "【任务说明】基于上游结构分析和创作简报生成 15-30 秒分镜草案。",
      "【输入数据】{{inputJson}}",
      "【输出约束】返回严格符合 StoryboardDraftSchema 的 JSON。",
      "【注意事项】每个分镜都必须引用来源 slot，并保留知识案例引用。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "diagnosis",
    name: "Material diagnosis",
    provider: "deepseek",
    step: "diagnosis",
    inputSchema: "PipelineContextSchema",
    outputSchema: "MaterialDiagnosisSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位短视频素材诊断专家。",
      "【任务说明】基于分镜草案和用户素材判断每个 scene 的覆盖状态与行动建议。",
      "【输入数据】{{inputJson}}",
      "【输出约束】返回严格符合 MaterialDiagnosisSchema 的 JSON。",
      "【注意事项】失败、缺失和备用方案必须诚实标注，不要伪装素材已覆盖。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "executable-plan",
    name: "Executable generation plan",
    provider: "deepseek",
    step: "executablePlan",
    inputSchema: "PipelineContextSchema",
    outputSchema: "ExecutablePlanSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate: [
      "【角色定义】你是一位 AI 短视频生成路线规划师。",
      "【任务说明】为每个 scene 生成可执行方案，并推荐 material-reuse、crop-zoom、subtitle-packaging、dynamic-card、seedance-video、remotion-composite、hyperframes-html 或 hybrid 路线。",
      "【输入数据】{{inputJson}}",
      "【输出约束】返回严格符合 ExecutablePlanSchema 的 JSON，generationRoutes 必须使用 SceneGenerationPlanSchema。",
      "【注意事项】fallbackRoute 必须是不依赖外部视频模型的路线；不要推荐无法执行的路线。",
    ].join("\n"),
  }),
  makePromptTemplate({
    id: "seedance-scene-generation",
    name: "Seedance scene generation",
    provider: "seedance",
    step: "generateScene",
    inputSchema: "SeedanceGenerationInputSchema",
    outputSchema: "SeedanceTaskStatusSchema",
    systemPrompt:
      "你负责生成短视频镜头的画面提示词；在视频任务真正成功前，不要声称已经完成。",
    userPromptTemplate:
      "镜头画面提示：{{prompt}}\n时长（秒）：{{durationSeconds}}\n画幅比例：{{ratio}}",
  }),
  makePromptTemplate({
    id: "remotion-fallback-render",
    name: "Remotion fallback render",
    provider: "remotion",
    step: "renderFallback",
    inputSchema: "GeneratedTimelineSchema",
    outputSchema: "VideoJobStatusResponseSchema",
    systemPrompt:
      "你基于已校验的时间线数据，描述确定性的 Remotion 兜底渲染流程。",
    userPromptTemplate:
      "根据时间线生成渲染说明：{{inputJson}}\n请标注产物为 Remotion 兜底渲染。",
  }),
];

/**
 * Look up a system prompt by (provider, stepName).
 * Falls back to returning the raw key if not found — callers decide how to handle.
 */
export function getSystemPrompt(
  provider: PromptProvider,
  stepName: string,
): string {
  const key = `${provider}:${stepName}`;
  const entry = PROMPT_REGISTRY[key];
  if (!entry) {
    throw new Error(
      `Prompt not found in registry for key "${key}". Available keys: ${Object.keys(PROMPT_REGISTRY).join(", ")}`,
    );
  }
  return entry.systemPrompt;
}

// ═══════════════════════════════════════════════════════════════
// Step 1: Sample Video Understanding (MiMo)
// ═══════════════════════════════════════════════════════════════

export function buildVideoUnderstandingPrompt(
  input: VideoUnderstandingInput,
): string {
  const lines = [
    "【角色定义】你是一位专业的短视频内容观察员。",
    "【任务说明】请观看样例视频并返回详细的 VideoUnderstanding JSON，用客观中文描述场景、人物/物体、动作、字幕、声音、节奏和镜头语言。",
    "【输入数据】",
    `Sample name: ${input.sampleName}`,
    `Template type: ${input.templateId}`,
    `Duration: ${input.durationSeconds ?? input.videoMetadata?.durationSeconds ?? "unknown"} seconds`,
  ];

  if (input.videoUrl) {
    lines.push(
      "",
      `Public video URL (watch the actual footage): ${input.videoUrl}`,
      "请结合该公开视频 URL 中的实际画面分析 scenes、pacing 和 packaging。",
    );
  }

  if (input.videoMetadata) {
    const m = input.videoMetadata;
    lines.push(
      "",
      "Video metadata from ffprobe:",
      `- Resolution: ${m.width}x${m.height}`,
      `- FPS: ${m.fps}`,
      `- Codec: ${m.codec}`,
      `- Format: ${m.format}`,
      `- Duration: ${m.durationSeconds}s`,
    );
  }

  lines.push(
    "",
    "【输出约束】",
    CHINESE_OUTPUT_RULE,
    "Required output fields:",
    "- id: unique string",
    "- sampleName: same as input",
    "- analyzedAt: ISO timestamp string",
    "- durationSeconds: number",
    "- scenes: array of { sceneIndex (int), startTimeSeconds, endTimeSeconds, description, objects (string[]), actions (string[]), onScreenText (string[]), shotType (enum: wide|medium|close_up|detail|motion|static|fast_cut) }",
    "- overallSummary: detailed paragraph describing the video's content, style, and flow",
    "- styleNotes: string[] of observations about visual style, pacing, tone",
    "- detectedStructure: { estimatedPhases (string[]), rhythmPattern (enum: fast_cut|slow_build|balanced|irregular), dominantShotTypes (string[]) }",
    "- processingNotes: string[] of processing metadata",
    "",
    "【注意事项】",
    `请基于模板类型 "${input.templateId}" 识别场景。`,
    `local-life-record：关注地点叙事和生活化转场。`,
    `emotional-minimal：关注安静、克制、情绪留白和少量文字。`,
    `knowledge-explainer：关注问题式开头、反差/反转、步骤化拆解。`,
    "只描述实际看到和听到的内容，不要编造视频目的或成片结果。",
  );

  return lines.join("\n");
}

// ═══════════════════════════════════════════════════════════════
// Step 2: Structure Analysis (MiMo)
// ═══════════════════════════════════════════════════════════════

export function buildStructureAnalysisPrompt(
  input: StructureAnalysisInput,
): string {
  const vu = input.videoUnderstanding;
  const lines = [
    "【角色定义】你是一位短视频结构拆解专家。",
    "【任务说明】基于上游视频理解结果，产出可迁移的 ViralStructure JSON。",
    "【输入数据】",
    `Sample name: ${input.sampleName}`,
    `Template type: ${input.templateId}`,
    `Duration: ${input.durationSeconds ?? vu.durationSeconds}s`,
    "",
    "Video understanding summary:",
    vu.overallSummary,
    "",
    `Detected rhythm pattern: ${vu.detectedStructure.rhythmPattern}`,
    `Estimated phases: ${vu.detectedStructure.estimatedPhases.join(", ")}`,
    `Dominant shot types: ${vu.detectedStructure.dominantShotTypes.join(", ")}`,
    "",
    `Scene count: ${vu.scenes.length}`,
    "Scene descriptions JSON (use these as the source of truth for slots, pacing, style, and explainability):",
    JSON.stringify(
      vu.scenes.map((scene) => ({
        sceneIndex: scene.sceneIndex,
        startTimeSeconds: scene.startTimeSeconds,
        endTimeSeconds: scene.endTimeSeconds,
        description: scene.description,
        objects: scene.objects,
        actions: scene.actions,
        onScreenText: scene.onScreenText,
        shotType: scene.shotType,
      })),
      null,
      2,
    ),
    "",
    "【输出约束】",
    CHINESE_OUTPUT_RULE,
    "Return strict JSON matching ViralStructureSchema. Do not wrap it in markdown.",
    "Required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots[], pacing{ averageShotSeconds, rhythmCurve[] }, style{ toneKeywords[], subtitleDensity, packagingTags[] }, explainabilityNotes[].",
    "Each slot must be grounded in one or more scene descriptions above. Do not copy generic demo fixture roles such as 地点钩子 or 路线展开 unless the scene content actually supports that wording.",
    "slots[].phase must be one of hook, setup, development, proof, transition, cta.",
    "slots[].requiredAssetTypes items must be video, image, text, or audio.",
    "style.subtitleDensity must be low, medium, or high.",
    "【注意事项】不要编造场景中不存在的内容；如果结构判断不确定，用 explainabilityNotes 说明依据和边界。",
  ];

  return lines.join("\n");
}

// ═══════════════════════════════════════════════════════════════
// Step 3: Material Understanding (DeepSeek)
// ═══════════════════════════════════════════════════════════════

export function buildMaterialUnderstandingPrompt(
  input: MaterialUnderstandingInput,
): string {
  const lines = [
    "【角色定义】你是一位短视频素材诊断专家。",
    "【任务说明】分析用户素材与视频结构 slots 的匹配关系，说明每个 slot 可用哪些素材以及为什么。",
    "【输入数据】",
    "Structure:",
    JSON.stringify(
      input.structure.slots.map((s) => ({
        id: s.id,
        phase: s.phase,
        role: s.role,
        beat: s.beat,
        visualNeed: s.visualNeed,
        requiredAssetTypes: s.requiredAssetTypes,
      })),
      null,
      2,
    ),
    "",
    "Brief:",
    `${input.brief.title} — ${input.brief.goal}`,
    `Key message: ${input.brief.keyMessage}`,
    `Audience: ${input.brief.audience}`,
    "",
    "Available materials:",
    JSON.stringify(
      input.materials.map((m) => ({
        id: m.id,
        type: m.type,
        label: m.label,
        description: m.description,
        tags: m.tags,
        usableForSlotIds: m.usableForSlotIds,
        strength: m.strength,
      })),
      null,
      2,
    ),
    "",
    "【输出约束】",
    CHINESE_OUTPUT_RULE,
    "Return a MaterialUnderstanding JSON object.",
    "Required output fields:",
    "- id: unique string",
    "- analyzedMaterials: array of { assetId, slotId, relevanceScore (0-1), reasoning, suggestedUse }",
    "- coverageAssessment: one-sentence summary of coverage",
    "- coverageScore: number 0-1",
    "- materialGaps: array of { slotId, slotRole, reason } for slots with poor coverage",
    "- recommendations: string[] of actionable suggestions",
    "",
    "【注意事项】",
    "Score relevance based on:",
    "1. Does the asset explicitly target this slot (usableForSlotIds)?",
    "2. Do the asset's tags overlap with the slot's role/beat/visualNeed?",
    "3. Does the asset's type match the slot's requiredAssetTypes?",
    "4. How strong is the asset (strength field)?",
    "",
    `There are ${input.structure.slots.length} slots and ${input.materials.length} materials.`,
    "不要把不存在的素材写入 analyzedMaterials。",
  ];

  return lines.join("\n");
}

// ═══════════════════════════════════════════════════════════════
// Step 4: Transfer Planning (DeepSeek)
// ═══════════════════════════════════════════════════════════════

export function buildTransferPlanningPrompt(
  input: TransferPlanningInput,
): string {
  const lines = [
    "【角色定义】你是一位 AI 短视频创作方案师。",
    "【任务说明】基于结构、简报、素材理解和知识案例生成完整迁移方案。",
    TRANSFER_NOT_REPLICATE_RULE,
    "【输入数据】",
    "Structure:",
    JSON.stringify(input.structure, null, 2),
    "",
    "Brief:",
    JSON.stringify(input.brief, null, 2),
    "",
    "Material understanding (from previous analysis):",
    JSON.stringify(input.materialUnderstanding, null, 2),
    "",
    "Retrieved curated structure cases (human-authored references, not vector RAG):",
    input.knowledgeMatches && input.knowledgeMatches.length > 0
      ? input.knowledgeMatches
          .slice(0, 3)
          .map((match) =>
            [
              summarizeKnowledgeCaseForPrompt(match.case),
              `Match reason: ${match.reason}`,
            ].join("\n"),
          )
          .join("\n\n---\n\n")
      : "No curated cases matched. Proceed with structure and material analysis only.",
    "",
    "Generation options:",
    JSON.stringify(input.options ?? {}, null, 2),
    "Prior plan and confirmed creative answers (preserve user constraints and incorporate corrections):",
    JSON.stringify(input.memory ?? {}, null, 2),
    "",
    "【输出约束】",
    CHINESE_OUTPUT_RULE,
    "gapReport must include:",
    "- id, coverageScore (0-1)",
    "- missingSlots: array of { slotId, role, severity (low|medium|high), reason, suggestedStrategy (reorder|copywriting|packaging|aigc|reuse) }",
    "- reusableAssets: array of { assetId, slotId, fitScore (0-1), rationale }",
    "- notes: string[]",
    "",
    "timeline must include:",
    "- id, title, totalDurationSeconds",
    "- scenes: array of { id, startSeconds, durationSeconds, title, script, visualDirection, sourceSlotIds[], materialAssetIds[], packaging[], gapHandledBy? }",
    "- packagingSummary: string[]",
    "- validationNotes: string[]",
    "",
    "【注意事项】",
    "Each scene must map back to at least one structure slot (sourceSlotIds).",
    "Use the material understanding to decide which materials to assign to which scenes; 优先把高相关度素材绑定到 materialAssetIds。",
    "scene 的 title / script / visualDirection 必须描述用户的新题材与素材，不得复述 structure 里样例视频出现的人、物、场景。",
    "For slots with gaps, use the suggestedStrategy to fill in (packaging for hook/setup, reorder for development/proof, copywriting for text-heavy slots)，补足的内容仍要贴合用户主题。",
    "知识案例是人工整理参考，非 RAG；不要声称多智能体或最终视频已生成。",
  ];

  return lines.join("\n");
}

// ═══════════════════════════════════════════════════════════════
// OpenAI-Compatible Provider Prompts (legacy, kept for backward compat)
// ═══════════════════════════════════════════════════════════════

export function buildOpenAiAnalyzePrompt(
  sampleName: string,
  templateId: string,
  durationSeconds?: number,
  videoMetadata?: {
    durationSeconds: number;
    width: number;
    height: number;
    fps: number;
    codec: string;
    format: string;
  },
  sceneBoundaries?: Array<{ startTimeSeconds: number; endTimeSeconds: number }>,
): string {
  const lines = [
    "【角色定义】你是一位短视频结构拆解专家。",
    "【任务说明】基于样例视频的元数据、本地媒体分析和可用上下文，返回 ViralStructure JSON 对象。",
    "【输入数据】",
    `sampleName: ${sampleName}`,
    `templateId: ${templateId}`,
    `durationSeconds: ${durationSeconds ?? "unknown"}`,
  ];

  if (videoMetadata) {
    const m = videoMetadata;
    lines.push(
      `Video probe data:`,
      `- Duration: ${m.durationSeconds}s`,
      `- Resolution: ${m.width}x${m.height}`,
      `- FPS: ${m.fps}`,
      `- Codec: ${m.codec}`,
      `- Format: ${m.format}`,
    );
    if (sceneBoundaries && sceneBoundaries.length > 0) {
      lines.push(
        `Detected ${sceneBoundaries.length} scene boundaries at timestamps: ${sceneBoundaries.map((s) => `${s.startTimeSeconds}s-${s.endTimeSeconds}s`).join(", ")}`,
      );
    }
  }

  lines.push(
    "【输出约束】",
    "Return strict JSON matching ViralStructureSchema.",
    "Top-level required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots, pacing, style, explainabilityNotes.",
    "Each slots[] item must include: id, phase, role, beat, targetDurationSeconds, visualNeed, requiredAssetTypes, packaging, confidence.",
    "phase enum: hook | setup | development | proof | transition | cta. Do not use opening/body/ending or Chinese phase labels.",
    "requiredAssetTypes must be an array using only: video | image | text | audio.",
    "pacing must be an object: { averageShotSeconds: number, rhythmCurve: [{ atSecond, intensity, note }] }.",
    "style must be an object: { toneKeywords: string[], subtitleDensity: low|medium|high, packagingTags: string[] }.",
    "explainabilityNotes must be a string array.",
    "【注意事项】不要编造元数据中不存在的画面；无法确认的语义用 explainabilityNotes 标注依据和边界。",
  );

  return lines.join("\n");
}

export function buildOpenAiGeneratePrompt(input: {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options: { pacing?: string; subtitleDensity?: string; versionLabel?: string };
}): string {
  const optionsGuide = buildOptionsGuide(input.options);
  return [
    "【角色定义】你是一位短视频迁移方案策划。",
    "【任务说明】基于结构、创作简报、素材和版本偏好生成可执行的短视频迁移方案。",
    "【输入数据】",
    JSON.stringify(input, null, 2),
    "",
    "版本差异化指南：",
    optionsGuide,
    "",
    "【输出约束】Return JSON with exactly two top-level keys: gapReport and timeline.",
    "【注意事项】所有 scene 必须引用 sourceSlotIds；不要声称已经渲染真实成片。",
  ].join("\n");
}

export function buildOpenAiAdjustPrompt(
  input: {
    structure: ViralStructure;
    brief: ContentBrief;
    materials: MaterialAsset[];
    options: {
      pacing?: string;
      subtitleDensity?: string;
      versionLabel?: string;
    };
  },
  adjustments: {
    hookStyle?: string;
    sellingPointOrder?: string[];
    packagingStyle?: string;
    pacing?: string;
    endingExpression?: string;
  },
): string {
  const adjustmentLines = buildAdjustmentInstructions(adjustments);
  const optionsGuide = buildOptionsGuide(input.options);
  return [
    "【角色定义】你是一位短视频方案调参编辑。",
    "【任务说明】在不破坏 schema 约束的前提下，将人工调整应用到原始迁移方案输入。",
    "【输入数据】",
    JSON.stringify(
      {
        structure: input.structure,
        brief: input.brief,
        materials: input.materials,
        options: input.options,
      },
      null,
      2,
    ),
    "",
    "具体调整：",
    adjustmentLines,
    "",
    "版本差异化指南：",
    optionsGuide,
    "",
    "【输出约束】Return JSON with exactly two top-level keys: gapReport and timeline.",
    "【注意事项】保留 sourceSlotIds、gapReport 与 timeline 的一致性；不要声称已经渲染真实成片。",
  ].join("\n");
}

// ── Helper: Version-specific options guide ──────────────────────

function buildOptionsGuide(options: {
  pacing?: string;
  subtitleDensity?: string;
  versionLabel?: string;
}): string {
  const lines: string[] = [];
  const label = options.versionLabel ?? "标准版";

  if (label.includes("节奏") || options.pacing === "fast") {
    lines.push(
      "- Style: HIGH-ENERGY. Short punchy scripts (≤25 chars). Fast cuts. Intense rhythm. Exclamatory tone.",
    );
  } else if (label.includes("共鸣") || options.pacing === "slow") {
    lines.push(
      "- Style: EMOTIONAL. Storytelling scripts. Slow pacing with pauses. Soft reflective tone. Leave breathing room.",
    );
  } else {
    lines.push(
      "- Style: BALANCED. Standard pacing and tone. Default approach.",
    );
  }

  if (options.subtitleDensity === "high") {
    lines.push(
      "- Subtitles: HIGH density. Add text overlays to every scene. Use caption-heavy packaging (大字标题, 高密度字幕).",
    );
  } else if (options.subtitleDensity === "low") {
    lines.push(
      "- Subtitles: LOW density. Minimize text on screen. Let visuals speak. Avoid subtitle-heavy packaging.",
    );
  } else {
    lines.push("- Subtitles: MEDIUM density. Default subtitle usage.");
  }

  lines.push(
    `- The versionLabel "${label}" is the creative direction. Make scenes, scripts, and packaging reflect this identity.`,
  );

  return lines.join("\n");
}

// ── Helper: Adjustment instructions ────────────────────────────

function buildAdjustmentInstructions(adjustments: {
  hookStyle?: string;
  sellingPointOrder?: string[];
  packagingStyle?: string;
  pacing?: string;
  endingExpression?: string;
}): string {
  const lines: string[] = [];
  if (adjustments.hookStyle) {
    lines.push(
      `- HOOK: Change the opening approach to: "${adjustments.hookStyle}". Rewrite the hook scene's script and visual direction accordingly.`,
    );
  }
  if (
    adjustments.sellingPointOrder &&
    adjustments.sellingPointOrder.length > 0
  ) {
    lines.push(
      `- SELLING POINTS: Reorder the development/proof scenes to emphasize: ${adjustments.sellingPointOrder.join(" → ")}.`,
    );
  }
  if (adjustments.packagingStyle) {
    lines.push(
      `- PACKAGING: Apply "${adjustments.packagingStyle}" visual style to ALL scenes. Override every scene's packaging array.`,
    );
  }
  if (adjustments.pacing) {
    lines.push(
      `- PACING: Change overall rhythm to "${adjustments.pacing}". Adjust scene durations and script lengths accordingly.`,
    );
  }
  if (adjustments.endingExpression) {
    lines.push(
      `- ENDING: Change the CTA/ending to: "${adjustments.endingExpression}". Rewrite the final scene's script and visual direction.`,
    );
  }
  if (lines.length === 0) {
    lines.push(
      "- No specific adjustments requested. Keep the original plan unchanged.",
    );
  }
  lines.push(
    "- Preserve all schema invariants: each scene must reference sourceSlotIds, gapReport must align with timeline.",
  );
  return lines.join("\n");
}

// ═══════════════════════════════════════════════════════════════
// Step 5: Seedance Prompt Construction
// ═══════════════════════════════════════════════════════════════

export function buildSeedanceScenePrompt(
  script: string,
  visualDirection: string,
  packaging: string[],
): string {
  return `${script}\n\n视觉方向: ${visualDirection}\n包装: ${packaging.join(", ")}`;
}
