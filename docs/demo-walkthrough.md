# PRO Demo Walkthrough

This walkthrough is for the current project workbench routes. The legacy `/parse`, `/imitate`, and `/edit` routes remain for compatibility, but the demo path should use `/projects`.

## Core Message

ByteDance OneDragon is an H5 AI creation workbench for short-video structure transfer. The product extracts an inspectable reference structure, adapts it to a new brief and materials, diagnoses gaps, creates an executable storyboard/timeline plan, and can start a workflow generation job with honest fallback status.

Do not present the current output as production-grade autonomous video creation. When the workflow job returns a preview/download artifact, describe it as the implemented demo generation/fallback artifact driven by the timeline protocol.

## 5 Minute Route

### 0:00-0:40 - Project Library

- Open `http://localhost:5173/projects`.
- Enter a demo username if the identity gate is shown.
- Create or open a project.
- Say: "This is a workbench for transferring a proven short-video structure into a new creation plan."

### 0:40-1:30 - Upload And Reference Analysis

- Upload a reference video on `/projects/:id/upload`.
- Wait for the animated processing state.
- Move to `/projects/:id/analyze`.
- Show the sample summary, structure slots, rhythm/packaging evidence, and analysis source state.
- Boundary line: "When real video understanding is configured, the route can pass video-understanding output into text deep analysis. Without provider config, local demo and tests use validated mock/fallback paths."

### 1:30-2:30 - Brief, Materials, And Questions

- Continue to `/projects/:id/brief`.
- Enter or edit the new content brief and upload available materials.
- Continue into the plan step.
- If the AI question modal appears, answer one question or skip it; show that the brief updates and planning regenerates without leaving the workbench.

### 2:30-3:40 - Storyboard, Diagnosis, And Executable Plan

- Use `/projects/:id/diagnosis` to show material coverage and missing-scene diagnosis.
- Use `/projects/:id/plan` to show the executable scene plan.
- Point out user-facing route labels such as "reuse material", "crop/zoom", "dynamic card", "AI-generated shot", or "composite video". Do not mention internal schema names in the demo narration.
- Open the evidence/experience area only when explaining why the plan chose a route.
- Change one scene route in the plan editor and save it. Explain that local edits affect the selected scene instead of resetting the whole plan.

### 3:40-4:40 - Generation Status

- Continue to `/projects/:id/generate`.
- Start generation.
- Show the waiting state, final status, and preview/download entry if the workflow returns one.
- If the workflow falls back, say: "The system is showing the fallback path honestly instead of pretending the external video model succeeded."
- If it fails, show the visible failure reason and return path.

### 4:40-5:00 - Close

- Summarize the inspectable artifacts: structure analysis, storyboard, gap diagnosis, executable plan, route decisions, generation status, and editable scene-level redo.
- Close with: "The value is the transparent structure-transfer workflow and controllable generation plan; external provider and renderer quality are bounded by the configured runtime."

## Do Not Claim

- Full semantic understanding of arbitrary raw video unless the configured provider run proves it for that case.
- RAG or vector retrieval. The current knowledge layer is deterministic matching over curated cases.
- Multi-agent orchestration.
- Production-grade video rendering quality or durable job persistence.
- Automatic web material collection.
- Competition scoring language inside the product UI.

## QA Notes

- Current workbench routes: `/projects`, `/projects/:id/upload`, `/projects/:id/analyze`, `/projects/:id/brief`, `/projects/:id/diagnosis`, `/projects/:id/plan`, `/projects/:id/generate`, and `/projects/:id/editor`.
- Browser QA may be blocked in environments where the in-app Browser policy rejects localhost. In that case, use the automated coverage listed in `docs/pro-integration-qa.md` and call out the browser limitation explicitly.
