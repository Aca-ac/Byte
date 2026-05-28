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

## Invariants

- Every `GeneratedTimeline.scenes[*].sourceSlotIds` must contain at least one source slot id.
- Every model/provider output must be parsed by the relevant Zod schema before it reaches UI state.
- A missing slot must include a strategy: `reorder`, `copywriting`, `packaging`, `aigc`, or `reuse`.
- A direct material match must include `assetId`, `slotId`, `fitScore`, and rationale.
- Timeline output is a plan, not a rendered video.

## Change Process

1. Update `packages/shared/src/schemas.ts`.
2. Update fixtures in `packages/shared/src/demoCases.ts`.
3. Run `corepack pnpm test:contracts`.
4. Update API parser/provider code.
5. Update UI rendering and smoke tests.
6. Record the schema change in `record.md`.
