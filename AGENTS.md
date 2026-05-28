# Agent Working Rules

This repository is built by humans using Codex, Claude Code, Cursor, and other AI coding tools. The goal is fast delivery with consistent context, not unbounded generation.

## Product Boundary

- Build an H5 AI creation workbench for short-video structure transfer.
- The MVP outputs script, storyboard, timeline, packaging suggestions, gap reports, and explainable mapping.
- Do not claim true multi-agent orchestration, RAG, or full video understanding unless the code implements and tests it.
- Video rendering via Remotion is a P1 capability (interface reserved in `packages/renderer`); the timeline protocol drives the renderer. Full rendering is pending issue #8 decision.
- Keep every AI output behind shared Zod schemas from `packages/shared`.

## Module Ownership

- Frontend owner: `apps/web`, UI flow, visualization, user interaction, smoke tests.
- Backend owner: `apps/api`, `packages/renderer`, routes, provider adapters, pipeline, video analysis, Remotion rendering, API tests.
- AI/protocol owner: `packages/shared`, templates, prompt contracts, fixture cases, docs.
- Cross-module schema changes must start in `packages/shared`, then update API and web in the same PR.

## Required Context Before Coding

Read these before changing behavior:

- `docs/product-scope.md`
- `docs/structure-protocol.md`
- `docs/harness/task-template.md`
- `packages/renderer` (Remotion composition structure and `renderTimeline` API)
- Relevant source code and tests in the module you own.

## Local GitHub CLI Issue Workflow

Use the local GitHub CLI (`gh`) as the default coordination tool for issue-driven work.

Required workflow:

1. Read open issues in the current repository with the `ready-for-ai` label.
2. Work only on the issue explicitly specified by the human decision-maker. Do not pick tasks on your own.
3. Create a feature branch named `feat/issue-<number>-<short-description>`.
4. Implement only the issue scope. Do not perform unrelated refactors or expand product behavior.
5. Run `lint`, `typecheck`, `test`, `test:contracts`, and `build`.
6. Commit the scoped changes and push the feature branch.
7. Use `gh pr create` to open a draft pull request.
8. In the PR description, clearly state the changes, verification results, and whether shared schema changed.
9. If product behavior, scope, schema direction, or demo positioning is unclear, stop and ask the human decision-maker before continuing.

Issues labeled `needs-human-decision` are not implementation-ready. Do not start coding for them until a human has clarified the decision and moved the issue back to `ready-for-ai`.

## Coding Constraints

- TypeScript strict mode must stay on.
- Validate external/model data with Zod before use.
- Use Fastify JSON Schema (`schema: { body }`) on POST routes for structural validation; Zod handles nested object constraints inside handlers.
- External API calls (OpenAI-compatible, etc.) must use retry with exponential backoff for transient failures (429, 5xx) and include a configurable timeout via AbortController.
- SSE streaming endpoints set `text/event-stream` content-type and use `reply.raw.write()` with `data: <JSON>\n\n` framing.
- File uploads use `@fastify/multipart`. Validate MIME types against an allowlist; save to `uploads/` with UUID filenames. Upload responses include `filePath` for downstream analysis and rendering.
- Video analysis uses `ffprobe` and `ffmpeg` CLI (must be on PATH). Scene detection via `select='gt(scene,0.3)'` filter. Enhanced analysis (`analyzeVideo()`) also runs audio silence detection, shot classification, highlight scoring, and segment-to-phase recommendation. Results feed into `AiProvider.analyzeSample()` as optional `videoMetadata`, `sceneBoundaries`, `audio`, `shotClassifications`, `highlights`, and `recommendations`.
- Remotion rendering uses `@remotion/bundler` and `@remotion/renderer`. Bundle is cached at module level in `packages/renderer/src/render.ts`. The SSE render endpoint follows the same pattern as `/api/generate/stream`.
- Prefer small focused files and explicit imports.
- Do not commit `.env`, uploaded videos, generated media, logs, or temporary assets.
- Keep UI as a real workbench. Do not replace the app with a marketing landing page.
- Keep Node, CLI, script, and media-processing code cross-platform across Windows, macOS, and Linux CI.
- Do not hardcode OS-specific shell paths such as `/dev/null`; use Node APIs, `path`/`os` helpers, or small platform helpers when behavior differs by OS.
- Update `record.md` after meaningful batches.

## Verification

Run the smallest relevant check while developing, then run the required check set before opening a PR:

```powershell
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:contracts
corepack pnpm build
```

When touching file paths, subprocesses, uploads, media analysis, or scripts, explicitly check for Windows/macOS/Linux assumptions before opening a PR.
