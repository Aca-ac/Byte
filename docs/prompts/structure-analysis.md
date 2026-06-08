# Prompt Contract: Structure Analysis

> Version: `structure-analysis:v1`
> Last updated: 2026-06-07
> Pipeline position: Step 2 of 5

## Purpose

Convert the detailed scene-by-scene video understanding output into a structured `ViralStructure` — the core structural skeleton that drives all downstream planning. This stage transforms raw scene descriptions into reusable structural beats (slots) with phase assignments, pacing curves, and style tags.

## Model

**MiMo (mimo-v2.5)** — Volcengine video understanding model.

MiMo is responsible for:
- Mapping detected scenes to structural phases (hook, setup, development, proof, transition, cta)
- Extracting reusable beat patterns from scene descriptions
- Estimating pacing and rhythm characteristics
- Producing style tags and packaging suggestions

MiMo is NOT responsible for:
- Material gap analysis (that's Step 3)
- Transfer planning (that's Step 4)
- Video generation

## System Prompt

```
You are a video understanding engine specializing in short-video structure analysis. Return strict JSON only. Do not claim rendered video output.
```

(Same system prompt as Step 1 — MiMo handles both video understanding and structure analysis.)

## User Prompt Template

```
Based on the following video understanding analysis, produce a ViralStructure JSON object.

Sample name: {{sampleName}}
Template type: {{templateId}}
Duration: {{durationSeconds}}s

Video understanding summary:
{{overallSummary}}

Detected rhythm pattern: {{rhythmPattern}}
Estimated phases: {{estimatedPhases}}
Dominant shot types: {{dominantShotTypes}}

Scene count: {{sceneCount}}

Required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots[], pacing{ averageShotSeconds, rhythmCurve[] }, style{ toneKeywords[], subtitleDensity, packagingTags[] }, explainabilityNotes[].
```

## Input Schema

```typescript
{
  videoUnderstanding: VideoUnderstandingOutput;  // output from Step 1
  templateId: TemplateId;                        // enum: "local-life-record" | "emotional-minimal" | "knowledge-explainer"
  sampleName: string;                            // min 1 char
  durationSeconds?: number;                      // optional, positive
}
```

**Source schema**: `StructureAnalysisInput` in `apps/api/src/providers/types.ts`

## Output Schema

```typescript
{
  id: string;                    // required, min 1 char
  title: string;                 // required, min 2 chars
  templateId: TemplateId;        // enum
  sourceVideoName: string;       // required, min 1 char
  sampleSummary: string;         // required, min 8 chars
  durationSeconds: number;       // required, positive
  slots: Array<{                 // required, min 3 elements
    id: string;                  // min 1 char
    phase: "hook" | "setup" | "development" | "proof" | "transition" | "cta";
    role: string;                // min 2 chars
    beat: string;                // min 2 chars
    targetDurationSeconds: number; // positive
    visualNeed: string;          // min 2 chars
    requiredAssetTypes: AssetType[]; // min 1 element, enum: "video"|"image"|"text"|"audio"
    packaging: string[];         // string items
    audioCue?: string;           // optional
    confidence: number;          // 0-1
  }>;
  pacing: {
    averageShotSeconds: number;  // positive
    rhythmCurve: Array<{         // min 2 elements
      atSecond: number;          // min 0
      intensity: number;         // 0-1
      note: string;              // min 1 char
    }>;
  };
  style: {
    toneKeywords: string[];      // min 1 element
    subtitleDensity: "low" | "medium" | "high";
    packagingTags: string[];
  };
  explainabilityNotes: string[]; // string items, min 1 char each
}
```

**Source schema**: `ViralStructureSchema` in `packages/shared/src/schemas.ts`

## Validation Rules

| Rule | Enforced By |
|------|------------|
| `slots` must have at least 3 elements | `ViralStructureSchema` → `.min(3)` |
| `rhythmCurve` must have at least 2 elements | `ViralStructureSchema` → `.min(2)` |
| `toneKeywords` must have at least 1 element | `ViralStructureSchema` → `.min(1)` |
| `confidence` must be between 0 and 1 | `StructureSlotSchema` → `.min(0).max(1)` |
| `phase` must be one of 6 enum values | `StructureSlotSchema` enum |
| `requiredAssetTypes` must have at least 1 element | `StructureSlotSchema` → `.min(1)` |
| Output validated via Zod before returning to caller | `mimoProvider.ts` → `ViralStructureSchema.parse(result)` |

## Fallback Behavior

| Error | Recovery Strategy |
|-------|-------------------|
| MiMo returns fewer than 3 slots | Zod rejects (`min(3)`); orchestrator catches via `safeStep()`, returns error with `failedStep: "structureAnalysis"` |
| MiMo returns invalid phase enum | Zod rejects; same error handling |
| Previous step (Video Understanding) failed | Orchestrator returns early; this step is never called |
| Mock mode | `mockMimoProvider.analyzeStructure()` scales demo fixture slots to match input duration, enriches `explainabilityNotes` with video understanding data |
