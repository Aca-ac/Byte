# Prompt Contract: Material Understanding

> Version: `material-understanding:v1`
> Last updated: 2026-06-07
> Pipeline position: Step 3 of 5

## Purpose

Analyze the user-provided materials against the extracted video structure to determine which materials can cover which structural slots, identify gaps, and produce a coverage assessment. This is the reasoning bridge between "what the video needs" (structure) and "what the user has" (materials).

## Model

**DeepSeek (deepseek-chat)** — DeepSeek reasoning model.

DeepSeek is responsible for:
- Scoring each material against each structural slot
- Reasoning about material relevance (tags, type, strength, explicit slot mapping)
- Identifying coverage gaps with explanations
- Producing actionable recommendations

DeepSeek is NOT responsible for:
- Video understanding (that's MiMo)
- Video generation (that's Seedance)
- Timeline construction (that's Step 4)

## System Prompt

```
You are a short-video content planning engine. You analyze materials, assess coverage gaps, and generate structured transfer plans. Return strict JSON only.
```

## User Prompt Template

```
Analyze the following materials against the given video structure slots.
For each slot, identify which materials can be used and why.
Return a MaterialUnderstanding JSON object.

Structure:
{{structureSlotsJSON}}

Brief:
{{briefTitle}} — {{briefGoal}}
Key message: {{briefKeyMessage}}
Audience: {{briefAudience}}

Available materials:
{{materialsJSON}}

Required output fields:
- id: unique string
- analyzedMaterials: array of { assetId, slotId, relevanceScore (0-1), reasoning, suggestedUse }
- coverageAssessment: one-sentence summary of coverage
- coverageScore: number 0-1
- materialGaps: array of { slotId, slotRole, reason } for slots with poor coverage
- recommendations: string[] of actionable suggestions

Score relevance based on:
1. Does the asset explicitly target this slot (usableForSlotIds)?
2. Do the asset's tags overlap with the slot's role/beat/visualNeed?
3. Does the asset's type match the slot's requiredAssetTypes?
4. How strong is the asset (strength field)?

There are {{slotCount}} slots and {{materialCount}} materials.
```

## Input Schema

```typescript
{
  materials: MaterialAsset[];    // required, min 1 element
  structure: ViralStructure;     // required, validated by ViralStructureSchema
  brief: ContentBrief;           // required, validated by ContentBriefSchema
}
```

**Source schema**: `MaterialUnderstandingInput` in `apps/api/src/providers/types.ts`

## Output Schema

```typescript
{
  id: string;                    // required, min 1 char
  analyzedMaterials: Array<{     // array of analysis items
    assetId: string;             // min 1 char
    slotId: string;              // min 1 char
    relevanceScore: number;      // 0-1
    reasoning: string;           // min 2 chars
    suggestedUse: string;        // min 2 chars
  }>;
  coverageAssessment: string;    // required, min 2 chars
  coverageScore: number;         // 0-1
  materialGaps: Array<{
    slotId: string;              // min 1 char
    slotRole: string;            // min 1 char
    reason: string;              // min 2 chars
  }>;
  recommendations: string[];     // string items, min 1 char each
}
```

**Source schema**: `MaterialUnderstandingOutputSchema` in `apps/api/src/providers/types.ts`

## Validation Rules

| Rule | Enforced By |
|------|------------|
| `materials` input must have at least 1 element | `MaterialUnderstandingInputSchema` → `.min(1)` |
| `relevanceScore` must be between 0 and 1 | `MaterialUnderstandingItemSchema` → `.min(0).max(1)` |
| `coverageScore` must be between 0 and 1 | `MaterialUnderstandingOutputSchema` → `.min(0).max(1)` |
| `reasoning` and `suggestedUse` minimum 2 chars | Zod `.min(2)` |
| Output validated via Zod before returning to caller | `deepseekProvider.ts` → `MaterialUnderstandingOutputSchema.parse(result)` |

## Fallback Behavior

| Error | Recovery Strategy |
|-------|-------------------|
| DeepSeek returns invalid JSON | `extractJson()` tries 3 strategies: raw JSON → fenced code block → brace extraction |
| DeepSeek returns schema-invalid output | Zod validation throws; orchestrator catches via `safeStep()`, returns error with `failedStep: "materialUnderstanding"` |
| DeepSeek API timeout (60s) | `AbortController` cancels; retry with exponential backoff (max 3 retries) |
| DeepSeek API rate limit (429) | Exponential backoff: 1s → 2s → 4s → 8s |
| DeepSeek API key missing | Provider throws immediately: `"DEEPSEEK_API_KEY is required"` |
| Previous step (Structure Analysis) failed | Orchestrator returns early; this step is never called |
| Mock mode | `mockDeepseekProvider` uses `rankMaterialsForSlot()` with 4-dimension weighted scoring (explicitSlot 35%, tagOverlap 30%, typeMatch 20%, strength 15%) |
