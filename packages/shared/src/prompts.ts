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
// MiMo System Prompt
// ═══════════════════════════════════════════════════════════════

export const MIMO_SYSTEM_PROMPT =
  "You are a video understanding engine specializing in short-video structure analysis. Return strict JSON only. Do not claim rendered video output.";

// ═══════════════════════════════════════════════════════════════
// DeepSeek System Prompt
// ═══════════════════════════════════════════════════════════════

export const DEEPSEEK_SYSTEM_PROMPT =
  "You are a short-video content planning engine. You analyze materials, assess coverage gaps, and generate structured transfer plans. Return strict JSON only.";

// ═══════════════════════════════════════════════════════════════
// OpenAI-Compatible System Prompt (legacy)
// ═══════════════════════════════════════════════════════════════

export const OPENAI_COMPAT_SYSTEM_PROMPT =
  "You are a video structure transfer engine. Return strict JSON only. Do not claim rendered video output.";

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
    userPromptTemplate:
      "Analyze the sample video and return VideoUnderstanding JSON.\nInput: {{inputJson}}",
  }),
  makePromptTemplate({
    id: "mimo-analyze-structure",
    name: "MiMo structure analysis",
    provider: "mimo",
    step: "analyzeStructure",
    inputSchema: "StructureAnalysisInputSchema",
    outputSchema: "ViralStructureSchema",
    systemPrompt: MIMO_SYSTEM_PROMPT,
    userPromptTemplate:
      "Convert video understanding into ViralStructure JSON.\nInput: {{inputJson}}",
  }),
  makePromptTemplate({
    id: "deepseek-understand-materials",
    name: "DeepSeek material understanding",
    provider: "deepseek",
    step: "understandMaterials",
    inputSchema: "MaterialUnderstandingInputSchema",
    outputSchema: "MaterialUnderstandingOutputSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate:
      "Analyze materials against structure slots.\nInput: {{inputJson}}",
  }),
  makePromptTemplate({
    id: "deepseek-plan-transfer",
    name: "DeepSeek transfer planning",
    provider: "deepseek",
    step: "planTransfer",
    inputSchema: "TransferPlanningInputSchema",
    outputSchema: "TransferPlanningOutputSchema",
    systemPrompt: DEEPSEEK_SYSTEM_PROMPT,
    userPromptTemplate:
      "Generate a short-video transfer plan.\nInput: {{inputJson}}\nKnowledge cases: {{knowledgeCases}}",
  }),
  makePromptTemplate({
    id: "seedance-scene-generation",
    name: "Seedance scene generation",
    provider: "seedance",
    step: "generateScene",
    inputSchema: "SeedanceGenerationInputSchema",
    outputSchema: "SeedanceTaskStatusSchema",
    systemPrompt:
      "You generate short-video scene prompts. Do not claim completion before the video job succeeds.",
    userPromptTemplate:
      "Scene prompt: {{prompt}}\nDuration: {{durationSeconds}}\nRatio: {{ratio}}",
  }),
  makePromptTemplate({
    id: "remotion-fallback-render",
    name: "Remotion fallback render",
    provider: "remotion",
    step: "renderFallback",
    inputSchema: "GeneratedTimelineSchema",
    outputSchema: "VideoJobStatusResponseSchema",
    systemPrompt:
      "You describe deterministic Remotion fallback rendering from validated timeline data.",
    userPromptTemplate:
      "Render brief from timeline: {{inputJson}}\nMark output as Remotion fallback.",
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
    "Analyze this video and return a detailed VideoUnderstanding JSON object.",
    "",
    `Sample name: ${input.sampleName}`,
    `Template type: ${input.templateId}`,
    `Duration: ${input.durationSeconds ?? input.videoMetadata?.durationSeconds ?? "unknown"} seconds`,
  ];

  if (input.videoUrl) {
    lines.push(
      "",
      `Public video URL (watch the actual footage): ${input.videoUrl}`,
      "Use the attached video content together with this URL when analyzing scenes, pacing, and packaging.",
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
    `Identify the scenes based on the template type "${input.templateId}".`,
    `For "local-life-record": look for location-based storytelling with personal narration.`,
    `For "emotional-minimal": look for quiet, reflective moments with minimal text.`,
    `For "knowledge-explainer": look for question-driven openings, contrast/reversal, and step-by-step breakdowns.`,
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
    "Based on the following video understanding analysis, produce a ViralStructure JSON object.",
    "",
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
    "Return strict JSON matching ViralStructureSchema. Do not wrap it in markdown.",
    "Required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots[], pacing{ averageShotSeconds, rhythmCurve[] }, style{ toneKeywords[], subtitleDensity, packagingTags[] }, explainabilityNotes[].",
    "Each slot must be grounded in one or more scene descriptions above. Do not copy generic demo fixture roles such as 地点钩子 or 路线展开 unless the scene content actually supports that wording.",
    "slots[].phase must be one of hook, setup, development, proof, transition, cta.",
    "slots[].requiredAssetTypes items must be video, image, text, or audio.",
    "style.subtitleDensity must be low, medium, or high.",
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
    "Analyze the following materials against the given video structure slots.",
    "For each slot, identify which materials can be used and why.",
    "Return a MaterialUnderstanding JSON object.",
    "",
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
    "Required output fields:",
    "- id: unique string",
    "- analyzedMaterials: array of { assetId, slotId, relevanceScore (0-1), reasoning, suggestedUse }",
    "- coverageAssessment: one-sentence summary of coverage",
    "- coverageScore: number 0-1",
    "- materialGaps: array of { slotId, slotRole, reason } for slots with poor coverage",
    "- recommendations: string[] of actionable suggestions",
    "",
    "Score relevance based on:",
    "1. Does the asset explicitly target this slot (usableForSlotIds)?",
    "2. Do the asset's tags overlap with the slot's role/beat/visualNeed?",
    "3. Does the asset's type match the slot's requiredAssetTypes?",
    "4. How strong is the asset (strength field)?",
    "",
    `There are ${input.structure.slots.length} slots and ${input.materials.length} materials.`,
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
    "Generate a complete short-video transfer plan based on the structure, brief, and material analysis.",
    "Return JSON with exactly two top-level keys: gapReport and timeline.",
    "",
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
    "",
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
    "Each scene must map back to at least one structure slot (sourceSlotIds).",
    "Use the material understanding to decide which materials to assign to which scenes.",
    "For slots with gaps, use the suggestedStrategy to fill in (packaging for hook/setup, reorder for development/proof, copywriting for text-heavy slots).",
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
  videoMetadata?: { durationSeconds: number; width: number; height: number; fps: number; codec: string; format: string },
  sceneBoundaries?: Array<{ startTimeSeconds: number; endTimeSeconds: number }>,
): string {
  const lines = [
    "Analyze this sample video metadata and return a ViralStructure JSON object.",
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
    "Return strict JSON matching ViralStructureSchema.",
    "Top-level required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots, pacing, style, explainabilityNotes.",
    "Each slots[] item must include: id, phase, role, beat, targetDurationSeconds, visualNeed, requiredAssetTypes, packaging, confidence.",
    "phase enum: hook | setup | development | proof | transition | cta. Do not use opening/body/ending or Chinese phase labels.",
    "requiredAssetTypes must be an array using only: video | image | text | audio.",
    "pacing must be an object: { averageShotSeconds: number, rhythmCurve: [{ atSecond, intensity, note }] }.",
    "style must be an object: { toneKeywords: string[], subtitleDensity: low|medium|high, packagingTags: string[] }.",
    "explainabilityNotes must be a string array.",
  );

  return lines.join("\n");
}

export function buildOpenAiGeneratePrompt(
  input: { structure: ViralStructure; brief: ContentBrief; materials: MaterialAsset[]; options: { pacing?: string; subtitleDensity?: string; versionLabel?: string } },
): string {
  const optionsGuide = buildOptionsGuide(input.options);
  return [
    "Generate a short-video transfer plan from the following structure, brief, materials, and options.",
    "Return JSON with exactly two top-level keys: gapReport and timeline.",
    "",
    "CRITICAL — Version differentiation guide:",
    optionsGuide,
    "",
    "Input data:",
    JSON.stringify(input, null, 2),
  ].join("\n");
}

export function buildOpenAiAdjustPrompt(
  input: { structure: ViralStructure; brief: ContentBrief; materials: MaterialAsset[]; options: { pacing?: string; subtitleDensity?: string; versionLabel?: string } },
  adjustments: { hookStyle?: string; sellingPointOrder?: string[]; packagingStyle?: string; pacing?: string; endingExpression?: string },
): string {
  const adjustmentLines = buildAdjustmentInstructions(adjustments);
  const optionsGuide = buildOptionsGuide(input.options);
  return [
    "You are adjusting an existing short-video transfer plan. Apply the following adjustments to the original plan.",
    "Return JSON with exactly two top-level keys: gapReport and timeline.",
    "",
    "CRITICAL — Apply these specific adjustments:",
    adjustmentLines,
    "",
    "Version differentiation guide:",
    optionsGuide,
    "",
    "Original plan input:",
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
  ].join("\n");
}

// ── Helper: Version-specific options guide ──────────────────────

function buildOptionsGuide(
  options: { pacing?: string; subtitleDensity?: string; versionLabel?: string },
): string {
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
    lines.push("- Subtitles: HIGH density. Add text overlays to every scene. Use caption-heavy packaging (大字标题, 高密度字幕).");
  } else if (options.subtitleDensity === "low") {
    lines.push("- Subtitles: LOW density. Minimize text on screen. Let visuals speak. Avoid subtitle-heavy packaging.");
  } else {
    lines.push("- Subtitles: MEDIUM density. Default subtitle usage.");
  }

  lines.push(
    `- The versionLabel "${label}" is the creative direction. Make scenes, scripts, and packaging reflect this identity.`,
  );

  return lines.join("\n");
}

// ── Helper: Adjustment instructions ────────────────────────────

function buildAdjustmentInstructions(
  adjustments: { hookStyle?: string; sellingPointOrder?: string[]; packagingStyle?: string; pacing?: string; endingExpression?: string },
): string {
  const lines: string[] = [];
  if (adjustments.hookStyle) {
    lines.push(`- HOOK: Change the opening approach to: "${adjustments.hookStyle}". Rewrite the hook scene's script and visual direction accordingly.`);
  }
  if (adjustments.sellingPointOrder && adjustments.sellingPointOrder.length > 0) {
    lines.push(`- SELLING POINTS: Reorder the development/proof scenes to emphasize: ${adjustments.sellingPointOrder.join(" → ")}.`);
  }
  if (adjustments.packagingStyle) {
    lines.push(`- PACKAGING: Apply "${adjustments.packagingStyle}" visual style to ALL scenes. Override every scene's packaging array.`);
  }
  if (adjustments.pacing) {
    lines.push(`- PACING: Change overall rhythm to "${adjustments.pacing}". Adjust scene durations and script lengths accordingly.`);
  }
  if (adjustments.endingExpression) {
    lines.push(`- ENDING: Change the CTA/ending to: "${adjustments.endingExpression}". Rewrite the final scene's script and visual direction.`);
  }
  if (lines.length === 0) {
    lines.push("- No specific adjustments requested. Keep the original plan unchanged.");
  }
  lines.push("- Preserve all schema invariants: each scene must reference sourceSlotIds, gapReport must align with timeline.");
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
