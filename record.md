# Change Record

## 2026-12-14 运行诊断与发布恢复

新增 API/Worker 脱敏诊断、就绪检查、Prometheus 告警规则、Redis CI 和按成功提交发布的回滚脚本。真实 Redis 与子进程演练结果、故障输入、发布条件和未验证范围见 [验收记录](docs/improvements/2026-12-14-operations.md)。

## 2026-06-12 (issue #98 — workbench quality repair and persistent video versions)

- Added shared display-text sanitization and wired it through MiMo video-understanding normalization, fallback structure generation, analysis/brief/plan mappers, and project-facing UI so raw Markdown headings like `### 视频内容详细分析` no longer leak into reusable fragments, rhythm notes, migration suggestions, or material recommendations.
- Added AI brief completion via `/api/creative/brief-completion` and a Brief page `AI 补全` action that fills only missing audience/goal/sourceText/keyMessage fields without overwriting user-entered title or core message.
- Added audio material support end to end: upload MIME allowlist, material picker `audio/*`, and audio card icon display.
- Added `/api/creative/pipeline` and updated web generation to prefer the unified storyboard/diagnosis/executable-plan pipeline before legacy fallbacks, reducing repeated independent mock-like planning.
- Updated Diagnosis page to render persisted `MaterialDiagnosis` impacts, recommended actions, and matched asset names instead of deriving every diagnostic card from timeline gap flags.
- Updated Generate page to submit `executablePlan.generationRoutes` when available, display route chips before generation, and append generated job summaries plus `ProjectVersion` entries so multiple downloadable versions survive refresh.
- Added persistent workflow video storage under `GENERATED_VIDEO_DIR` or `data/generated-videos`, exposed via `/api/generated-videos/:filename`, while keeping legacy `/api/renders` available for temporary renders.
- Improved workflow timeline rendering inputs by passing explicit title/script/visualDirection/duration into scene plans and using those fields before raw prompts in the renderer timeline.
- Added CJK-capable Remotion font support with bundled `@fontsource/noto-sans-sc` and shared renderer text styles to reduce Chinese glyph boxes in generated videos.

## 2026-06-12 (issue #87 / PRO-01 — publishable workflow protocol)

- Created the PRO issue set from `docs/updateplan.md`: #87 through #91. PRO-01 is ready for implementation; PRO-02 through PRO-05 are dependency-blocked.
- Upgraded the shared generation workflow protocol with `GenerationRouteSchema`, `SceneGenerationPlanSchema`, `PackagingAtomSchema`, `VersionVariantSchema`, `JobStatusSchema`, `WorkflowArtifactSchema`, and `WorkflowJobSchema`.
- Added workflow fixture coverage for all route types, no-asset routes, insufficient-material routes, Seedance-unconfigured fallback, artifact references, job status flow, packaging atoms, version variants, and invalid route/job examples.
- Updated `docs/structure-protocol.md` with the new publishable workflow invariants and schema change log.
- Breaking schema change: `GenerationRouteSchema` is now the route enum (`material-reuse`, `crop-zoom`, `subtitle-packaging`, `dynamic-card`, `seedance-video`, `remotion-composite`, `hyperframes-html`, `hybrid`) instead of the legacy executable-plan route object. `ExecutablePlanSchema.generationRoutes` temporarily accepts both legacy route objects and new `SceneGenerationPlanSchema` values so API/UI migration can land in dependent PRO issues.

## 2026-05-26

- Initialized `pnpm` monorepo with `apps/web`, `apps/api`, and `packages/shared`.
- Archived contest materials in `docs/source/`.
- Added shared Zod protocol for viral structures, content briefs, materials, gap reports, and generated timelines.
- Added three template definitions and demo fixtures for local-life and knowledge-explainer acceptance cases.
- Added Fastify API with health, template, sample analysis, and generation routes.
- Added OpenAI-compatible provider abstraction plus deterministic mock provider.
- Added React H5 workbench for sample input, template switching, material gaps, structure mapping, and timeline visualization.
- Added harness docs, GitHub templates, CI, and required local verification scripts.

## 2026-05-28

