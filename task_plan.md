# ByteDanceOneDragon Task Plan

Goal: implement the H5 full-stack scaffold for the viral short-video structure transfer engine.

## Phases

- [complete] Initialize pnpm monorepo, repository metadata, and durable planning files.
- [complete] Implement shared Zod protocol, demo fixtures, and contract tests.
- [complete] Implement Fastify API with mock and OpenAI-compatible providers.
- [complete] Implement React H5 workspace for structure extraction, gap visualization, and timeline drafts.
- [complete] Add harness docs, CI checks, and final verification.
- [complete] Backend hardening: Fastify JSON Schema validation, unified error handling, comprehensive API integration tests.
- [complete] Mock provider enhancement: semantic material ranking, context-aware gap strategy, duration scaling, phase scripts.
- [complete] OpenAI-compatible provider hardening: retry with exponential backoff, AbortController timeout, SSE streaming.
- [complete] File upload endpoints: single and batch upload with MIME validation via @fastify/multipart.
- [complete] FFmpeg video analysis: ffprobe metadata extraction, scene boundary detection, keyframe extraction; integrated into analyze-sample flow.
- [complete] Remotion rendering pipeline (P1 — interface reserved): `packages/renderer` with timeline compositions, `renderTimeline()` SSR, and `POST /api/render/stream` SSE endpoint. Full MP4 export pending issue #8 decision.
- [complete] Multi-version generation: mock provider script templates (balanced/fast/emotional), subtitleDensity-driven packaging, OpenAI prompt guidance.
- [complete] Human-adjustable endpoint: `POST /api/generate/adjust` supports hookStyle, endingExpression, packagingStyle, pacing, sellingPointOrder adjustments.
- [complete] Material analysis enhancement: audio silence detection, shot classification (5 types), highlight scoring (4-factor), segment-to-slot phase recommendation; integrated into analyze-sample flow.

## Current Decisions

- MVP outputs scripts, storyboards, timeline drafts, packaging suggestions, and visual explanations, not rendered videos.
- API provider interface supports real OpenAI-compatible APIs and deterministic mock fallback.
- Three initial content templates: hometown/local-life, emotional minimalist/healing, and knowledge/skill explainer.
- All AI outputs must pass shared Zod schemas before use.
