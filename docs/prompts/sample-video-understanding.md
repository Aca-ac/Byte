# Prompt Contract: Sample Video Understanding

> Version: `sample-video-understanding:v1`
> Last updated: 2026-06-07
> Pipeline position: Step 1 of 5

## Purpose

Analyze an uploaded sample video and produce a detailed scene-by-scene description including detected objects, actions, on-screen text, shot types, and an overall structural assessment. This is the first stage of the pipeline — all downstream stages depend on its output.

## Model

**MiMo (mimo-v2.5)** — Volcengine video understanding model.

MiMo is responsible for:
- Parsing the video content at the scene level
- Identifying visual elements (objects, actions, text)
- Classifying shot types per scene
- Estimating the overall rhythm pattern and style

MiMo is NOT responsible for:
- Final structure extraction (that's Step 2)
- Material analysis or gap detection
- Video generation

## System Prompt

```
You are a video understanding engine specializing in short-video structure analysis. Return strict JSON only. Do not claim rendered video output.
```

## User Prompt Template

```
Analyze this video and return a detailed VideoUnderstanding JSON object.

Sample name: {{sampleName}}
Template type: {{templateId}}
Duration: {{durationSeconds}} seconds

Video metadata from ffprobe:
- Resolution: {{width}}x{{height}}
- FPS: {{fps}}
- Codec: {{codec}}
- Format: {{format}}
- Duration: {{durationSeconds}}s

Required output fields:
- id: unique string
- sampleName: same as input
- analyzedAt: ISO timestamp string
- durationSeconds: number
- scenes: array of { sceneIndex (int), startTimeSeconds, endTimeSeconds, description, objects (string[]), actions (string[]), onScreenText (string[]), shotType (enum: wide|medium|close_up|detail|motion|static|fast_cut) }
- overallSummary: detailed paragraph describing the video's content, style, and flow
- styleNotes: string[] of observations about visual style, pacing, tone
- detectedStructure: { estimatedPhases (string[]), rhythmPattern (enum: fast_cut|slow_build|balanced|irregular), dominantShotTypes (string[]) }
- processingNotes: string[] of processing metadata

Identify the scenes based on the template type "{{templateId}}".
For "local-life-record": look for location-based storytelling with personal narration.
For "emotional-minimal": look for quiet, reflective moments with minimal text.
For "knowledge-explainer": look for question-driven openings, contrast/reversal, and step-by-step breakdowns.
```

## Input Schema

```typescript
{
  sampleName: string;          // required, min 1 char
  templateId: TemplateId;      // required, enum: "local-life-record" | "emotional-minimal" | "knowledge-explainer"
  durationSeconds?: number;    // optional, positive
  videoFilePath?: string;      // optional, path to uploaded file
  videoMetadata?: {            // optional, from ffprobe
    durationSeconds: number;
    width: number;
    height: number;
    fps: number;
    codec: string;
    format: string;
    bitrate?: number;
  };
}
```

**Source schema**: `VideoUnderstandingInput` in `apps/api/src/providers/types.ts`

## Output Schema

```typescript
{
  id: string;                  // required, min 1 char, unique identifier
  sampleName: string;          // required, min 1 char
  analyzedAt: string;          // required, ISO timestamp
  durationSeconds: number;     // required, positive
  scenes: Array<{              // required, min 1 element
    sceneIndex: number;        // int, min 0
    startTimeSeconds: number;  // min 0
    endTimeSeconds: number;    // positive
    description: string;       // min 2 chars
    objects: string[];         // string items, min 1 char each
    actions: string[];         // string items, min 1 char each
    onScreenText: string[];    // string items, min 1 char each
    shotType: "wide" | "medium" | "close_up" | "detail" | "motion" | "static" | "fast_cut";
  }>;
  overallSummary: string;      // required, min 8 chars
  styleNotes: string[];        // string items, min 1 char each
  detectedStructure: {
    estimatedPhases: string[]; // string items, min 1 char each
    rhythmPattern: "fast_cut" | "slow_build" | "balanced" | "irregular";
    dominantShotTypes: string[];
  };
  processingNotes: string[];   // string items, min 1 char each
}
```

**Source schema**: `VideoUnderstandingOutputSchema` in `apps/api/src/providers/types.ts`

## Validation Rules

| Rule | Enforced By |
|------|------------|
| `scenes` must have at least 1 element | `VideoUnderstandingOutputSchema.parse()` |
| `shotType` must be one of the 7 enum values | Zod enum |
| `rhythmPattern` must be one of 4 enum values | Zod enum |
| `overallSummary` minimum 8 characters | Zod `.min(8)` |
| All string arrays have min 1 char per item | Zod `.min(1)` |
| Output validated via Zod before returning to caller | `mimoProvider.ts` → `VideoUnderstandingOutputSchema.parse(result)` |

## Fallback Behavior

| Error | Recovery Strategy |
|-------|-------------------|
| MiMo returns invalid JSON | `extractJson()` tries 3 strategies: raw JSON → fenced code block → brace extraction |
| MiMo returns schema-invalid output | Zod validation throws; orchestrator catches via `safeStep()`, returns structured error with `failedStep: "sampleVideoUnderstanding"` |
| MiMo API timeout (60s) | `AbortController` cancels; retry with exponential backoff (max 3 retries) |
| MiMo API rate limit (429) | Exponential backoff: 1s → 2s → 4s → 8s |
| MiMo API key missing | Provider throws immediately: `"MIMO_API_KEY is required"` |
| MiMo returns empty scenes array | Zod rejects (`min(1)`); treated as schema validation failure |
| Mock mode (no API key) | `mockMimoProvider` generates deterministic scene descriptions from template data |
