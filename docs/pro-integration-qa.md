# PRO Integration QA Closeout

Date: 2026-06-12

This document closes the `docs/updateplan.md` PRO upgrade as an integration and migration report. It is evidence-focused: it records what the repository now implements, what was verified locally, what could not be verified in this environment, and how the older P0 issues should be handled.

## Implementation Baseline

| PRO item | GitHub issue | PR | Current state |
| --- | --- | --- | --- |
| PRO-01 shared workflow protocol | #87 | #92 | Merged. Shared Zod schemas, fixtures, and contract coverage define publishable workflow plans and jobs. |
| PRO-02 AI route planner and knowledge-grounded planning | #88 | #93 | Merged. MiMo/DeepSeek prompts, context handoff, deterministic curated-case matching, and route-aware planning are implemented. |
| PRO-03 video workflow jobs | #89 | #94 | Merged. Workflow jobs support full-video generation, single-scene regeneration, fallback status, safe artifact URLs, SSE events, and the reserved HyperFrames interface. |
| PRO-04 workbench UI | #90 | #95 | Merged. The web workbench consumes workflow jobs, shows user-facing route/status labels, supports manual route edits, and surfaces failure/fallback states honestly. |
| PRO-05 integration QA | #91 | #96 | Merged. This closeout report, refreshed walkthrough, record update, and full verification pass. |

## Smoke Flow Evidence

| Flow step | Evidence |
| --- | --- |
| Project library and project routing | `apps/web/tests/ProjectsPage.test.tsx`; `apps/web/tests/App.test.tsx` project workflow coverage. |
| Reference video upload | `apps/api/tests/server.test.ts` upload and media-serving tests; `apps/web/tests/App.test.tsx` upload state tests. |
| Reference analysis | `apps/api/tests/analyzeSampleRoute.test.ts` covers fallback wording, MiMo video-understanding handoff into text deep analysis, knowledge matches, and schema failure fallback. |
| Brief and material input | `apps/web/tests/App.test.tsx` covers edited brief, material upload, partial upload failure, and generate request payloads. |
| AI questions | `apps/api/tests/creative.test.ts`; `apps/web/tests/PlanPage.test.tsx` verifies question answers update the brief and regenerate the plan. |
| Storyboard/timeline generation | `apps/api/tests/creativeWithAi.test.ts`, `apps/api/tests/creative.test.ts`, and `apps/web/tests/App.test.tsx` cover staged generation, fallback artifacts, and timeline state. |
| Diagnosis and executable plan | `apps/web/tests/PlanPage.test.tsx` covers structure experience references and plan route editing without exposing internal schema names. |
| Workflow generation job | `apps/api/tests/videoWorkflow.test.ts` covers full workflow jobs, fallback states, artifacts, safe URLs, SSE events, and single-scene regeneration. |
| Generate page status and download entry | `apps/web/tests/GeneratePage.test.tsx` covers full-timeline workflow creation, success, failure, fallback, download link, and duration clamping. |
| Protocol contracts | `packages/shared/tests/contracts.test.ts`, `packages/shared/tests/knowledge-cases.test.ts`, and `packages/renderer/tests/hyperframes.test.ts`. |

## Provider Smoke Boundary

Local environment check on 2026-06-12 found no provider/runtime inputs present:

- `MIMO_API_KEY`: not present
- `DEEPSEEK_API_KEY`: not present
- `SEEDANCE_API_KEY`: not present
- `OPENAI_COMPAT_API_KEY`: not present
- `PUBLIC_BASE_URL`: not present

Therefore local verification proves schema, mock/fallback, and provider-handoff behavior through automated tests. It does not prove a live MiMo, DeepSeek, or Seedance provider run from this checkout. A deployment or local runtime with provider keys and a public media base URL is still required for real-provider smoke.

## Browser QA Boundary

The in-app Browser plugin rejected `http://localhost:5173` because the environment policy blocks localhost access. The policy also disallowed attempting the same browser outcome through another browser surface or workaround, so rendered-browser smoke could not be completed in this run.

Automated web/API coverage was used as the safe replacement evidence. The PR and `record.md` must keep this browser limitation explicit.

## Old Issue Migration Recommendations

| Old issue | Recommendation |
| --- | --- |
| #64 Add real AI pipeline schemas and video job contracts | Superseded by PRO-01 plus the PRO-03 workflow job contract. Close after linking PRs #92 and #94; do not reimplement the old schema names. |
| #65 Build 30+ Douyin viral structure knowledge cases | Partially superseded by PRO-02 deterministic curated-case matching. If more cases are still desired, convert this into a non-P0 dataset expansion issue with an explicit target count and validation-only scope. |
| #66 Prompt registry for MiMo, DeepSeek, Seedance, and Remotion | Superseded for current demo needs by PRO-02 prompt contract work. Keep only as a maintenance/refactor issue if a stricter registry abstraction is still required. |
| #67 Rendering strategy and judge-facing architecture notes | Superseded by PRO-03 renderer work and this closeout doc. Close after linking PR #94 and this report. |
| #68 Implement MiMo and DeepSeek orchestrator with runtime config | Superseded by PRO-02 for orchestrator handoff and runtime-provider behavior. Any remaining work should be a narrow live-provider smoke/deployment issue, not a new architecture issue. |
| #69 Implement knowledge retrieval for structure transfer | Partially superseded by PRO-02 deterministic matching. Future vector retrieval must be scoped separately and must not be called RAG until embeddings, storage, retrieval, and citations exist. |
| #70 Seedance video generation job API | Already closed. The older per-scene API remains for compatibility; the publishable path is now workflow jobs from PRO-03. |
| #71 Remotion fallback video job and public render URLs | Superseded by PRO-03 workflow fallback and safe artifact URLs for the demo. Convert only if production persistence, render quality, or long-running job durability is needed. |

## Remaining Risks

- Real-provider smoke is not covered by this local run because provider config and a public media URL are absent.
- Browser smoke is blocked by environment policy.
- Workflow jobs are demo/in-memory oriented; production persistence and queue durability are not part of this closeout.
- The curated knowledge layer is deterministic matching, not vector RAG.
- HyperFrames is a reserved interface, not a full runtime dependency.
