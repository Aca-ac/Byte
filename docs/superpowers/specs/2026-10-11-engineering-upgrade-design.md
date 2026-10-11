# Workbench engineering upgrade

## Authorized scope

The human requested all ten reviewed improvements, in the recommended order, with tests after each stage and no further confirmation prompts. Preserve the existing workbench, provider fallbacks, shared Zod contracts, and cross-platform operation.

## Design

1. Request reliability: one HTTP retry implementation with jitter, Retry-After, response-body deadlines, caller cancellation, stream idle deadlines, and bounded request/clip single-flight deduplication. Local idempotency does not promise remote exactly-once billing.
2. Observability: structured redacted logs, request/run/job correlation, real operation timings, provider usage and retry/fallback counters, and Prometheus-compatible metrics with bounded labels.
3. Capacity: bounded queues for external calls and rendering, reject excess requests before creating jobs, retain queued status until execution, and single-flight renderer bundling.
4. Streaming: shared validated events, incremental model NDJSON parsing, provisional scenes and final coherent validation, creative-pipeline SSE consumed by the current workbench, cancellation and backpressure. Preserve non-streaming endpoints and deterministic offline mode.
5. Lifecycle: autonomous legacy-job polling, immutable terminal states, bounded polling, shutdown cleanup, and live workflow event subscriptions with replay.
6. Context: deterministic token/character budgets and structured summaries preserving identities, constraints and evidence; feed prior plan and creative answers to subsequent planning without creating duplicate persistent state.
7. Experimental agent: opt-in bounded single-agent tool loop using existing metadata/case/job tools, validated tool arguments/results, trace and budgets. Keep the canonical pipeline as default.
8. Ownership: demo user identity and owner-filtered jobs/projects/events/media. Explicitly document that caller-supplied identity is not production authentication.
9. Storage and production design: interfaces around in-memory jobs and JSON projects, with atomic transition semantics and documentation for durable queues, Redis/PostgreSQL, shared media and authenticated identities. Do not install Redis, Kafka or a database.

## Validation

Each stage adds behavioral regression coverage, runs relevant suites, updates record.md and commits only its scoped files. Final verification runs lint, typecheck, test, test:contracts and build. Offline tests use stub providers; real-provider availability and production rendering quality are not asserted without evidence.
