# Protocol Review: PR #4 — Enhanced Material Analysis

> PR: feat: enhanced material analysis — audio, shot classification, highlight scoring, segment recommendation #4
> Reviewer: @Aca-ac (schema owner, `packages/shared`)
> Date: 2026-05-31 (posted to PR #4 on 2026-06-01)

## Summary

PR #4 introduces four material-level analysis features: audio metadata extraction, shot boundary classification, highlight scoring, and segment recommendation. These map to contest **P1 Task 11** (真实素材适配). This review assesses each feature's schema impact and P0/P1 classification.

## Schema Impact Assessment

### 1. Audio Analysis — speech/music/environmental detection

**Proposed additions to `MaterialAsset`:**

```typescript
audio?: {
  hasSpeech: boolean;
  hasMusic: boolean;
  transcriptExcerpt?: string; // first N words for context
}
```

**Protocol decision: ACCEPT (optional field)**

- **P0 justification**: Audio content directly affects copywriting strategy and pacing decisions. Knowing whether a clip has speech vs. only music changes how the gap report recommends handling a slot (copywriting vs. packaging).
- **Schema impact**: Optional field on `MaterialAssetSchema`. No breaking change — existing fixtures pass validation without the field.
- **Validation**: Must pass through `MaterialAssetSchema.parse()` in pipeline. The `audio` sub-object needs its own Zod schema.
- **Risk**: Transcript excerpts should be capped in length (e.g., `z.string().max(500)`) to avoid prompt token explosion.

### 2. Shot Classification — boundary and type detection

**Proposed additions to `MaterialAsset`:**

```typescript
shots?: Array<{
  startTime: number;
  endTime: number;
  type: "close_up" | "wide" | "medium" | "transition" | "b_roll";
  confidence: number;
}>
```

**Protocol decision: ACCEPT (optional field)**

- **P1 justification**: Shot classification improves material-to-slot matching precision but is not required for the core gap handling pipeline. The mock provider can work without it (uses tag matching). Real provider benefits from it in prompt context.
- **Schema impact**: Optional array field on `MaterialAssetSchema`. Non-breaking.
- **Validation**: Each shot entry needs Zod object schema. Array should have max length guard (e.g., `.max(50)`) to prevent oversized payloads.
- **Note**: `StructureSlot.requiredAssetTypes` already includes `"video"`. Shot type could eventually feed into more precise matching, but the current `matchAsset` algorithm doesn't consume it. This is forward-looking schema design.

### 3. Highlight Scoring — per-asset quality scoring

**Proposed additions to `MaterialAsset`:**

```typescript
highlightScore?: number; // 0-1
highlightReason?: string;
```

**Protocol decision: DEFER to P1 sprint**

- **Rationale**: `MaterialAsset.strength` already serves as the quality score in the current matching algorithm (weighted at ×0.15). Adding a separate `highlightScore` creates ambiguity: which score should matching use? Until the matching algorithm is updated to consume highlight-specific signals (visual appeal, emotional peak, hook potential), this field is dead weight.
- **Future path**: When matching is refactored to support multi-dimensional scoring (strength + highlight + shot relevance), this field becomes useful. At that point, `strength` should be renamed or decomposed to avoid confusion.
- **Schema impact**: Would be non-breaking as optional, but introduces semantic debt.

### 4. Segment Recommendation — splice point suggestions

**Proposed additions to `MaterialAsset`:**

```typescript
recommendedSegments?: Array<{
  startTime: number;
  endTime: number;
  placement: "hook" | "development" | "proof" | "cta";
  rationale: string;
}>
```

**Protocol decision: DEFER to P1 sprint**

- **Rationale**: Segment recommendation overlaps with `usableForSlotIds` (which already maps assets to structure slots). The current pipeline uses `usableForSlotIds` for matching and `TimelineScene.materialAssetIds` for placement. Adding `recommendedSegments` creates a parallel mapping path that the pipeline doesn't consume.
- **Future path**: When the system supports real video analysis (FFmpeg/OpenCV), `recommendedSegments` would provide time-range guidance that `usableForSlotIds` cannot express. At that point, `buildTimeline` should be updated to use segment ranges for `startSeconds`/`durationSeconds`.
- **Schema impact**: Non-breaking as optional, but the pipeline cannot act on it today.

## Accepted Schema Changes

| Change | Location | Breaking? |
|--------|----------|-----------|
| `MaterialAsset.audio?` | `packages/shared/src/schemas.ts` | No |
| `MaterialAsset.shots?` | `packages/shared/src/schemas.ts` | No |

Both are optional fields. Existing fixtures validate without modification. `contracts.test.ts` must still pass.

## Deferred Schema Changes

| Change | Reason |
|--------|--------|
| `MaterialAsset.highlightScore?` | Overlaps with existing `strength`; no consumer in current pipeline |
| `MaterialAsset.recommendedSegments?` | Overlaps with `usableForSlotIds`; no consumer in current `buildTimeline` |

## Concrete Requested Changes

1. **Add `audio` and `shots` as optional fields** to `MaterialAssetSchema` in `packages/shared/src/schemas.ts`, with proper Zod sub-schemas and length guards.
2. **Do NOT add `highlightScore` or `recommendedSegments`** in this PR. If needed for demo, document them as analysis output in the provider layer without changing the shared schema contract.
3. **Update `demoCases.ts`** only if you want to showcase audio/shot analysis. Existing fixtures must continue to validate unchanged — new fields are optional.
4. **Run `corepack pnpm test:contracts`** to confirm fixtures still pass.
5. **Update `docs/structure-protocol.md`** if audio/shot fields are accepted (I can handle this).

## Validation Pipeline Check

The current validation pipeline in `apps/api/src/pipeline/generate.ts` validates `MaterialAssetSchema.parse(material)` for every material in the input. Adding optional fields to `MaterialAssetSchema` does not break this — unknown fields are stripped by default in Zod strict mode, and optional fields are simply ignored when absent.

The provider layer (`openAiCompatibleProvider.ts`) does NOT currently call `MaterialAssetSchema.parse()` on materials it receives — they flow through as-is from the pipeline's input validation. If PR #4's provider populates `audio`/`shots` fields, they will be present in the output and pass through the pipeline's existing validation (which only re-validates `GapReportSchema` and `GeneratedTimelineSchema`, not materials).

**No change needed in `generate.ts`** for optional material fields.

## Product Claim Boundary Check

| Feature | Implemented & Tested? | Claim OK? |
|---------|----------------------|-----------|
| Audio analysis | FFmpeg silence detection implemented; `MaterialAsset.audio` schema accepted as optional | OK to claim "audio structure analysis"; cannot claim "audio content understanding" |
| Shot classification | FFmpeg scene detection + `classifyShots()` implemented; `MaterialAsset.shots` schema accepted as optional | OK to claim "shot type classification" |
| Material gap handling | Yes — `buildGapReport`, contract tests pass | OK to claim |
| Timeline generation | Yes — `buildTimeline`, pipeline test passes | OK to claim |

**Note**: If `audio`/`shots` are added to the schema but analysis logic is untested for those specific fields, the schema creates an **implied capability** that the system does not actually deliver. The prompt template in `openAiCompatibleProvider.ts` does not reference audio/shot fields. Either:
- (a) Implement analysis and test it, or
- (b) Document that these fields are schema placeholders for future providers.

I recommend option (b) for Sprint 1: accept the schema fields as forward-looking contracts, document them as P1 placeholders in `capability-boundaries.md`.
