# Prompt Contract: Seedance Video Generation

> Version: `seedance-generation:v2`
> Last updated: 2026-06-11
> Pipeline position: Step 5 of 5

## Purpose

Turn each executable timeline scene into one Ark Seedance async generation task.
Seedance receives the final visual prompt and optional first-frame image reference.
Planning, material diagnosis, and content reasoning must happen upstream.

## Model

Model ID: `doubao-seedance-1-5-pro-251215`

Project constraints:

- Input is text plus optional image only.
- Do not send video, audio, or arbitrary file content to this model.
- `durationSeconds` must be an integer from 4 to 12.
- Generated output is treated as 24fps MP4.
- Remotion fallback renders at 24fps to match the model output contract.

## API Pattern

The real provider uses Volcengine Ark async tasks:

1. `POST /api/v3/contents/generations/tasks`
2. `GET /api/v3/contents/generations/tasks/{id}`
3. Status transitions: `queued -> running -> succeeded | failed`

Create task request body:

```json
{
  "model": "doubao-seedance-1-5-pro-251215",
  "content": [
    {
      "type": "text",
      "text": "Scene prompt --duration 5 --ratio 16:9 --camerafixed false --watermark true"
    },
    {
      "type": "image_url",
      "image_url": {
        "url": "https://example.com/media/frame.png"
      }
    }
  ]
}
```

The image part is omitted for text-to-video tasks.

## Input Schema

Source schema: `SeedanceGenerationInputSchema` in `packages/shared/src/schemas.ts`.

```typescript
{
  sceneId: string;
  prompt: string;
  durationSeconds: number; // integer, 4-12
  ratio: string;           // default "16:9"
  imageUrl?: string;       // http(s) URL or trusted /media image path
}
```

Validation rules:

| Rule | Enforced By |
| --- | --- |
| `prompt` must be at least 2 characters | `SeedanceGenerationInputSchema` |
| `durationSeconds` must be an integer from 4 to 12 | `SeedanceGenerationInputSchema` |
| `imageUrl` must be http(s) or trusted `/media/{uuid}.jpg|jpeg|png|webp` | `SeedanceImageUrlSchema` |
| Output is parsed before use | `SeedanceTaskStatusSchema.parse()` |

## Output Schema

```typescript
{
  taskId: string;
  status: "queued" | "running" | "succeeded" | "failed";
  progress?: number;
  resultUrl?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}
```

On success, Ark returns a generated video URL under `content.video_url`. The API
stores that URL in the video job status and proxies downloads through
`GET /api/video/jobs/:id/download`.

## Fallback Behavior

| Error | Recovery Strategy |
| --- | --- |
| Missing Seedance API key | Provider throws and video route uses Remotion fallback |
| Task creation fails | Video route marks `fallbackUsed: true` if Remotion succeeds |
| Polling fails | Status endpoint returns the last known job state |
| Unknown Ark status | Mapped to `failed` with a warning |

## Frontend Integration

`GeneratePage` creates one job per timeline scene. Scene durations are clamped to
Seedance's `4-12` second range before calling `POST /api/video/generate`.

For image-to-video, the page only uses image assets. Uploaded `/media/...` paths
are accepted by the API schema and resolved to absolute URLs with
`PUBLIC_BASE_URL` before calling Ark.
