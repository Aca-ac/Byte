import {
  GapReportSchema,
  GeneratedTimelineSchema,
} from "@bod/shared";
import { getDeepSeekConfig } from "../config/runtimeConfigStore";
import {
  requestJson,
  type HttpClientConfig,
} from "./httpClient";
import type {
  DeepSeekProvider,
  MaterialUnderstandingInput,
  MaterialUnderstandingOutput,
  TransferPlanningInput,
  TransferPlanningOutput,
} from "./types";
import { MaterialUnderstandingOutputSchema } from "./types";

// ── DeepSeek Provider（真实 API）─────────────────────────────────
// 调用 DeepSeek API（OpenAI-compatible 格式）进行推理和规划。
// API key 从 runtimeConfigStore 读取（支持运行时动态配置）。

const SYSTEM_PROMPT =
  "You are a short-video content planning engine. You analyze materials, assess coverage gaps, and generate structured transfer plans. Return strict JSON only.";

function buildConfig(): HttpClientConfig {
  const config = getDeepSeekConfig();
  return {
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: 60_000,
    maxRetries: 3,
  };
}

function buildMaterialUnderstandingPrompt(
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

function buildTransferPlanningPrompt(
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

// ── DeepSeek Provider 工厂 ──────────────────────────────────────

export function createDeepSeekProvider(): DeepSeekProvider {
  return {
    name: "deepseek",

    async understandMaterials(
      input: MaterialUnderstandingInput,
    ): Promise<MaterialUnderstandingOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "DEEPSEEK_API_KEY is required for real DeepSeek provider. Set it in .env or via Admin API.",
        );
      }

      const prompt = buildMaterialUnderstandingPrompt(input);
      const result = await requestJson(
        config,
        getDeepSeekConfig().model,
        SYSTEM_PROMPT,
        prompt,
      );
      return MaterialUnderstandingOutputSchema.parse(result);
    },

    async planTransfer(
      input: TransferPlanningInput,
    ): Promise<TransferPlanningOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "DEEPSEEK_API_KEY is required for real DeepSeek provider. Set it in .env or via Admin API.",
        );
      }

      const prompt = buildTransferPlanningPrompt(input);
      const result = await requestJson(
        config,
        getDeepSeekConfig().model,
        SYSTEM_PROMPT,
        prompt,
      );
      const objectPayload = result as Record<string, unknown>;
      return {
        gapReport: GapReportSchema.parse(objectPayload.gapReport),
        timeline: GeneratedTimelineSchema.parse(objectPayload.timeline),
      };
    },
  };
}
