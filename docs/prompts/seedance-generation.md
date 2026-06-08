# Prompt Contract: Seedance Video Generation

> Version: `seedance-generation:v1`
> Last updated: 2026-06-07
> Pipeline position: Step 5 of 5

## Purpose

Convert the generated timeline scenes into Seedance-compatible video generation prompts and submit them as async generation tasks. Each scene becomes one Seedance task with a prompt describing the visual content, direction, and packaging.

## Model

**Seedance (seedance-v1)** — Volcengine video generation model.

Seedance is responsible for:
- Generating MP4 video segments from text prompts
- Rendering visual content per scene
- Producing downloadable video URLs

Seedance is NOT responsible for:
- Planning or reasoning (that was DeepSeek)
- Material analysis (that was Step 3)
- Video understanding (that was MiMo)

**Important**: Seedance receives prompts constructed by the orchestrator. It does NOT perform planning, gap analysis, or content reasoning. All intelligence is upstream.

## API Pattern

Seedance uses an **async task pattern**:
1. `POST /video/generations` → creates a task, returns `taskId` + `status: "queued"`
2. `GET /video/generations/:taskId` → polls for status/progress/result
3. Status transitions: `queued` → `running` → `succeeded` | `failed`

## Prompt Construction

The orchestrator constructs Seedance prompts from timeline scenes:

```typescript
// In orchestrator.ts → buildVideoGenerationPrep()
prompt = `${scene.script}\n\n视觉方向: ${scene.visualDirection}\n包装: ${scene.packaging.join(", ")}`
```

Each prompt includes:
- **Script**: The scene's narration/copy text
- **Visual direction**: How the scene should look and feel
- **Packaging**: Overlay elements (titles, subtitles, cards)

## Input Schema (SeedanceGenerationInput)

```typescript
{
  sceneId: string;               // required, min 1 char
  prompt: string;                // required, min 2 chars, constructed from scene data
  durationSeconds: number;       // required, positive integer
  ratio: string;                 // default "16:9"
}
```

**Source schema**: `SeedanceGenerationInputSchema` in `packages/shared/src/schemas.ts`

## Output Schema (SeedanceTaskStatus)

```typescript
{
  taskId: string;                // required, min 1 char
  status: "queued" | "running" | "succeeded" | "failed";
  progress?: number;             // optional, 0-100 integer
  resultUrl?: string;            // optional, URL to generated video
  error?: string;                // optional, error message if failed
  createdAt: string;             // required, ISO timestamp
  updatedAt: string;             // required, ISO timestamp
}
```

**Source schema**: `SeedanceTaskStatusSchema` in `packages/shared/src/schemas.ts`

## Validation Rules

| Rule | Enforced By |
|------|------------|
| `prompt` must be at least 2 characters | `SeedanceGenerationInputSchema` → `.min(2)` |
| `durationSeconds` must be a positive integer | `SeedanceGenerationInputSchema` → `.int().positive()` |
| `status` must be one of 4 enum values | `SeedanceTaskStatusEnum` |
| `progress` must be between 0 and 100 | `SeedanceTaskStatusSchema` → `.int().min(0).max(100)` |
| Output validated via Zod before returning to caller | `seedanceProvider.ts` → `SeedanceTaskStatusSchema.parse()` |

## Fallback Behavior

| Error | Recovery Strategy |
|-------|-------------------|
| Seedance API returns unknown status | Mapped to `"failed"` with console warning |
| Seedance API timeout (90s) | `AbortController` cancels; retry with exponential backoff (max 3 retries) |
| Seedance API key missing | Provider throws immediately: `"SEEDANCE_API_KEY is required"` |
| Task creation fails | Error propagated to caller; orchestrator's `videoGenerationPrep` step uses pure data transform (no API call) |
| Mock mode | `mockSeedanceProvider` simulates async lifecycle: queued → running (1.5s) → succeeded (3s) with mock result URL |

## Orchestrator Integration

The orchestrator's Step 5 (`videoGenerationPrep`) is a **pure data transform** — it does NOT call Seedance. It prepares parameters for downstream Seedance calls:

```typescript
{
  readyForGeneration: true,
  scenesForGeneration: [
    {
      sceneId: "scene-1-hook",
      sceneTitle: "地点钩子",
      prompt: "学校旁边这条夜市，最像放学后的家。\n\n视觉方向: 入口照片加轻微推近\n包装: 地点标题条, 环境声先入",
      durationSeconds: 3,
      ratio: "16:9",
      sourceSlotPhase: "hook"
    },
    // ... more scenes
  ],
  estimatedTotalDuration: 31,
  notes: ["准备 4 个 Seedance 生成任务", "预估总时长: 31s"]
}
```

Actual Seedance API calls happen in `POST /api/video/generate` (Issue #49).
