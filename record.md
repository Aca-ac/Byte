# Change Record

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
