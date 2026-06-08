// ── Prompt Templates — Re-export from @bod/shared ────────────
// Single source of truth: packages/shared/src/prompts.ts.
// This file exists for backward compatibility with existing imports.
export {
  MIMO_SYSTEM_PROMPT,
  DEEPSEEK_SYSTEM_PROMPT,
  OPENAI_COMPAT_SYSTEM_PROMPT,
  getSystemPrompt,
  buildVideoUnderstandingPrompt,
  buildStructureAnalysisPrompt,
  buildMaterialUnderstandingPrompt,
  buildTransferPlanningPrompt,
  buildOpenAiAnalyzePrompt,
  buildOpenAiGeneratePrompt,
  buildOpenAiAdjustPrompt,
  buildSeedanceScenePrompt,
} from "@bod/shared";
