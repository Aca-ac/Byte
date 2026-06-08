# Prompt Contract: Transfer Planning

> Version: `transfer-planning:v1`
> Last updated: 2026-06-07
> Pipeline position: Step 4 of 5

## Purpose

Generate the final transfer plan: a `GapReport` identifying material gaps with strategies, and a `GeneratedTimeline` with executable scenes, scripts, visual directions, and packaging assignments. This is the core planning stage that produces the user-facing output.

## Model

**DeepSeek (deepseek-chat)** — DeepSeek reasoning model.

DeepSeek is responsible for:
- Mapping source structure to new content using material understanding
- Generating scene scripts that fit the brief's audience and goal
- Assigning gap-handling strategies for uncovered slots
- Producing version-differentiated output (Balanced / High Tempo / High Resonance)

DeepSeek is NOT responsible for:
- Video understanding (that's MiMo)
- Video generation (that's Seedance)
- Material scoring (that was Step 3)

## System Prompt

```
You are a short-video content planning engine. You analyze materials, assess coverage gaps, and generate structured transfer plans. Return strict JSON only.
```

(Same system prompt as Step 3 — DeepSeek handles both material understanding and transfer planning.)

## User Prompt Template

```
Generate a complete short-video transfer plan based on the structure, brief, and material analysis.
Return JSON with exactly two top-level keys: gapReport and timeline.

Structure:
{{structureJSON}}

Brief:
{{briefJSON}}

Material understanding (from previous analysis):
{{materialUnderstandingJSON}}

Generation options:
{{optionsJSON}}

gapReport must include:
- id, coverageScore (0-1)
- missingSlots: array of { slotId, role, severity (low|medium|high), reason, suggestedStrategy (reorder|copywriting|packaging|aigc|reuse) }
- reusableAssets: array of { assetId, slotId, fitScore (0-1), rationale }
- notes: string[]

timeline must include:
- id, title, totalDurationSeconds
- scenes: array of { id, startSeconds, durationSeconds, title, script, visualDirection, sourceSlotIds[], materialAssetIds[], packaging[], gapHandledBy? }
- packagingSummary: string[]
- validationNotes: string[]

Each scene must map back to at least one structure slot (sourceSlotIds).
Use the material understanding to decide which materials to assign to which scenes.
For slots with gaps, use the suggestedStrategy to fill in (packaging for hook/setup, reorder for development/proof, copywriting for text-heavy slots).
```

## Input Schema

```typescript
{
  structure: ViralStructure;                 // required, validated by ViralStructureSchema
  brief: ContentBrief;                       // required, validated by ContentBriefSchema
  materialUnderstanding: MaterialUnderstandingOutput;  // required, output from Step 3
  options?: GenerationOptions;               // optional
}
```

**Source schema**: `TransferPlanningInput` in `apps/api/src/providers/types.ts`

## Output Schema

```typescript
{
  gapReport: {
    id: string;                              // min 1 char
    coverageScore: number;                   // 0-1
    missingSlots: Array<{
      slotId: string;                        // min 1 char
      role: string;                          // min 1 char
      severity: "low" | "medium" | "high";
      reason: string;                        // min 2 chars
      suggestedStrategy: "reorder" | "copywriting" | "packaging" | "aigc" | "reuse";
    }>;
    reusableAssets: Array<{
      assetId: string;                       // min 1 char
      slotId: string;                        // min 1 char
      fitScore: number;                      // 0-1
      rationale: string;                     // min 2 chars
    }>;
    notes: string[];                         // string items, min 1 char each
  };
  timeline: {
    id: string;                              // min 1 char
    title: string;                           // min 2 chars
    totalDurationSeconds: number;            // positive
    scenes: Array<{
      id: string;                            // min 1 char
      startSeconds: number;                  // min 0
      durationSeconds: number;               // positive
      title: string;                         // min 1 char
      script: string;                        // min 2 chars
      visualDirection: string;               // min 2 chars
      sourceSlotIds: string[];               // min 1 element (CRITICAL INVARIANT)
      materialAssetIds: string[];            // default []
      packaging: string[];                   // string items
      gapHandledBy?: "direct_asset" | "reorder" | "copywriting" | "packaging" | "aigc" | "reuse";
    }>;                                      // min 1 scene
    packagingSummary: string[];
    validationNotes: string[];
  };
}
```

**Source schemas**: `GapReportSchema` + `GeneratedTimelineSchema` in `packages/shared/src/schemas.ts`

## Validation Rules

| Rule | Enforced By |
|------|------------|
| `sourceSlotIds` must have at least 1 element per scene | `TimelineSceneSchema` → `.min(1)` — **CRITICAL**: ensures traceability |
| `scenes` must have at least 1 element | `GeneratedTimelineSchema` → `.min(1)` |
| `totalDurationSeconds` must be positive | `GeneratedTimelineSchema` → `.positive()` |
| `coverageScore` must be between 0 and 1 | `GapReportSchema` → `.min(0).max(1)` |
| `severity` must be one of 3 enum values | `GapReportSchema` enum |
| `suggestedStrategy` must be one of 5 enum values | `GapReportSchema` enum |
| `gapHandledBy` must be one of 6 enum values | `TimelineSceneSchema` enum |
| Output validated via Zod before returning to caller | `deepseekProvider.ts` → `GapReportSchema.parse()` + `GeneratedTimelineSchema.parse()` |

## Fallback Behavior

| Error | Recovery Strategy |
|-------|-------------------|
| DeepSeek returns invalid JSON | `extractJson()` tries 3 strategies |
| DeepSeek returns schema-invalid output | Zod validation throws; orchestrator catches via `safeStep()`, returns error with `failedStep: "transferPlanning"` |
| DeepSeek returns scene with empty `sourceSlotIds` | Zod rejects (`min(1)`); treated as schema validation failure |
| DeepSeek API timeout (60s) | `AbortController` cancels; retry with exponential backoff |
| Previous step (Material Understanding) failed | Orchestrator returns early; this step is never called |
| Mock mode | `mockDeepseekProvider` uses version-specific script templates, rule-based gap strategy selection, and pacing multipliers |
