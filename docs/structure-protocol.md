# Structure Protocol

The protocol lives in `packages/shared/src/schemas.ts` and is the contract between UI, API, model providers, and tests.

## Core Objects

- `ViralStructure`: extracted reusable pattern from a sample video.
- `StructureSlot`: one structural beat, such as hook, setup, development, proof, transition, or CTA.
- `ContentBrief`: new topic, audience, goal, message, and constraints.
- `MaterialAsset`: user-provided text, image, video, or audio asset.
- `GapReport`: slot coverage score, missing slots, reusable assets, and recommended gap handling.
- `GeneratedTimeline`: scenes mapped back to source slots, with script, visual direction, asset use, and packaging.
- `TimelineScene`: a single scene in the timeline with start/duration, script, visual direction, material references, packaging tags, and optional gap strategy.
- `VideoMetadata`: ffprobe-derived metadata (duration, resolution, FPS, codec, format).
- `SceneBoundary`: detected shot boundary with scene index and time range.
- `GenerationRoute`: publishable scene generation route enum: `material-reuse`, `crop-zoom`, `subtitle-packaging`, `dynamic-card`, `seedance-video`, `remotion-composite`, `hyperframes-html`, or `hybrid`.
- `SceneGenerationPlan`: one scene's executable route decision, including rationale, input assets, route params, expected output, fallback route, user-facing label, optional packaging atoms, and cited knowledge cases.
- `PackagingAtom`: reusable visual packaging atom for subtitles, title cards, transitions, cover suggestions, stickers, and decoration.
- `VersionVariant`: generation variant label: `balanced`, `high-click`, `high-convert`, `high-rhythm`, or `high-quality`.
- `JobStatus`: workflow status object for `queued`, `rendering`, `succeeded`, `failed`, or `fallback` states, with explicit failure/fallback metadata when needed.
- `WorkflowJob`: full-video or single-scene generation job driven by `SceneGenerationPlan[]`, with preview/download/log/metadata artifact references.

## Invariants

- Every `GeneratedTimeline.scenes[*].sourceSlotIds` must contain at least one source slot id.
- Every model/provider output must be parsed by the relevant Zod schema before it reaches UI state.
- A missing slot must include a strategy: `reorder`, `copywriting`, `packaging`, `aigc`, or `reuse`.
- A direct material match must include `assetId`, `slotId`, `fitScore`, and rationale.
- Timeline output is a plan, not a rendered video.
- Every `SceneGenerationPlan` must include `reason`, `inputAssets`, `params`, `expectedOutput`, `fallbackRoute`, and `displayLabel`; raw model route text is not enough.
- `fallbackRoute` cannot be `seedance-video`; fallback must be a route the system can represent without requiring an external video model call.
- `hybrid` scene plans must include `params.subRoutes`, and every subroute must be a fallback-safe generation route.
- `failed` and `fallback` job statuses must include `failureReason`; `fallback` must also include `fallbackLabel`.
- `scene-regeneration` workflow jobs must include a `targetSceneId` that appears in `scenePlans`.

## Change Process

1. Update `packages/shared/src/schemas.ts`.
2. Update fixtures in `packages/shared/src/demoCases.ts`.
3. Run `corepack pnpm test:contracts`.
4. Update API parser/provider code.
5. Update UI rendering and smoke tests.
6. Record the schema change in `record.md`.

## Frontend API Contract

The frontend demo (`apps/web/src/api/client.ts`) depends on these endpoints. Changes to request/response shapes must stay compatible or be coordinated.

### Endpoints

| Method | Endpoint | Request Body | Response |
|--------|----------|-------------|----------|
| `POST` | `/api/upload` | multipart: `file` | `UploadAssetResponse` (MaterialAsset + storedAs, sizeBytes, mimeType) |
| `POST` | `/api/upload/batch` | multipart: `file` (multiple) | `{ assets: UploadAssetResponse[], errors?: { filename, error }[] }` |
| `POST` | `/api/analyze-sample` | `{ sampleName, templateId, durationSeconds?, uploadedFileName? }` | `ViralStructure` |
| `POST` | `/api/generate` | `{ structure, brief, materials?, options? }` | `{ gapReport: GapReport, timeline: GeneratedTimeline }` |
| `POST` | `/api/generate/stream` | same as `/api/generate` | SSE stream: `gapReport → scene* → timeline → done` |
| `POST` | `/api/generate/adjust` | same as `/api/generate` + `adjustments: { hookStyle?, sellingPointOrder?, packagingStyle?, pacing?, endingExpression? }` | `{ gapReport: GapReport, timeline: GeneratedTimeline }` |

