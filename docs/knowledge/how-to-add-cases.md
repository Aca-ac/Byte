# How To Add Knowledge Cases

Knowledge cases are human-curated structure references. They are not scraped data, not RAG, and not media assets.

## Workflow

1. Fill `docs/knowledge/case-template.md` from human observation.
2. Convert the observation into one JSON file under `packages/shared/knowledge/cases/`.
3. Use a stable id such as `local-life-09` or `product-12`.
4. Keep `embeddingText` concise and searchable.
5. Run `corepack pnpm --filter @bod/shared test -- knowledge-cases.test.ts`.

## Rules

- Do not commit video files, screenshots, downloaded audio, or copyrighted material.
- Do not copy original scripts verbatim.
- Record reusable structure: hook, pacing, packaging, material needs, gaps, and transfer rules.
- Keep case JSON valid against `KnowledgeCaseSchema`.
- Do not claim vector RAG. This first version uses deterministic local retrieval.
