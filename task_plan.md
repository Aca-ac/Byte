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
- [complete] Remotion rendering pipeline: `packages/renderer` with timeline compositions, `renderTimeline()` SSR, and `POST /api/render/stream` SSE endpoint.

## Current Decisions

- MVP outputs scripts, storyboards, timeline drafts, packaging suggestions, and visual explanations, not rendered videos.
- API provider interface supports real OpenAI-compatible APIs and deterministic mock fallback.
- Three initial content templates: hometown/local-life, emotional minimalist/healing, and knowledge/skill explainer.
- All AI outputs must pass shared Zod schemas before use.