### Error Response Format

All endpoints return structured errors:

```json
{ "error": "<human-readable message>", "code": "VALIDATION_ERROR|ZOD_VALIDATION_ERROR|BAD_REQUEST|NOT_IMPLEMENTED|INTERNAL_ERROR", "details": [...] }
```

### Fallback Contract

The frontend layers its API calls in a fallback chain:
1. Streaming generation → 2. Non-streaming generation → 3. Demo fixture fallback

The backend must ensure:
- The mock provider always returns valid, Zod-conformant data for all endpoints (no uncaught errors).
- Error responses use the structured format above so the frontend's `response.ok` check correctly branches.
- `POST /api/generate/stream` and `POST /api/generate/adjust` return `501 NOT_IMPLEMENTED` if unsupported by the current provider.
- Upload responses include `filePath` which may be sent back in subsequent generate/adjust requests — the JSON schema must accept it.

### Adjust Response Note

`POST /api/generate/adjust` returns the full `{ gapReport, timeline }` shape (same as `/api/generate`). The frontend only reads `timeline`; the extra `gapReport` is harmless. Do not remove `gapReport` from the adjust response without updating the frontend.

## Schema Change Log

### Issue #87 / PRO-01: Publishable workflow protocol (2026-06-12)

Added the shared protocol needed for publishable generation workflows:

| Object | Contract |
|--------|----------|
| `GenerationRouteSchema` | Route enum for material reuse, crop/zoom, subtitle packaging, dynamic cards, Seedance video, Remotion composite, HyperFrames HTML, and hybrid generation. This is a breaking change from the old object-shaped route schema. |
| `SceneGenerationPlanSchema` | Scene-level route plan with required rationale, input assets, params, expected output, fallback route, display label, packaging atoms, and knowledge-case references. |
| `PackagingAtomSchema` | Typed visual packaging atoms for subtitles, title cards, transitions, cover suggestions, stickers, and decoration. |
| `VersionVariantSchema` | Variant labels for balanced, high-click, high-convert, high-rhythm, and high-quality plans. |
| `JobStatusSchema` | Workflow status object with honest failed/fallback metadata. |
| `WorkflowJobSchema` | Full-video or scene-regeneration job containing scene plans and artifact references. |

`ExecutablePlanSchema.generationRoutes` temporarily accepts both the legacy staged-creative route object and the new `SceneGenerationPlanSchema` so API/UI migration can happen in dependent PRO issues without breaking existing flows in this PR.

### PR #4: Enhanced Material Analysis (2026-05-31)

Assessed against P0/P1 boundary and MVP product scope. Full review: [`protocol-review-pr4.md`](./protocol-review-pr4.md).

**Accepted (P0-adjacent, optional fields on `MaterialAsset`):**

| Field | Type | Rationale |
|-------|------|-----------|
| `audio?` | `{hasSpeech, hasMusic, transcriptExcerpt?}` | Audio content affects copywriting strategy and gap handling decisions. |
| `shots?` | `Array<{startTime, endTime, type, confidence}>` | Improves material-to-slot matching precision. Non-breaking as optional. |

Both fields are optional. Existing fixtures validate without modification.

**Deferred (P1, no current consumer in pipeline):**

| Field | Reason |
|-------|--------|
| `highlightScore?` | Overlaps with existing `strength` field; matching does not consume it. |
| `recommendedSegments?` | Overlaps with `usableForSlotIds`; `buildTimeline` does not consume time ranges. |

**Invariant**: All provider/model outputs must still pass Zod parse before reaching UI state. New optional fields do not break this — unknown fields are stripped, optional fields are ignored when absent.
