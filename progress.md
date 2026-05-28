# ByteDanceOneDragon Progress

## 2026-05-26

- Initialized local git repository on `main` and added the GitHub remote.
- Copied source materials into `docs/source/`.
- Added initial package/workspace config and failing tests for shared contracts, API pipeline/routes, and web smoke behavior.
- Verified shared contract tests red, implemented schemas/templates/demo cases, then verified shared tests green.
- Verified API tests red, implemented provider abstraction, mock provider, OpenAI-compatible provider, pipeline, and routes, then verified API tests green.
- Verified web smoke tests red, implemented H5 workbench, then verified web tests green.
- Added harness docs, GitHub issue/PR templates, CI workflow, README, and change record.
- Verified local API and web dev servers: `/health` returned mock provider and web root returned HTTP 200.
- Captured desktop and mobile Playwright screenshots for visual QA, then removed temporary QA artifacts.
- Final checks passed: lint, typecheck, test, test:contracts, build, and format:check.

## 2026-05-28

- Added Fastify JSON Schema validation for `/api/analyze-sample` and `/api/generate` request bodies, replacing unsafe type casts.
- Unified error handler: Fastify validation → `VALIDATION_ERROR`, Zod → `ZOD_VALIDATION_ERROR`, business → `BAD_REQUEST`, server → `INTERNAL_ERROR`.
- Expanded API integration tests to 17 cases (health, templates, analyze-sample happy/error, generate happy/error/variants).
- All checks green: lint, typecheck, test (21 cases across 3 packages).
- Enhanced mock provider: semantic material ranking (Jaccard overlap), context-aware gap strategy, duration-proportional structure scaling, phase-specific scripts.
- Hardened OpenAI-compatible provider: retry with exponential backoff (429/5xx), configurable timeout via AbortController, SSE streaming support.
- Added `POST /api/generate/stream` SSE endpoint; both mock and OpenAI providers implement `generatePlanStream`.
- Added `POST /api/upload` and `POST /api/upload/batch` endpoints with MIME validation, saving to `uploads/`.
- All checks green: lint, typecheck, test (30 cases across 3 packages).

## 2026-05-28 (continued)

- Added FFmpeg video analysis module: ffprobe metadata extraction, scene boundary detection, keyframe extraction at configurable intervals.
- Enhanced `POST /api/analyze-sample` to accept `uploadedFileName` and run real video analysis, feeding results into both mock and OpenAI-compatible providers.
- Added `filePath` to `MaterialAssetSchema` and upload route responses, bridging upload ↔ analysis ↔ rendering.
- Created `packages/renderer` with Remotion compositions: `TimelineComposition` using `<Sequence>`, three scene types (TextOverlay, ImageCard, TitleCard), `renderTimeline()` with bundle caching, and CLI script.
- Added `POST /api/render/stream` SSE endpoint that streams render progress and outputs MP4 files to `renders/`.
- Updated CI to install ffmpeg and build renderer before typecheck.
- All checks green: lint, typecheck, test (43 cases across 4 packages), test:contracts, build.