- Added Fastify JSON Schema validation (`apps/api/src/schemas/jsonSchemas.ts`) for all POST endpoints, replacing bare `as` casts.
- Added unified `setErrorHandler` distinguishing Fastify validation, Zod, and unexpected errors with consistent `{ error, code, details }` shape.
- Expanded API integration tests from 3 to 17 cases covering all endpoints, happy paths, and validation error paths.
- Enhanced mock provider with Jaccard-based material ranking, context-aware gap strategy selection, duration scaling, and phase-specific script generation.
- Added retry with exponential backoff and configurable timeout to OpenAI-compatible provider.
- Added `generatePlanStream` async generator to provider interface with SSE endpoint (`POST /api/generate/stream`).
- Added file upload endpoints (`POST /api/upload`, `POST /api/upload/batch`) with MIME type validation via `@fastify/multipart`.
- Added FFmpeg video analysis module (`apps/api/src/analysis/`): ffprobe metadata, scene detection, keyframe extraction.
- Enhanced `POST /api/analyze-sample` to accept `uploadedFileName` and run real video analysis before delegating to the provider.
- Added optional `filePath` to `MaterialAssetSchema`; upload routes now return file paths.
- Created `packages/renderer` with Remotion timeline compositions and `renderTimeline()` SSR function.
- Added `POST /api/render/stream` SSE endpoint for video rendering (P1 — interface reserved, full rendering pending issue #8).
- Updated CI to install ffmpeg and build the renderer package.

## 2026-05-28 (continued)

- Added cross-platform agent constraints for Node, CLI, script, upload, and media-processing work across Windows, macOS, and Linux CI.
- Updated the root typecheck script to build `@bod/shared` before checking dependent apps in clean CI environments.
- Added version-differentiated script generation in mock provider: three style templates (balanced/fast/emotional) keyed by `versionLabel` and `pacing`, with `versionLabel` taking priority over `pacing` when both are specified.
- Added `subtitleDensity`-driven packaging filtering: `high` ensures subtitle items present, `low` strips subtitle keywords.
- Added `POST /api/generate/adjust` endpoint with five adjustment dimensions (hookStyle, endingExpression, packagingStyle, pacing, sellingPointOrder).
- Extended `AiProvider` interface with optional `adjustPlan()`; implemented in both mock and OpenAI-compatible providers.
- Added `AdjustPlanInput`, `Adjustments` types and `adjustBodySchema` Fastify JSON Schema.

## 2026-05-28 (continued — material analysis)

- Added audio analysis (`audioAnalysis.ts`): silence detection via `ffmpeg silencedetect`, audio stream presence check, energy segment estimation.
- Added shot classification (`shotClassification.ts`): classifies scenes into fast_cut/close_up/medium/wide_static/motion based on duration and motion score.
- Added highlight scoring (`highlightDetection.ts`): scores scenes 0-1 using motion intensity, audio presence, visual variety, and position bonus; integrates audio analysis data when available.
- Added segment recommendation (`segmentRecommendation.ts`): maps scenes to suitable slot phases (hook/setup/development/proof/transition/cta) with reasoned explanations; sorts hook candidates first.
- Extended `AnalyzeSampleInput` with `audio`, `shotClassifications`, `highlights`, `recommendations` fields.
- Updated `analyzeVideo()` to run full analysis pipeline (ffprobe + scene detection + audio + classification + highlights + recommendations).
- Mock provider `pickStructure()` enriches `explainabilityNotes` with real analysis data (shot counts, audio info, highlights, recommendations).
- Analysis tests +12 (silence, classification, highlights, recommendations).

## 2026-05-28 (editor workbench boundaries)

- Refactored `apps/web/src/App.tsx` into stable editor workbench boundaries.
- Extracted helper functions to `apps/web/src/utils/helpers.ts`.
- Created components: `LeftRail`, `StructurePanel`, `GapPanel`, `TimelinePanel`, `MappingPanel`, `MaterialPool`, `InspectorShell`, `LayoutShell`.
- `App.tsx` now acts as composition entry point, delegating UI to child components.
- Preserved existing user-visible behavior and demo flow.
- Preserved API client independence in `apps/web/src/api/client.ts`.
- No changes to shared schema or backend.
- No implementation of upload, streaming generation, adjustment controls, or rendering UI.
- Updated `record.md` to reflect structural changes.

## 2026-05-29 (upload and sample analysis flow)

- Added typed API client wrappers in `apps/web/src/api/client.ts`: `uploadFile`, `uploadFiles`, `analyzeSample`.
- Defined web-local `UploadAssetResponse` and `UploadBatchResponse` types extending `MaterialAsset` with `storedAs`, `sizeBytes`, `mimeType`.
- Added `activeStructure` and `activeMaterials` state to `App.tsx`, overriding demo data when upload/analysis succeeds.
- Sample video upload triggers `POST /api/upload` then `POST /api/analyze-sample`; structure panel updates on success.
- Material multi-file upload triggers `POST /api/upload/batch`; successful assets merge into material pool.
- All upload/analysis failures fall back silently to demo case with neutral status messages.
- Template switch resets `activeStructure`, `activeMaterials`, and `generatedTimeline` to demo defaults.
- Updated `LeftRail` to accept `onSampleUpload` callback and wire file input.
- Updated `MaterialPool` with hidden multi-file input and upload button.
- Added `.icon-button` and `.hidden-input` CSS classes.
- Tests: upload entry exists, mock upload success adds assets, mock analyze success updates structure, fallback on upload/analyze failure, template switch resets state.
- No changes to shared schema or backend.

## 2026-05-29 (streaming generation workflow)

- Added `generateTimelineStream` to `apps/web/src/api/client.ts` for SSE streaming from `/api/generate/stream`.
- Added `StreamChunk` and `StreamHandlers` types for typed SSE parsing.
- Updated `handleGenerate` in `App.tsx` with streaming-first fallback chain: stream → /api/generate → demo timeline.
- Streaming chunks update status: "正在识别素材缺口" (gapReport), "正在生成分镜" (scene), "时间线已准备" (done).
- Stream error or network failure falls back silently to non-streaming endpoint.
- Both endpoints failing falls back to demo timeline with neutral "时间线已准备" status.
- Tests: 14 cases covering stream success, fallback to /api/generate, fallback to demo, request uses current state.
- No changes to shared schema or backend.

## 2026-05-29 (editor timeline visualization)

- Added `selectedSceneId` state to `App.tsx` with auto-select first scene on timeline change.
- Enhanced `TimelinePanel` with click-to-select scene cards, gap badges, and slot badges.
- Enhanced `MappingPanel` with table layout showing source slot roles, scene titles, and gap status.
- Updated `InspectorShell` to display selected scene details: title, time, script, visual direction, source slots, gap status, packaging tags.
- Added CSS styles for selected state, gap badges, slot badges, mapping table, and inspector panel.
- Timeline scenes are clickable with keyboard support (Enter/Space).
- Mapping rows are clickable to select corresponding scene.
- All selection state synchronized across timeline, mapping, and inspector.
- Tests: 19 cases covering scene rendering, selection, mapping headers, gap badges, inspector details.
- No changes to shared schema or backend.

## 2026-05-29 (scene inspector and adjustments)

- Added `adjustTimeline` to `apps/web/src/api/client.ts` calling `POST /api/generate/adjust` with structure, brief, materials, options, and adjustments.
- Defined web-local `Adjustments`, `AdjustInput`, `AdjustResponse` types.
- Enhanced `InspectorShell` with adjustment controls: pacing (slow/balanced/fast), packaging style, ending expression.
- Added `onAdjust` and `isAdjusting` props to `InspectorShell`; controls hidden when `onAdjust` not provided.
- Added `handleAdjust` to `App.tsx` with adjust-first flow: success updates timeline with "时间线已调整" status; failure preserves previous timeline with "已保留当前时间线".
- Added CSS styles for adjustment controls: `.adjust-controls`, `.adjust-chip`, `.adjust-action`.
- Tests: 23 cases covering scene selection inspector update, adjust controls rendering, adjust API call with expected fields, adjust success/failure behavior.
- No changes to shared schema or backend.

## 2026-05-29 (demo polish and smoke coverage)

- Added 8 smoke tests covering complete demo flow: initial status, version switching, template switch status, streaming status, adjust loading state, end-to-end flow, all panels render, no overclaiming copy.
- Verified all status messages are neutral and demo-appropriate: no claims of final video rendering or complete video understanding.
- Verified responsive CSS: desktop-first grid layout, mobile stacking at 980px and 620px breakpoints, adjust controls wrap properly on narrow screens.
- Tests: 32 total covering workflow, streaming, timeline visualization, inspector adjustments, and demo smoke flows.
- No changes to shared schema or backend.

## 2026-05-30 (final demo workbench visual quality — P0)

- Complete CSS overhaul (`styles.css` ~900 lines): professional dark editor workbench with design token system, ambient radial glow backgrounds, glassmorphism panels with `backdrop-filter`, layered surfaces, and refined color palette (cool blue primary, teal secondary, warm amber tertiary).
- Redesigned `apps/web` layout as a dark professional AI video creation workbench with left ingest/control rail, compact project status header, center timeline/mapping workspace, and right inspector panel.
- Upgraded timeline scene cards with NLE-style ruler, selected state, scene index, time range, gap markers, visual direction, source slot badges, compact packaging chips, and waveform-style track backgrounds.
- Upgraded mapping panel into an explicit transfer matrix with source slot, generated scene, material count, and textual status labels such as Direct, Packaging, Copywriting, Missing, AIGC, and Reuse.
- Upgraded inspector to show selected scene title, time range, script, visual direction, source slots, material assets, gap handling, packaging tags, and integrated adjustment controls.
- Updated structure, gap, and material panels to share the dark panel system while preserving existing information and upload controls.
- Added micro-animations: hover transforms, box-shadow glow transitions, button press feedback, and smooth state changes with cubic-bezier easing.
- Added smoke tests for professional workbench landmarks, explicit mapping status labels, and inspector material/gap visibility.
- Verified: lint, typecheck, test (35 pass), test:contracts (2 pass), build — all green.
- Verified local visual QA at desktop 1440px, tablet 980px, and mobile 390px with no horizontal page overflow at 390px.
- No changes to shared schema, backend API, or renderer/export product behavior.

## 2026-06-03 (issue #26 final frontend QA and walkthrough)

- Fixed the root `dev` script so `corepack pnpm dev` starts both `@bod/api` and `@bod/web` after the shared build.
- Tightened P0 UI copy: edit flow now says review/check instead of export, and mapping labels describe a new plan rather than a new video.
- Completed English desktop labels for version buttons and inspector adjustment controls.
- Added smoke coverage for English desktop copy and no export-overclaim wording on the edit route.
- Added `docs/demo-walkthrough.md` with a 3-5 minute desktop demo route, fallback wording, and capability boundaries.
- No changes to shared schema, backend API, or renderer/export product behavior.

## 2026-06-04 (cloud deployment and CD)

- Added GitHub Actions deploy workflow for manual deployment and post-CI deployment from `main`.
- Added deployment documentation for the Ubuntu 24.04 + nginx + systemd setup on `vincentt.xyz`.
- Added reusable nginx and systemd templates under `deploy/`.
- Updated root `build` and `typecheck` ordering so `@bod/renderer` is built before `@bod/api`, matching the API package dependency graph.
- Added `@bod/api` `start` script for the production service, using `tsx src/server.ts` while CI still builds all packages.
- No changes to shared schema, frontend behavior, AI provider behavior, or P0/P1 rendering scope.

## 2026-06-04 (issue #50 — wire editable brief into generation)

- Added `userBrief` and `briefDirty` state to `WorkspaceContext`, with `updateBrief()` for controlled edits.
- `handleGenerate`, `handleAdjust`, and `regenerateScene` now send the current user brief instead of `activeDemo.brief`.
- Template switch resets brief to the new template default when not edited; preserves user edits when `briefDirty` is true (syncs `templateId` only).
- Replaced read-only `ImitatePage` brief display with controlled inputs for title, audience, goal, keyMessage, sourceText, and constraints.
- Added generation hint showing which brief title will be used (`imitate.brief.current`).
- Added i18n keys for sourceText, constraints, and current-brief hint (zh/en).
- Added 7 frontend tests covering edited brief in stream/fallback/adjust/regenerate, uploaded materials in generate, template reset, and edit preservation.
- Verified: lint, typecheck, test (123 pass), test:contracts (6 pass), build — all green.
- Schema impact: none.

## 2026-06-04 (issue #46 — reliable upload pipeline and public media URLs)

- Added `publicUrl` and `analysisStatus` optional fields to `MaterialAssetSchema` in `packages/shared/src/schemas.ts`.
- Added `AnalysisStatusSchema` (`pending | analyzing | ready | error`) and exported `AnalysisStatus` type.
- Created `apps/api/src/routes/media.ts` with `GET /media/:filename` route that serves uploaded files by UUID filename, validates UUID format to prevent path traversal, sets correct MIME types, and returns structured 400/404 errors.
- Enhanced `apps/api/src/routes/upload.ts`: added per-file size limit check (200 MB), added `publicUrl` (constructed from `PUBLIC_BASE_URL` or relative `/media/<storedAs>`), added `analysisStatus: "pending"` to all upload responses.
- Updated `UploadAssetResponse` in `apps/web/src/api/client.ts` to include `publicUrl` and `analysisStatus`.
- Registered media routes in `apps/api/src/app.ts`.
- Added `PUBLIC_BASE_URL` documentation in `.env.example`.
- Tests: +7 cases (publicUrl/analysisStatus in upload responses, media serving success, 404 for missing file, path traversal prevention, non-UUID filename rejection); +2 cases (publicUrl/analysisStatus in batch upload).
- Verified: lint, typecheck, test (147 pass), test:contracts (6 pass), build — all green.
- Schema impact: `MaterialAssetSchema` extended with two optional fields; `AnalysisStatusSchema` added. All existing fixtures validate without modification.

## 2026-06-05 (issue #51 — upload and analysis UX for sample and materials)

- Added typed sample upload states: `idle | uploading | analyzing | analyzed | failed | fallback-demo` to `WorkspaceContext`.
- Added typed material upload states: `idle | uploading | uploaded | partial-failed | failed` with per-file error tracking to `WorkspaceContext`.
- Sample upload failure now shows explicit "样例上传或分析失败" status with error details — no longer shows misleading "样例结构已准备就绪".
- Sample analyze failure now shows "正在使用演示样例兜底" — clearly labeled as demo fallback, not disguised as success.
- Material batch upload partial failure preserves successful assets and displays per-file error reasons.
- Material batch upload full failure shows "素材上传失败" with error details.
- `handleSampleUpload` and `handleMaterialUpload` now use structured `UploadError` from API client with HTTP status code parsing (400/413/415/500).
- `ParsePage` shows sample upload status badge with animated icons for uploading/analyzing states.
- `MaterialPool` enhanced: shows real file size, MIME type, tags, analysis status, image thumbnails from `publicUrl`, video badge for video assets.
- `MaterialPool` accepts `uploadErrors`, `uploadStatus`, `uploadError` props for displaying batch upload results.
- Updated `UploadAssetResponse` in `apps/web/src/api/client.ts` to include `previewUrl` (optional).
- Added `parseUploadError()` helper for structured error parsing from backend responses.
- Added 21 new i18n keys (zh/en) for upload states, error messages, and material card details.
- Updated 3 existing tests to verify honest status messaging instead of misleading "样例结构已准备就绪".
- Added 4 new tests: material batch success with file info, partial failure with error details, full failure status, preview image rendering from publicUrl.
- Verified: lint, typecheck, test (47 web + 95 api + 6 shared + 3 renderer = 151 total pass), test:contracts (6 pass), build — all green.
- Schema impact: none. All changes use existing `MaterialAssetSchema` fields (`sizeBytes`, `publicUrl`, `analysisStatus`). `previewUrl` handled via web-local `UploadAssetResponse` type.

## 2026-06-05 (issue #52 — admin settings UI for model keys and prompts)

- Added `/admin` route to `App.tsx` with `AdminPage` component.
- Added admin link (Settings icon) in top bar navigation via `AppLayout.tsx`.
- Admin page has token gate: requires `ADMIN_TOKEN` input before any API requests.
- Token stored in `sessionStorage` only; model API keys are NEVER persisted in browser.
- After unlock, calls `GET /api/admin/config` with `Authorization: Bearer <token>` header.
- Displays three provider config cards: MiMo, DeepSeek, Seedance.
- Each card shows masked key (e.g. `abcd****efgh`) and allows entering a new full key.
- Save sends only user-entered full key; masked keys are stripped before sending.
- Test connection calls `POST /api/admin/config/test-connection` per provider with loading/success/error states.
- Prompt templates section shown as disabled/pending, referencing #44 for backend prompt registry.
- Added admin API client functions: `fetchAdminConfig`, `updateMiMoConfig`, `updateDeepSeekConfig`, `updateSeedanceConfig`, `testConnection`.
- Added 30 i18n keys (zh/en) for admin page.
- Added CSS styles for admin token gate, provider cards, fields, actions, test results, prompt section.
- Added 17 admin tests: token gate (3), unlock and config display (5), save provider (3), test connection (3), prompt templates (2), security (2).
- Verified: lint, typecheck, test (64 web + 95 api + 6 shared + 3 renderer = 168 total pass), test:contracts (6 pass), build — all green.
- Schema impact: none. Admin config types are web-local, not in shared schema.

## 2026-06-09 (NextGoals execution batch)

- Added lightweight backend project persistence with JSON files under `PROJECT_DATA_DIR` or `data/projects`, keyed by validated username namespace.
- Added project routes: list, get, create, update, and delete under `/api/users/:username/projects`.
- Extended shared project schema with `ProjectRecord`, `UserProjectStore`, gap summaries, video job summaries, and project status types.
- Replaced the project library's local-only storage with a username gate (`bod-username`) and backend-first project loading/saving.
- Added project API client helpers and tests for encoded usernames, create/update, and delete.
- Connected the generation page to real video job APIs: create jobs from timeline scenes, poll status, store job summaries on the project, and expose download links for succeeded/fallback jobs.
- Added video API client helpers for create, status polling, and encoded download URLs.
- Enforced Seedance per-segment duration limit at 15 seconds in shared schema; frontend clamps scene job duration to the same limit.
- Added a curated structure experience library in `@bod/shared` with 12 human-authored cases, Zod validation, and tag/material/goal matching.
- Surfaced matched structure experience references in the plan page sidebar as local curated guidance, without claiming RAG.
- Updated tests for project persistence, project page username namespace, API client project/video helpers, video job generation UI, structure experience matching, and plan page experience display.
- Schema impact: yes. Added project persistence schemas, structure experience schemas, and Seedance duration max.
- API impact: yes. Added project persistence routes and frontend API calls; existing video job API is now consumed by the web app.

## 2026-06-09 (issue #70 + #71 — Seedance video job API & Remotion fallback)

- Completed Seedance video generation job API (#70): POST /api/video/generate, GET /api/video/jobs, GET /api/video/jobs/:id, GET /api/video/jobs/:id/download.
- Download handler now polls Seedance task status before checking readiness (prevents stale job status blocking download).
- Added standalone Remotion render endpoint: POST /api/video/render — accepts same input as Seedance generate but renders directly with Remotion, compatible with VideoGenerationJob contract.
- Added public render URL route: GET /api/renders/:filename with UUID-based path traversal protection (same pattern as media.ts).
- Wired Remotion onProgress callback to in-memory progress map; status endpoint reports real render progress for fallback jobs.
- Video tests expanded from 22 to 37: download success (Seedance + Remotion fallback), failed job handling (both providers fail), progress tracking, public render URL security (path traversal, non-UUID, missing files), standalone Remotion render endpoint.
- Verified: lint, typecheck, test (shared: 49, api: 182, web: 64, renderer: 3 = 298 total), test:contracts (49), build — all green.
- Schema impact: none. All schemas already existed in packages/shared/src/schemas.ts.

## 2026-06-10 (external reference repository analysis)

- Added `docs/external-reference-analysis.md` summarizing transferable lessons from MoneyPrinterTurbo, viral-video-analyzer, and Fashion-AI.
- Captured local reference snapshots, useful source anchors, project-fit analysis, non-goals, licensing/security cautions, and suggested implementation order.
- No application code, shared schema, API behavior, or UI behavior changed.
- Verification: documentation-only change; no test suite run.
- Schema impact: none.

## 2026-06-10 (NextGoals staged pipeline + prompt/knowledge implementation)

- Added shared schemas for knowledge cases, prompt template versions/override stores, creative question sets, storyboard drafts, material diagnosis, executable plans, and project versions.
- Extended `ProjectRecord` to persist creative questions/answers, storyboard, material diagnosis, executable plan, knowledge matches, and versions.
- Added 30 validated human-authored knowledge case JSON files plus Markdown and JSON templates under `docs/knowledge` and `packages/shared/knowledge/cases`.
- Added deterministic local knowledge retrieval and prompt-summary injection; this is curated hybrid scoring, not vector RAG.
- Upgraded the shared prompt module to a typed default prompt registry with active version metadata.
- Added Admin Prompt APIs: list/get templates, create version, activate version, and rollback, persisted to `PROMPT_DATA_DIR` or `data/prompts/prompt-overrides.json`.
- Wired MiMo and DeepSeek providers through runtime prompt override resolution while keeping default prompts as fallback.
- Added staged creative API routes: questions, storyboard, diagnosis, executable plan, and scene regeneration.
- Upgraded Admin UI from a pending prompt placeholder to editable Prompt management with version history, activation, and rollback.
- Updated the frontend generation path to prefer staged creative APIs, persist intermediate artifacts on projects, and fall back to legacy streaming/generate endpoints when needed.
- Added/updated tests for knowledge case validation, staged schemas, retrieval, prompt admin API/UI, staged creative API, and frontend staged generation.
- Verification: `lint`, `typecheck`, `test`, `test:contracts`, and `build` all pass. Build emits the existing Vite large chunk warning only.
- Schema impact: yes. Shared protocol expanded with NextGoals creative pipeline and prompt/knowledge management schemas.

## 2026-06-10 (project upload flow and project store recovery)

- Fixed project upload completion so successful sample analysis persists one `analyzed` project update containing both `referenceVideo` and `structure`, then advances to the reference analysis step.
- Reworked the web project context to keep server-first project loading, username-scoped local cache fallback, and non-stale project persistence for create/update/status/duplicate/delete operations.
- Added legacy project-store normalization in the API read path so older project JSON files with `referenceVideo.fileName` but no `uploadedAt` no longer break the whole project list.
- Added regression coverage for legacy project reads, project upload auto-advance and analyzed-state persistence, cloud project loading, username-scoped cache fallback, and no-cache read errors.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.
- Schema impact: none. Compatibility is handled in read/normalization layers while the shared project schema remains strict for new writes.

## 2026-06-10 (project store corruption and analysis hydration follow-up)

- Hardened project store reads against concatenated/trailing JSON data by recovering the newest complete store object matching the requested username.
- Serialized same-user project writes and switched temp file naming to UUIDs to avoid write races and same-millisecond temp file collisions.
- Hydrated `WorkspaceContext` from the active saved project so analysis/brief/plan pages use persisted `structure`, `brief`, `materials`, timeline, and staged artifacts when reopening a project.
- Changed upload auto-advance to navigate immediately after persisting the analyzed project; the previous short timer could be canceled by project hydration.
- Updated the mock analyzer output to surface uploaded video structural signals from ffmpeg metadata/scene/audio inputs in `sampleSummary`, rhythm, and notes while still avoiding full semantic-understanding claims.
- Added regression coverage for corrupted store recovery, concurrent project writes, saved structure hydration, and mock analyzer structural-signal output.

## 2026-06-11 (PR #79 Seedance Ark API CI and i2v follow-up)

- Investigated PR #79 CI failure: web typecheck failed because `AdminPage` read `seedance.cameraFixed` and `seedance.watermark` while the web-local `AdminSeedanceConfig` type did not include those fields.
- Kept the Ark Seedance provider on the official `POST /api/v3/contents/generations/tasks` path for `doubao-seedance-1-5-pro-251215`, with CLI-style prompt flags and optional `image_url` content for image-to-video.
- Added an Ark client regression test that verifies the request body shape is `{ model, content: [{ type: "text" }, { type: "image_url" }] }`.
- Added Admin-managed `PUBLIC_BASE_URL` persistence so uploaded `/media` files can be exposed to MiMo/Seedance without committing environment secrets.
- Updated upload/media URL helpers to prefer the persisted Public Base URL over `.env`, while still returning relative `/media/...` paths when no public base is configured.
- Extended Seedance input schema to accept trusted uploaded image paths like `/media/{uuid}.jpg|jpeg|png|webp`; the video route resolves them to absolute URLs before calling Seedance.
- Added Seedance Admin UI controls for `cameraFixed` and `watermark`, plus Public Base URL save UI and tests.
- Added regression coverage for Public Base URL persistence, upload media URL resolution, admin config API, Admin UI save behavior, and relative `/media` image-to-video inputs.
- Tightened the Seedance contract for `doubao-seedance-1-5-pro-251215`: text plus optional image input only, 4-12 second segments, and 24fps output/fallback rendering.

## 2026-06-11 (upload analysis progress and MiMo fallback hardening)

- Fixed upload/analysis progress loss when switching Chinese/English by storing workspace status as stable translation keys and removing locale changes from the project hydration effect.
- Added explicit reference-video progress state (`sampleProgress`, `currentSampleName`) and a staged upload/analyze progress card on the project upload page.
- Kept the busy upload/analyze state visible across locale toggles and added regression coverage for the project upload flow.
- Sanitized MiMo/text-analysis fallback reasons so UI no longer displays raw 400 response JSON or full Zod issue arrays.
- Strengthened the text fallback analysis prompt with the exact `ViralStructure` slot fields, phase enum, pacing object, style object, and explainability array requirements.
- Added API and prompt contract tests for readable fallback reasons and strict analyze prompt requirements.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-11 (MiMo narrative understanding follow-up)

- Verified the deployed `vincentt.xyz` runtime has MiMo, DeepSeek, Seedance, and `PUBLIC_BASE_URL` configured, and that uploaded `/media/*.mp4` files are publicly reachable.
- Smoke-tested the deployed project upload flow with `douyin.mp4`: upload, MiMo analysis, auto-navigation to analysis, and project save all returned 200.
- Found the deployed analysis still surfaced the placeholder `MiMo video understanding summary`, meaning an empty video-understanding result could be labeled as real MiMo analysis.
- Changed real MiMo video understanding to follow the official narrative-response pattern instead of forcing JSON output on the multimodal request.
- Added placeholder-summary rejection so empty/unusable MiMo descriptions fall back honestly instead of being shown as a successful real analysis.
- Added provider tests for the natural-language MiMo request body and placeholder rejection.

## 2026-06-11 (provider-name display cleanup and honest analysis wording)

- Root cause clarified: the previous path treated a 200 model response plus schema-valid fallback structure as success, even when the video-understanding summary was the placeholder `MiMo video understanding summary`.
- Replaced user-facing analysis source labels with capability wording such as real video analysis, text-assisted analysis, AI-assisted analysis, and demo fallback.
- Sanitized sample-analysis `fallbackReason` and `explainabilityNotes` so provider names and raw provider errors do not appear in persisted project analysis text.
- Removed provider names from video-understanding fallback notes and default processing notes.
- Neutralized Admin provider titles, prompt-list provider/name display, test-connection messages, video-generation badges, and generation errors while preserving internal provider keys and API contracts.
- Added regression tests for analysis page badges, API-visible analysis text, Admin provider/prompt display, and generation error display.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-11 (MiMo to DeepSeek analysis chain)

- Corrected the sample-analysis success path from `MiMo video understanding -> MiMo structure analysis` to `video understanding -> text deep analysis`.
- Extended `AnalyzeSampleInput` with optional `videoUnderstanding` so the DeepSeek-backed analyzer receives the parsed video summary, scene descriptions, rhythm pattern, style notes, and shot types.
- Updated the DeepSeek analyze prompt to treat upstream video understanding as primary semantic grounding and to avoid replacing it with a generic template.
- Grounded returned `ViralStructure.sampleSummary` and `explainabilityNotes` in the video-understanding summary so the UI surfaces parsed video content even when the structure model rewrites slots.
- Kept fallback behavior honest: if text deep analysis is unavailable or invalid, the API can fall back to video-structure output or mock output with a recorded reason.
- Added route-level coverage proving successful video understanding is passed into text deep analysis and provider-level coverage proving the prompt contains the video summary and scene descriptions.
- Local real-provider smoke was not possible because this checkout has no `.env` or runtime config with MiMo/DeepSeek keys; deploy this PR before the next cloud `douyin.mp4` verification.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-11 (workbench refinements and bugfixes)

- Fixed z-index and backdrop-filter stacking context bugs on the AI creative questions modal by wrapping `CreativeQuestionModal` inside a React `createPortal` targeting `document.body`.
- Added body-level scroll lock (`.modal-open`) when the creative questions modal is active, preventing background interaction.
- Resolved incomplete data display in the plan page sidebar: mapped all packaging array items and joined `commonGaps`/`suggestions` arrays with `、` instead of clamping to index `[0]`.
- Hardened sidebar height constraints (`max-height: calc(100vh - 180px)`) and increased list bottom padding (`20px`) to prevent visual cutoff on small viewports.
- Overhauled the timeline visual layout:
  - Dynamically calculated clip start percentage and rendered a sliding/interactive playhead bar (`.tl-playhead`) matching the selected scene.
  - Redesigned `.tl-ruler` with realistic tick marks matching major (5%) and minor (1.25%) segments using CSS linear-gradients aligned perfectly with the track layout.
  - Styled video clips with decorative filmstrip perforation holes and teal glows for audio waveforms.
  - Resolved track-specific horizontal scrollbars on V1/A1 tracks by transitioning clips to CSS flex-grow (`flex: duration 1 0%`) width distribution with `min-width: 40px` and disabling `.tl-clips` overflow-x.
- Resolved panel-heading kicker text overlaps in the plan sidebar by enforcing a flex column layout on `.panel-heading > div` with a distinct `2px` vertical gap.
- Kept successful MiMo structure analysis from being marked as a fallback when optional text deep analysis returns invalid structure JSON.
- Rebased the PR branch onto latest `origin/main` after PR #84 landed, dropping duplicate MiMo narrative commits from the branch and clearing GitHub conflict reports in `analyzeSampleRoute.ts`, `analyzeSampleRoute.test.ts`, and `record.md`.
- Simplified reference-video upload loading UI to an animated processing state without file-name, step, or percent progress detail.
- Wired AI creative-question answers into `ContentBrief` updates and immediate plan regeneration using the same patch, avoiding stale React state during generation.
- Added regressions for the MiMo/text fallback boundary, simplified upload loading state, and creative-question answer application.
- Browser QA: `/projects`, `/projects/qa-upload/upload`, and `/projects/qa-plan/plan` loaded without app console errors; upload and plan pages had no horizontal overflow.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-11 (analysis page AI grounding and Markdown UI)

- Reworked the analysis overview so Markdown sample summaries render as headings, bold text, paragraphs, and lists instead of raw `###`/`**` tokens.
- Changed the overview layout to a compact summary card plus supporting evidence grid, with scrollable long summaries and responsive one-column mobile behavior.
- Grounded analysis-page migration hints in the real `ViralStructure` slots (`role`, `beat`, `visualNeed`, `requiredAssetTypes`, and `packaging`) instead of generic replacement-template copy.
- Rebuilt MiMo structure fallback to derive slots, rhythm, style, and packaging from actual video-understanding scenes when structure JSON validation fails, rather than reusing demo fixture slots.
- Strengthened the structure-analysis prompt with scene-description JSON, strict schema constraints, and guidance against unsupported generic demo roles.
- Added regression coverage for Markdown rendering, grounded web mapping output, and video-understanding-derived fallback slots.
- Browser QA: `/projects/qa-md-analyze/analyze` rendered Markdown correctly, showed real SKYLINE/sandwich/lakeside structure content, had no horizontal overflow on desktop or 390px mobile, and logged no browser warnings/errors.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-12 (PRO-02 AI route planner and knowledge-grounded planning)

- Rewrote MiMo, DeepSeek, creative-stage, and legacy OpenAI-compatible prompts into structured Chinese sections while preserving strict schema anchors.
- Added knowledge-case matching to sample analysis so text deep analysis receives MiMo video understanding, ffmpeg metadata, and curated non-RAG reference cases.
- Added orchestrator and creative-pipeline context flow so structure, material understanding, knowledge matches, transfer planning, storyboard, diagnosis, and executable plan are derived from shared context instead of repeated independent planning.
- Upgraded creative generation routes to the PRO-01 `SceneGenerationPlan` contract with route labels, expected outputs, params, fallback routes, packaging atoms, and knowledge case references.
- Made AI planning fallbacks visible in storyboard assumptions, diagnosis impact, and executable-plan validation notes while sanitizing provider names from user-visible fallback text.
- Added API/provider tests for prompt grounding, knowledge injection, route selection, context reuse, fallback visibility, and curated knowledge-case category coverage.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-12 (PRO-03 video workflow jobs and rendering fallback)

- Added workflow-level video jobs driven by `SceneGenerationPlan`, with full-video generation, single-scene regeneration, workflow status storage, and replayable SSE event frames.
- Routed publishable scene plans through material reuse, crop/zoom, Seedance attempts, Remotion fallback, and HyperFrames metadata placeholders without pretending unavailable services succeeded.
- Returned preview/download artifact URLs from the workflow job filename only, preserving the existing safe `/api/renders/job-<uuid>.mp4` download boundary.
- Reserved a renderer-side HyperFrames interface via `createHyperFramesRenderPlan` while keeping Remotion as the honest fallback renderer until HTML rendering is implemented.
- Added API/renderer tests for missing or insufficient assets, unconfigured AI video generation, Seedance failure fallback, Remotion success, invalid scene regeneration, single-scene redo, safe artifact URLs, SSE progress events, and the HyperFrames reserved interface.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-12 (PRO-04 workbench UI and workflow generation)

- Wired the web generation page to the workflow video-job API so full timelines submit `SceneGenerationPlan` batches and surface workflow preview/download artifacts.
- Mapped internal generation routes to user-facing Chinese labels and kept failed/fallback states honest without showing provider or schema names.
- Added route-aware scene-plan creation in the UI, including duration clamping and fallback route hints for unsupported AI video paths.
- Added manual scene route editing on the plan page, allowing local route changes without regenerating the whole plan.
- Added regression coverage for workflow API client calls, full-video generation status, fallback/download visibility, failure messaging, route duration clamping, and manual plan route edits.
- Browser QA note: the in-app Browser plugin rejected `http://localhost:5173` due to local network policy, so rendered-browser verification could not be completed in this environment.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-12 (PRO-05 integration QA closeout)

- Added `docs/pro-integration-qa.md` with the PRO-01 through PRO-05 merge baseline, smoke-flow evidence mapped to automated tests, provider-smoke boundary, browser-QA limitation, old issue migration recommendations, and remaining risks.
- Refreshed `docs/demo-walkthrough.md` to use the current `/projects` workbench flow instead of the legacy `/parse` -> `/imitate` -> `/edit` demo route.
- Updated capability/demo docs so they no longer say video output is entirely absent; the documented boundary is now demo workflow artifacts only, not production-grade autonomous video rendering.
- Verified local provider smoke prerequisites without printing secrets: MiMo, DeepSeek, Seedance, OpenAI-compatible API keys, and `PUBLIC_BASE_URL` were not present, so real-provider smoke was not run from this checkout.
- Browser QA remained blocked by the in-app Browser policy for `http://localhost:5173`; no alternate browser workaround was attempted.
- Stabilized admin connection tests by resetting runtime config before offline connection-shape checks, preventing prior dummy API-key tests from triggering real network probes.
- Verified: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build` all pass. Build emits the existing Vite large chunk warning only.

## 2026-06-14 (project-flow AI orchestration review fixes)

- Fixed the newer `/projects/:id/brief -> plan -> diagnosis` flow so submitting the content brief runs the staged creative pipeline and persists the returned storyboard, material diagnosis, executable plan, timeline, and knowledge matches before navigation.
- Added a guard on the plan page so direct navigation to plan/diagnosis still runs the generation pipeline when the staged artifacts are missing instead of deriving diagnosis from demo timeline state.
- Routed `/api/creative/brief-completion` through DeepSeek when configured, with `ContentBriefSchema` validation and deterministic fallback when model output or provider calls fail.
- De-duplicated reference-analysis highlight cards against the primary sample summary and expanded the analysis layout so long AI text is no longer hidden in a small scroll box.
- Made recommended-material cards show matched imported asset labels when available instead of only showing structure-derived needs.
- Made workflow video-job status honest when Seedance task creation succeeds but stitching is unavailable: the returned preview is marked as a Remotion fallback and the Seedance task id is retained as metadata.
- Improved Remotion fallback scenes from black text screens to visible card-style render backgrounds with CJK-friendly wrapping.
- Verification intentionally limited to static diff review and `git diff --check` because this task explicitly requested no testing.

## 2026-06-14 (canonical creative run orchestration)

- Added a shared `CreativeRun` contract and expanded `AiPipelineRun` stage metadata so reference analysis, brief completion, material understanding, transfer planning, storyboard, diagnosis, executable plan, video task, and preview render stages can report provider, input hash, status, output, error, and fallback provenance.
- Updated `/api/creative/pipeline` to return one canonical run with validated storyboard, material diagnosis, executable plan, and explicit deterministic fallback metadata when DeepSeek is unavailable or invalid.
- Migrated the workbench generation path to consume the canonical creative pipeline instead of hidden storyboard/diagnosis/timeline fallback chains, and persisted/displayed `creativeRun` provenance in project state.
- Kept Seedance task creation separate from Remotion preview output so successful AI task submission no longer marks the final video complete when clip stitching is unavailable.
- Verification passed: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm test:contracts`, and `corepack pnpm build`. Build still emits the existing Vite large chunk warning.

## 2026-06-16 (AI orchestration robustness + render quality)

- Root cause addressed: every AI stage emitted one large object then `Zod.parse`d it whole, so any single invalid field silently discarded the entire model response and degraded to deterministic/demo output even with keys bound.
- Added `apps/api/src/providers/coerceModelOutput.ts`, a repair-and-coerce layer that normalizes raw LLM JSON (enum normalization, id/min-length padding from context, array shape, dropping unknown asset/slot ids) before validation. It repairs imperfect output but throws on empty output so the honest deterministic planner still runs.
- Wired coercion into DeepSeek `understandMaterials`, `planTransfer`, text `analyzeSample` (ViralStructure), and `/api/creative/brief-completion`, so real model output now survives instead of being thrown away — fixing brief auto-completion and the storyboard/diagnosis/plan stages reverting to simulated data.
- Hardened `mimoStructureFallback` so sparse video understanding yields phase-distinct slots instead of repeating the overall summary in every slot; loosened analysis-mapper truncation and filtered provenance/meta notes out of "Key Points" so the analysis panels no longer echo one truncated string.
- Renderer: gated frame capture on `document.fonts.ready` + explicit `document.fonts.load` of the bundled Noto Sans SC weights (eliminates CJK tofu/garbled text), aligned the composition fps with the render fps via `calculateMetadata` + `useVideoConfig`, and redesigned the three scene cards into bright, high-contrast, legible layouts (was near-black backgrounds).
- Brief page no longer presents demo fixtures as the user's matched assets; recommendations match only real uploads and show an explicit example-data notice; added `usedDemoStructure`/`usedDemoMaterials` to `WorkspaceContext`.
- Added `apps/api/tests/coerceModelOutput.test.ts` (8 cases). Verification passed: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test` (shared 74, api 279, web 102, renderer 5), `corepack pnpm test:contracts` (61), and `corepack pnpm build` (existing Vite chunk warning only).
# 2026-10-11 Engineering upgrade (issue #105)

## Stage 1: request reliability

- Unified OpenAI-compatible transport with the shared retry client; added jitter, Retry-After, caller cancellation, response-body and idle deadlines, and a total retry budget.
- Added bounded local request idempotency with payload conflict detection and frontend workflow keys; joined in-flight Seedance clip generation and included provider configuration in cache identity.
- Reproduced all five transport failures and concurrent duplicate creation before implementing fixes.
- Verification: 23 selected API tests, 17 web client/generation tests, and API typecheck passed. Local deduplication does not guarantee upstream exactly-once billing.

## Stage 2: observability

- Added Prometheus-compatible operation counters/duration histograms, provider token usage, retry and fallback counters with bounded labels.
- Enabled structured redacted API logs and request IDs; measured current creative-pipeline operations and recorded their actual start/completion timestamps.
- Verification: 41 selected API tests and API typecheck passed. Metrics do not include prompts, user IDs or job IDs as labels.

## Stage 3: bounded capacity

- Added configurable bounded IO, workflow and render queues with 503 admission control and close-time rejection of waiting work.
- Workflows remain queued until workers start; all API Remotion entry points share the render pool and renderer frame concurrency is bounded.
- Joined concurrent bundle/module initialization. Concurrent renderer tests exposed a dynamic-import mock race; shared initialization promises resolve it.
- Verification: 20 selected API tests, 4 renderer tests, and API typecheck passed.

## Stage 4: canonical creative streaming

- Added shared Zod NDJSON/SSE events and creative-result contracts; validated provisional scene references/timing and final scene consistency.
- Real DeepSeek/OpenAI-compatible planning emits scenes incrementally; current workbench uses the canonical creative SSE endpoint and displays provisional scenes until validated artifacts arrive.
- Added cancellation-aware provider context, heartbeat/backpressure handling and frontend idle/total limits; no automatic duplicate generation on failed streams.
- Verification: incremental parser and canonical offline SSE tests passed; 66 selected web tests passed. Real-provider streaming remains dependent on gateway NDJSON quality.

## Stage 5: autonomous job lifecycle

- Legacy Seedance jobs now poll autonomously with deadlines and close-time timer cleanup; conflicting responses cannot move either job type out of a terminal state.
- Workflow events now replay retained events and subscribe to live updates; subscriber count and retained history are bounded.
- Verification: 56 API lifecycle/workflow/video tests and API typecheck passed. Provider webhook support is not assumed.

## Stage 6: bounded context and continuity

- Added deterministic distributed text sampling within a serialized character budget; identifiers, constraints and confirmed answer values are protected. Impossible budgets fail explicitly.
- Shared planning memory reuses persisted executable plans and creative answers; both JSON and SSE requests carry it to model prompts. Failed streams clear provisional timelines.
- Verification: 7 API context/pipeline tests and API/web typechecks passed. Character budgets are conservative input controls, not exact tokenizer estimates or semantic LLM summaries.

## Stage 7: experimental single-agent tools

- Added default-disabled `/api/agent/run`, validated shared decisions/observations/traces and four-round/90-second budgets. Actual model decisions receive previous tool observations.
- Tools provide uploaded-video metadata, curated case ranking and existing Seedance job submission. Generation requires an explicit request flag; upload filenames and tool arguments are constrained.
- Verification: 16 API stage tests and API typecheck passed. This is a single model tool loop, not multi-agent orchestration or vector RAG.

## Stage 8: demo owner partition and media access

- Added normalized owner identity to jobs; routes filter job lists, events and downloads. Named project routes require matching request identity; anonymous jobs remain in the demo partition.
- Persisted media ownership alongside UUID files; browser/provider access uses signed URLs. New model/analysis requests validate local material ownership. Clip deduplication is owner-scoped and private media responses disable shared caching.
- Frontend requests carry URI-encoded usernames, supporting Chinese usernames without invalid HTTP header bytes.
- Verification: 67 selected API tests, 22 web tests and API/web typechecks passed. Caller-supplied identity is demo partitioning, not authentication; production requires JWT/session validation.

## Stage 9: storage boundaries and production design

- Replaced job Maps with LocalStore/InMemoryStore and revision CAS; project routes consume ProjectStore through the existing JSON adapter. Stale revision and delete/recreate competition are tested.
- Documented Redis/PG choices, asynchronous repository migration, atomic transitions, leases/outbox/partitioning, shared media, signed URLs, restart limits and production authentication. No Redis/Kafka/DB dependencies or pretend adapters.
- Updated product scope to reflect existing P1 rendering implementation with runtime limitations.
- Verification: 25 selected API tests and API typecheck passed.

## Final integration verification

- Independent code review found IO/admission bypasses, streaming prompt override compatibility and cancellation boundaries; fixed them and added regression coverage.
- Live localhost HTTP tests verify provider SSE chunk handling and canonical workbench scenes arriving before the final model timeline. Stream DONE releases the IO permit; activated admin prompts remain applied.
- Queue cancellation, saturated route admission, nested Agent submission cancellation, active Remotion cancellation and signed-image contracts are covered. Logs correlate request/run/job IDs, IO/render gauges expose capacity, and legacy polling joins concurrent requests.
- Final required commands passed: lint, typecheck, test, test:contracts and build. Full suites: shared 81, API 323, web 104, renderer 7 (515 total). Contract-only suite: 64 (already included in shared tests).
- Build reports a non-blocking frontend chunk-size warning (~564 kB minified). Real paid providers and production media quality were not exercised; no Redis/DB or unverified webhook implementation was added.
- Published `feat/issue-105-workbench-engineering` and opened draft PR #106: https://github.com/Vincent-Ctrl-18/ByteDanceOneDragon/pull/106. Native Git transport could not reach the configured local proxy or GitHub; Git Data API preserved and verified original tree/commit hashes before publishing the ref. Existing unrelated instruction-file deletion remains uncommitted.

## Ten-item re-audit and fresh verification

- Rechecked implementation paths and tests against each recommendation. Clarified that #3/#4/#5/#6/#9 provide single-process capabilities; #1 is experimental, #8 is demo partitioning, #2 is sampling plus existing project continuity, and #7/#10 are storage interfaces and migration documentation. No semantic summarizer, standalone long-term memory, Redis adapter/env switch, database, production authentication or provider webhook is claimed.
- Added two live localhost HTTP Agent tests that exercise the configured model transport, actual curated search and existing video submission route, observation feedback, explicit generation opt-in and job owner preservation. Seedance uses a local test provider; this does not exercise paid services. Raw model decision fields are compared through the shared trace schema.
- Added three transport tests for exponential full-jitter timing, HTTP-date Retry-After with total-budget rejection, and idle deadline reset across chunks. The focused transport/Agent suite passes all 10 tests.
- Fresh required checks passed after these additions: lint, typecheck, test, test:contracts and build. Shared 81 + API 328 + web 104 + renderer 7 = 520 tests; the separate 64 contract tests are included in the shared total. These totals include pre-existing tests; this audit adds five cases.
- Build still reports the non-blocking 563.92 kB frontend chunk warning. Checks ran locally on Windows; macOS/Linux and paid-provider availability/media quality were not independently revalidated.

## Durable workflow optimization — 2026-10-12

- User authorizes continued local implementation and explicitly prohibits further GitHub issues/PR updates/pushes. Work stays in the existing checkout; the unrelated instruction-file deletion remains untouched. No commits or remote writes in this batch.
- Phase 1: queue wait histograms and running/waiting gauges; 18 focused queue/observability tests pass.
- Phase 2: shared Zod events/checkpoints/records, atomic Redis owner token bucket/capacity/idempotency/outbox, CAS and terminal retention, deterministic BullMQ publication. Six initial repository/outbox/checkpoint tests pass against real Redis. A Lua cjson empty-array corruption was reproduced and corrected by storing validated raw JSON behind CAS.
- Phase 3: canonical workflow Redis API returns 202, queries persisted state and replays SSE IDs; independent BullMQ worker reuses the renderer pipeline. Saved provider task IDs resume polling; incomplete submissions explicitly fail and paid create transport retries are disabled. Actual lock checks fence expired attempts; per-attempt UUID artifacts prevent stale file overwrite. Memory workflows remain green.
- Phase 4: actual subprocess kills verify API restart idempotency, saved-task recovery, ambiguous-create stop, and repeated stalled failure reconciliation. Multi-worker tests prove global concurrency two and bounded retries with capacity release. Four crash tests and durable integration suites pass on Windows with WSL Redis 7.0.15.
- Synthetic localhost HTTP load (Node v24.13.0, independent worker, 200ms simulated execution, concurrency two): burst100 accepts/completes100, peak backlog100, admission p95 128.94ms/completion p95 10492ms; sustained40 at 40ms intervals completes40 with peak backlog28; capacity20 burst60 accepts20/rejects40 with503; duplicate50 creates/completes one task; burst2 rate test accepts2/rejects8 with429. Every accepted unique job completes, maximum execution is two. Raw responses/timing/backlog/RSS evidence is ignored `apps/api/output/workflow-load.json`; no paid calls or genuine video quality claim.
- Added Redis AOF compose configuration, worker/load scripts, optional worker metrics endpoint, and `docs/workflow-reliability.md` startup/recovery/interview mappings. Docker startup was not exercised: local Docker daemon is unavailable; tests use WSL Redis.
- Ruling: canonical workflows alone gain a dedicated asynchronous Redis repository; project JSON, legacy job routes and planning stay in their existing stores. This avoids an unrelated storage rewrite; cost is explicit mixed durability across endpoints.
- Ruling: each durable rendering attempt uses a unique artifact UUID and terminal CAS publishes its URL. This avoids stale output overwrites; cost is potential orphaned files requiring cleanup.
- Test timeout ruling: the global-worker test passes alone in ~1.25s but exceeded Vitest's default 5s during concurrent full-suite/build load. Set its enclosing timeout to 15s while retaining its 10s completion deadline; subsequent 343-test API suite passes.
- Fresh checks after implementation/formatting: lint, full typecheck, 343 API tests with Redis enabled, 64 contract tests and build pass. Build retains the existing frontend chunk-size warning (564.43 kB). Remaining package tests and independent review are recorded below when complete.
- Independent review found a terminal SSE race (separate event/status reads could omit the final event) and failure classification after a crash between repository failure and BullMQ completion. Both reproduced with failing tests, fixed, and verified GREEN: event delivery/terminal decision share one record snapshot; persisted failed jobs throw UnrecoverableError on queue replay. No remaining Critical/Important findings or deferred minor findings.
- Final fresh required checks pass: lint, typecheck, test (shared81 + API345 + web104 + renderer7 = 537), test:contracts64 (included in shared), and build. TEST_REDIS_URL remained enabled; no durable suites were skipped in the full run. New tests since the prior 520 baseline: 17. Formatting check passes for the added workflow sources/tests, tools and compose configuration; final existing-source formatting changes were whitespace-only and followed by lint.
- Windows subprocess execution, Node path/URL conversion and BullMQ/Redis leases were exercised; native macOS/Linux application test runs remain unperformed. The application does not claim full paid-provider/render throughput, cross-host storage, production authentication or supplier exactly-once billing. Local delivery only; existing GitHub state is unchanged.

## Agent 评测与开发任务书 — 2026-12-02

- 确认案例目录有 30 个正式案例和 1 个模板。更新 Agent 任务书，将人工标注、计分口径、留出法、检索隔离和规则基线设为第 0 阶段，优先留出 6 个合格样本。文档同时规定授权、确定性回退、只读恢复和付费检查点的验收条件。本次交付为文档，标注、拆分清单和评测结果仍由第 0、4 阶段产出。

- 第 0 阶段实现评分器、规则基线命令和留出来源隔离。新增共享评测契约，不更改现有 HTTP 契约。使用已有 demo 素材构造 6 个缺口与 1 个覆盖对照，人工复核前标为草案。基线均分 0.40，类型命中 4/6，复用匹配 2/4。审阅材料在 `docs/agent-evaluation-review.md`。现有 Agent 与评测共 12 项测试、64 项共享契约测试、lint 和 API 类型检查通过。
- 全量类型检查和构建通过，构建仍有前端分包大小提示。默认全量测试通过 530 项，跳过的 13 项 Redis 测试在本地 Redis 启动后通过补跑验证，共覆盖 543 项不同测试。已补齐六个留出题面草案，阶段 0 仍待人工复核开发集标注及留出题面并单独记录留出答案。当前分数用于复核草案。

## Agent 第 1 阶段：带证据的决策闭环 — 2026-12-03

- 共享契约升级（`packages/shared/src/agent.ts`）：新增工具能力分级 `AgentToolCapabilitySchema`（`read-only`/`idempotent`/`side-effect-cost`）、证据引用 `AgentEvidenceSchema`（observationId/field/value）、只读工具 `list_candidate_materials`、结构化终态 `gapDecision`；每条决策（tool/finish）现在必须携带 `reason` 与 `evidence`，轨迹 `AgentTraceSchema` 增加执行引擎分配的 `observationId`，结果状态收敛为 `completed`/`fallback` 并新增 `fallbackReason`。新增解析后输入形态 `AgentParsedInput`。
- API 新增工具注册表 `services/agentToolRegistry.ts`：按工具声明能力与重放条件，`call_seedance` 为 `side-effect-cost`，执行器在授权与预算闸门之后才触达供应商提交。
- API 新增证据校验器 `services/agentVerifier.ts`：校验 evidence 的 observationId 可定位、field 可解析、值一致，并校验 gap 决策被可信候选集与授权支持（reuse 素材须在候选且类型符合；paid-generation 须授权且预算充足）。
- API 新增付费禁用确定性回退 `services/agentFallback.ts`：模型输出不可解析、证据/决策校验失败或预算耗尽时走该路径，永不发起付费生成。
- 升级 `services/agent.ts`（`runAgent`）：分配 observationId、在 finish 与 tool 决策上校验证据、校验 gapDecision 支持、按能力闸门拦截付费工具，四类失败统一走 `fallback` 并记录原因。
- 升级 `routes/agent.ts`：接入注册表执行器与规则回退，扩展请求体接受 `maxPaidCalls`/`scene`/`candidateMaterials`，提示词声明 evidence 与 gapDecision 格式。
- 测试：更新 `agent.test.ts`（无授权付费执行=0、非法工具参数回退、预算耗尽、证据缺失/值不符、gapDecision 越界/越权、确定性回退），新增 HTTP 端到端 gap 决策用例，扩展 `contracts.test.ts` 覆盖证据/能力分级/gapDecision。Schema 变更：是（agent 决策/轨迹/结果契约）。
- 验证：`lint`、`typecheck`、`test`（shared 83 / api 345 / web 104 / renderer 7）、`test:contracts`（66）、`build` 全绿；构建仅保留既有前端分包大小提示。无前端、无 git 远端改动。

## Agent 第 2 阶段：只读崩溃恢复 — 2026-12-03

- 共享契约新增 `packages/shared/src/agentRun.ts`：`AgentRunRecordSchema`（runId/owner/version/token/lease/status/round/input/observations/result）、`AgentRunStatusSchema`（queued/running/completed/fallback/failed）、`AgentRunResultSchema`。`packages/shared/src/index.ts` 已导出。
- API 新增 `apps/api/src/agent/`：`config.ts`（`AGENT_BACKEND`/`AGENT_REDIS_PREFIX`/并发/租约/重试配置）、`repository.ts`（接口）、`redisRepository.ts`（`RedisAgentRunRepository`，Lua CAS + 租约 fencing，submit/read/get/claim/observe/finish/failUnleased）、`queue.ts`（`DurableAgentQueue`，outbox→BullMQ "agent" 投递）、`runtime.ts`（`executeAgentRun` 可恢复循环，每完成一次只读观察落一次检查点，按工具契约安全重放）、`worker.ts`（`startAgentWorker`，BullMQ worker + 租约 watchdog + 保守 reconcile）。
- 抽取 `services/agentDecide.ts`：路由（同步实验接口）与 agent worker（持久恢复）共用同一套 DeepSeek 提示词与传输，保证两条路径决策口径一致。
- 路由 `routes/agent.ts` 新增 `/api/agent/runs`（POST 202 + GET），`AGENT_BACKEND=redis` 下走持久队列，否则 501；原 `/api/agent/run` 同步内存路径保持不变。`worker.ts` 入口现在按 `WORKFLOW_BACKEND`/`AGENT_BACKEND` 独立启动视频与 agent worker。
- 付费副作用工具（`call_seedance`）在第 2 阶段不进入持久恢复路径，`executeAgentRun` 以 `paid-tool-not-durable-in-read-only-recovery` 明确回退（第 3 阶段补持久动作幂等）。
- 测试：`agentRunRepository.test.ts`（5 项，CAS/租约 fencing/过期租约拒绝/迟到写拒绝/reconcile 仅在租约失效时接管），`agentRunRecovery.test.ts`（2 项真实子进程：保存只读观察后 SIGKILL → 替代 worker 从检查点续跑，预算跨重启累计为 4 轮 → fallback budget-exhausted）。Schema 变更：是（新增 AgentRun 持久契约）。
- 验证：`lint`、`typecheck`、`test`（shared 83 / api 364 / web 104 / renderer 7，API 含 Redis 全量）、`test:contracts`（66）、`build` 全绿；构建仅保留既有前端分包大小提示。无前端、无 git 远端改动。

## Agent 第 3 阶段：付费动作幂等 — 2026-12-03

- 共享契约 `AgentRunRecordSchema` 新增 `paidActions: record(actionId → ProviderCheckpoint)`，复用 `ProviderCheckpointSchema`（`submitting`/`submitted`）。
- `agent/redisRepository.ts` 新增 `savePaidAction`（CAS + 租约 fencing，`paid` 动作走 token+lease 校验分支）。
- `agent/runtime.ts`：付费副作用工具在授权与预算闸门后放行执行；捕获 `AmbiguousSubmissionError` → 明确回退 `needs-reconciliation`，不自动重提或付费回退。未授权→`unauthorized-paid-tool`，预算耗尽→`paid-budget-exhausted`。
- `agent/worker.ts`：接入 `SeedanceProvider`，用 `checkpointedSeedance`（复用视频工作流的 `submitting/submitted` 回执）做持久付费提交——提交前原子写 `submitting`、返回后写 `submitted(taskId)`，禁用付费创建自动重试；`submitVideo` 以 `paid:<sceneId|runId>` 为稳定 actionId。`worker.ts` 入口为 agent worker 传入 `resolveSeedanceProvider()`。
- 恢复边界 ADR 落盘 `docs/exactly-once-boundary.md`：at-least-once 投递、持久回执、恢复规则、租约 fencing、计费边界（非供应商 exactly-once，结果不明需人工核对）。
- 测试：`agentRunRuntime.test.ts`（3 项：授权付费执行、未授权拦截、ambiguous→needs-reconciliation），`agentRunPaidRecovery.test.ts`（2 项真实子进程，覆盖保存 task ID 前后两窗口，`creates=1` 不重复下单；ambiguous→fallback needs-reconciliation，checkpoint→completed 且 poll 一次）。Schema 变更：是（AgentRun 记录新增 paidActions）。
- 验证：`lint`、`typecheck`、`test`（shared 83 / api 369 / web 104 / renderer 7，API 含 Redis 全量）、`test:contracts`（66）、`build` 全绿；构建仅保留既有前端分包大小提示。无前端、无 git 远端改动。

## Agent 第 4 阶段：最终对比与消融 — 2026-12-03

- 新增评测 harness `apps/api/src/tools/agentCompareEval.ts`（`ruleDecision`/`runAgentCandidate`/`compareRuleVsAgent`/`mockRuleDecide`）与 CLI `runAgentCompare.ts`，注册脚本 `eval:agent:compare`：对任意 gap 案例集跑规则基线 vs agent 候选，按样本×重复次数产出 mean±std、关键指标与门槛决策。
- 开发集自检通过：复现规则基线缺口均分 0.40（与第 0 阶段一致），mock agent 候选 0.45，阈值 0.15 未达 → 维持规则方案。mock 仅用于验证打分/汇总管线，非真实模型。
- 最终报告 `docs/agent-evaluation-final.md`：冻结评分器/规则基线版本/上线门槛（+0.15）/采样配置（3 次、temperature=0.2）；明确留出集评测**未执行**，两个阻塞项——金标准标注待人工复核、未配置 DeepSeek。结论：维持主流程规则方案，Agent 作为实验能力保留，不宣称取代规则方案。
- 无 schema 变更（harness 复用既有 `GapEvaluationCaseSchema`/`evaluateGap`）；无前端、无 git 远端改动。校验同第 3 阶段全绿。

2026-12-03 后续验收：六题经用户确认，已在 DeepSeek 上完成 18 次真实规划评测。规则与 Agent 的结构化分分别为 0.450、0.372，按呈现要求复核后分别为 0.333、0.056，保留规则主流程。逐次原始回包、成本用量、复核理由见 `docs/evaluations/2026-12-03T10-30-36.515Z/review.md`。

## 高并发：规划链路持久化（第 1 批）— 2026-12-03

- 共享契约新增 `packages/shared/src/planningRun.ts`：`PlanningRunRecordSchema`（runId/ownerId/version/token/lease/status/input/events/sequence/result/idempotencyKey）、`PlanningRunStatusSchema`（queued/running/succeeded/fallback/failed）、`PlanningRunInputSchema`。复用 `CreativeRunSchema`/`CreativeStreamEventSchema`/`CreativePipelineResultSchema`。
- API 新增 `apps/api/src/planning/`：`config.ts`（`PLANNING_BACKEND`/前缀/容量/限流/并发/租约/重试）、`repository.ts`（接口）、`redisRepository.ts`（`RedisPlanningRunRepository`：admit 脚本做容量/owner 令牌桶限流/幂等 + mutate 脚本做 CAS/租约 fencing/事件，复用视频工作流 outbox/CAS/租约模式）、`queue.ts`（`DurablePlanningQueue`，outbox→BullMQ "planning"）、`runtime.ts`（`executePlanningRun`，跑 canonical 管道并落事件/结果/终态）、`worker.ts`（`startPlanningWorker`，BullMQ worker + 租约 watchdog + 保守 reconcile）、`events.ts`（SSE 事件重放）。
- 路由 `routes/creative.ts` 新增 `POST /api/creative/pipeline/async`（202 + runId，支持 Idempotency-Key）、`GET /api/creative/runs/:id`、`GET /api/creative/runs/:id/events`（SSE，Last-Event-ID 重连）；原同步 `/api/creative/pipeline` 与 `/api/creative/pipeline/stream` 保持不变。`worker.ts` 入口按 `PLANNING_BACKEND` 启规划 worker；`observability.ts` 队列指标池新增 `durable-planning`。
- 测试：`planningRepository.test.ts`（4 项：submit/claim/appendEvent + 租约 fencing、stalled reconcile、容量/限流/幂等、缺失 run 类型错误），`planningRecovery.test.ts`（真实子进程：kill 后重投续跑，事件与结果落库）。Schema 变更：是（新增 PlanningRun 持久契约）。
- 验证：`lint`、`typecheck`、`test`（shared 83 / api 374 / web 104 / renderer 7，API 含 Redis 全量）、`test:contracts`（66）、`build` 全绿；构建仅保留既有前端分包大小提示。无前端、无 git 远端改动。
- 说明：这是调度/持久层，尚未做真实模型延迟压测（第 2 批）。PLANNING_BACKEND=redis 时规划走持久队列；默认 memory 保持原同步行为。

## 高并发：规划链路压测（第 2 批）— 2026-12-03

- 新增 `apps/api/src/tools/syntheticPlanningWorker.ts`（合成规划 worker，模拟模型延迟 + 落终态）与 `apps/api/src/tools/planningLoad.ts`（压测 harness，注册脚本 `load:planning`）。复用视频工作流 `workflowLoad.ts` 的突发/持续/容量/限流/重复五组场景，POST `/api/creative/pipeline/async` + GET `/api/creative/runs/:id`，采样 admission/队列等待/完成耗时与积压/RSS。
- 本地实测（Node v24.13.0、WSL Redis 5.0.14.1、合成延迟 500ms、全局并发 2、启动速率 20/s）：
  - 突发 40：接受并完成 40，最大执行 2、最大积压 40；提交 p95 124.66ms，完成 p95 9789ms。
  - 持续 20（40ms 间隔）：完成 20，最大积压 18；提交 p95 3.30ms，完成 p95 4392ms。
  - 容量 20 突发 60：接受并完成 20，40 次 503；最大积压 20。
  - 同键并发 30：30 个 202，只有 1 个 run 执行并完成（幂等去重）。
  - owner burst 2 突发 10：2 个完成，8 次 429。
  - 每组「每个被接受 run 均完成、最大执行 2、终态后 active 清空」不变量成立。
- 原始响应/时序/积压/RSS 证据存 `apps/api/output/planning-load.json`（忽略）。这是调度层模拟延迟，非真实 DeepSeek（留出评测均值约 4.28s）——真实延迟只线性拉长完成耗时，不改变 admission/并发/幂等结论。
- 验证：`lint`、`typecheck`、`test`（shared 83 / api 374 / web 104 / renderer 7，API 含 Redis 全量）、`test:contracts`（66）、`build` 全绿；构建仅保留既有前端分包大小提示。无前端、无 git 远端改动。

### 2026-12-09 Agent 工具调用协议

- 提示词明确工具 JSON 结构、证据值的字符串类型和字段路径。对照诊断中，含畸形工具请求的运行由 8/18 降到 0/18。完成数由 10/18 升到 17/18，另一次因证据值不一致被拦截。两批题目相同，分数只用于诊断。
- 随后修正了关于授权观察的相互矛盾的指令。最终版本经本地 HTTP 接口和真实模型跑通一条未见的合成博物馆导览题。接口返回了正确的素材选择和工具观察。独立盲测与完整语义复核仍待做。
- 最后一版 lint、typecheck、test（570 项，配置 Redis）、test:contracts（66 项）和 build 全部通过。基线、四份诊断批次、最终验收命令和实际响应见 [本轮改进记录](docs/improvements/2026-12-09-agent-tool-format.md)。

### 2026-12-09 受保护身份、管理入口与视频额度

- 已验证会话归属、素材与视频任务隔离、管理员入口关闭与授权。视频额度由 API 和 Worker 共用 Redis 计数，合成博物馆工作流超额时供应商调用次数不增加。
- 本地全量 577 项和契约 66 项通过，lint、类型检查和构建完成。配置、前后对比、验证范围和面试复盘要点见 [改进记录](docs/improvements/2026-12-09-identity-and-video-quota.md)。

