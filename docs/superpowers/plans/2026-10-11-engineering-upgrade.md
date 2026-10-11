# Workbench Engineering Upgrade Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. The human selected autonomous inline execution with stage testing.

**Goal:** Complete the ten reviewed improvements while preserving the current creation workbench and honest capability boundaries.

**Architecture:** Extend existing provider, creative pipeline and workflow services through focused helpers. Shared Zod schemas remain the source of truth for new model output and stream/agent contracts. Keep single-process deployment and existing JSON project persistence.

**Tech Stack:** TypeScript, Fastify, React, Zod, Vitest, Remotion, Node native APIs.

**Spec:** docs/superpowers/specs/2026-10-11-engineering-upgrade-design.md

## Global Constraints

- Cross-platform Node APIs; no operating-system-specific script commands.
- Preserve deterministic offline behavior and visible fallback provenance.
- Do not commit secrets, user media, build output or the existing unrelated deletion.
- No Redis/Kafka/database dependencies; production migration is documented only.
- User authorized all stages and issue creation; no intermediate confirmation gates.

## Stages

- [x] #4 Reliability: reproduce retry/body-timeout/cancellation and concurrent-dedup gaps; extend httpClient and integrate providers/routes/client; run API regression suites. API 23 and web 17 stage tests passed; API typecheck passed.
- [x] #9 Observability: instrument actual provider/creative/workflow boundaries; expose bounded metrics and redacted logs; test timing/retry/usage/fallback behavior. 41 API stage tests and typecheck passed.
- [x] #6 Capacity: add bounded IO/render pools, admission and bundle single-flight; test overload, concurrency and cleanup. API 20 and renderer 4 stage tests passed; API typecheck passed.
- [x] #3 Streaming: shared event schemas first; incremental provider and canonical creative SSE; wire web provisional scenes/final artifacts; test chunks, invalid output and real early emission. API stage suites passed; 66 web tests passed. Final broader verification covers remaining transport integration.
- [x] #5 Lifecycle: legacy background polling, atomic terminal transitions, replay plus live events and close cleanup; test no-client progress and races. 56 API tests and typecheck passed. Webhooks deferred until provider support is verified.
- [x] #2 Context: bounded structured prompt context and prior-plan continuity. 7 API tests and API/web typechecks passed; protected constraints/IDs survive compaction and persisted answers reach the planner.
- [x] #1 Agent: shared tool contracts, opt-in model/tool/observation loop and existing job submission. 16 API stage tests and API typecheck passed; final checks include route and ownership integration.
- [x] #8 Ownership: owner-filtered jobs/projects/events/downloads, durable media ownership and signed browser URLs, encoded frontend identity. API 67 stage tests, web 22 stage tests and typechecks passed.
- [x] #7/#10 Storage: actual LocalStore/InMemoryStore and ProjectStore/JSON adapters, revision CAS tests and production migration documentation. 25 API stage tests and API typecheck passed; no Redis/DB dependency added.
- [x] Final lint, typecheck, test, test:contracts, build: all passed; 515 tests total and 64 contract-only checks. Stage commits complete; branch publication and draft PR tracked below.
- [x] Feature branch published with every original Git tree/commit hash verified through GitHub Git Data API (native Git transport unavailable); draft PR #106 opened: https://github.com/Vincent-Ctrl-18/ByteDanceOneDragon/pull/106.

## Stage Workflow

Write meaningful regression tests, confirm the expected failure, implement the smallest complete change, run stage checks, record results, and commit. Perform all required checks before publishing the draft PR.
