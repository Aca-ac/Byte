# ByteDanceOneDragon

H5 full-stack scaffold for the ByteDance AI full-stack/vibe coding challenge: a viral short-video structure transfer engine that extracts reusable video structure, maps it to new content, identifies material gaps, and generates a storyboard/timeline draft.

## MVP Scope

- Sample structure analysis with three reusable templates.
- New content brief and material input.
- Material gap detection and explainable completion strategies.
- Script, storyboard, timeline, packaging suggestions, and before/after mapping.
- OpenAI-compatible API provider with deterministic mock fallback.

This MVP does not claim full video understanding, multi-agent execution, RAG, or final rendered video export. Remotion/FFmpeg rendering can be added after the timeline protocol is stable.

## Stack

- Monorepo: `pnpm` workspaces.
- Web: React, Vite, TypeScript, lucide-react.
- API: Node.js, Fastify, TypeScript.
- Shared protocol: Zod schemas and typed fixtures.
- Tests: Vitest, Testing Library, contract tests.

## Quick Start

```powershell
corepack pnpm install
corepack pnpm build
corepack pnpm test
corepack pnpm dev
```

The web app runs on `http://localhost:5173`; the API runs on `http://localhost:8787`.

## Environment

Copy `.env.example` to `.env` for local API work. Keep real keys out of git.

```powershell
Copy-Item .env.example .env
```

Set `AI_PROVIDER=mock` for stable demos. Set `AI_PROVIDER=openai-compatible` plus `OPENAI_COMPAT_*` values when using a real model gateway.

## Repo Layout

- `apps/web`: H5 workflow and visualization.
- `apps/api`: Fastify API, provider adapters, generation pipeline.
- `packages/shared`: Zod contracts, template metadata, demo fixtures.
- `docs/source`: Original contest materials.
- `docs/harness`: collaboration and task execution controls.

## Required Checks

```powershell
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:contracts
corepack pnpm build
```
