# Sprint 1 Demo Walkthrough

This route is for the desktop web demo. Per the latest human instruction on 2026-06-03, mobile layout is not part of this final QA pass.

## Core Message

ByteDance OneDragon generates an editable creation plan: script, storyboard beats, timeline, packaging suggestions, material gaps, and explainable structure mapping. It does not generate a final video file in the P0 demo.

If the real API or streaming endpoint is unavailable during the demo, the frontend falls back to non-streaming generation and then to bundled demo data. The walkthrough can still show the complete parse, imitate, and edit loop.

## 3-5 Minute Route

### 0:00-0:30 - Open the workbench

- Open `http://localhost:5173/`.
- Show the three-step desktop workflow: Parse, Imitate, Edit.
- Say: "This is an H5 creation workbench for transferring short-video structure into a new content plan."
- Boundary line: "The output is a creation plan, not a rendered final video."

### 0:30-1:20 - Parse page

- Stay on Parse.
- Click one template, for example `知识科普 / 职场技能`, to show template switching.
- Point to the sample overview, structure slots, rhythm curve, and explainability notes.
- Say: "We are extracting reusable structure: hook, setup, proof, CTA, pacing, and packaging tags."
- If asked about raw video understanding, say: "FFmpeg can provide structural signals such as metadata, scene boundaries, audio silence, shot classification, highlight scores, and segment recommendations. We do not claim full semantic understanding of the video."

### 1:20-2:20 - Imitate page

- Click `下一步` to enter Imitate.
- Edit the creative brief textarea or keep the demo brief.
- Select a generation version, such as `高节奏版`.
- Click `生成智能时间线`.
- Show the status reaching `时间线已准备就绪`.
- Point to the gap panel, mapping panel, and material pool.
- Say: "The system maps the sample structure into a new plan, reports missing material, and explains which scenes are direct matches versus copywriting or packaging fills."
- Fallback line: "If streaming fails, the frontend tries the normal generate endpoint, then uses demo data so the walkthrough still completes."

### 2:20-4:10 - Edit page

- Click `下一步` to enter Edit.
- Show the timeline, packaging summary, validation notes, scene list, and inspector.
- Select a scene from the scene list or timeline.
- Edit Subtitle, Voiceover, and Visual fields.
- Click `保存这段` and show the saved state.
- Click `重做这一段` and confirm the rest of the scene list remains intact.
- Say: "The editor lets us tune the plan scene by scene. It updates script and visual direction without changing the shared schema."

### 4:10-5:00 - Reviewer close

- Toggle light/dark theme to show desktop visual readiness.
- Toggle Chinese/English to show bilingual demo labels.
- Close with: "Remotion is a P1 reserved interface. P0 stops at an inspectable, editable creation plan with structure mapping and material gap reasoning."

## Do Not Claim

- Final rendered video or completed MP4 export.
- Full semantic understanding of the source video.
- RAG or citation-backed retrieval.
- Multi-agent automatic collaboration.
- Automatic web material collection.
- Completed P0 Remotion export.

## QA Notes

- Desktop routes checked: `/parse`, `/imitate`, `/edit`.
- Desktop interactions checked: template switch, brief input, version switch, generate, scene selection, scene save, redo one scene, theme toggle, language toggle.
- Schema impact: none.
