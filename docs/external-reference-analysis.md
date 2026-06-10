# External Reference Repository Analysis

更新日期：2026-06-10

本文档归纳 3 个相似 public GitHub 仓库中可借鉴的产品、架构和工程做法，供后续 issue 拆分、方案讨论和 PR 设计参考。

分析原则：

- 只借鉴机制和架构，不直接复制未确认许可的代码。
- 保持本项目边界：H5 AI creation workbench for short-video structure transfer。
- 不因“案例检索”或“相似内容召回”过度声称 RAG。
- 不因 FFmpeg/镜头特征分析过度声称完整视频语义理解。
- 所有 AI 输出仍必须进入 `packages/shared` 的 Zod schema。

## Reference Snapshots

| Repository | Local path | Snapshot | Main relevance |
| --- | --- | --- | --- |
| `harry0703/MoneyPrinterTurbo` | `D:\practice\reference-repos\MoneyPrinterTurbo` | `ed1dc67` | One-click short-video task pipeline, rendering, subtitles, audio, job state |
| `pelpeljakob-creator/viral-video-analyzer` | `D:\practice\reference-repos\viral-video-analyzer` | `e91b291` | Viral video decomposition, frame/segment analysis, SSE progress |
| `liangdabiao/Fashion-AI` | `D:\practice\reference-repos\Fashion-AI` | `02cdf31` | Similar-case retrieval, hybrid search, reference-driven generation |

## 1. MoneyPrinterTurbo

### What It Is

MoneyPrinterTurbo is a Python-based one-click short-video generation system. It combines script generation, keyword generation, voice synthesis, subtitle generation, material retrieval, and final video composition.

Useful local anchors:

- `app/models/schema.py`: task input and response models.
- `app/controllers/v1/video.py`: video task create/status/delete APIs.
- `app/services/task.py`: staged generation pipeline.
- `app/services/state.py`: memory/Redis-backed task state.
- `app/services/video.py`: video composition, subtitles, codec fallback, preprocessing.

### What To Borrow

1. **Staged task pipeline**

   Its task pipeline has explicit steps: script, terms, audio, subtitle, materials, final video. This is directly useful for our future pipeline shape:

   - sample analysis
   - structure extraction
   - material understanding
   - transfer planning
   - storyboard/timeline generation
   - render job
   - download/public URL

2. **Task lifecycle APIs**

   The create/status/delete pattern is more mature than a simple fire-and-forget endpoint. We should converge project jobs, video jobs, and analysis jobs around a shared lifecycle vocabulary:

   - `queued`
   - `running`
   - `succeeded`
   - `failed`
   - `fallback`
   - `cancelled` or `deleted`

3. **Intermediate artifact visibility**

   A strong part of MoneyPrinterTurbo is that intermediate results are real pipeline products, not hidden implementation details. For our workbench, intermediate artifacts should be inspectable:

   - extracted structure
   - gap report
   - retrieved structure cases
   - storyboard scenes
   - render package
   - generated output URLs

4. **Practical rendering details**

   Its subtitle, BGM, aspect ratio, material preprocessing, and codec fallback logic are useful reference material for our Remotion fallback and P1 rendering plan.

### What Not To Borrow

- Do not migrate the project toward Python/MoviePy. Our stack remains TypeScript, Fastify, shared Zod schemas, React, and Remotion.
- Do not turn the product into a generic one-click short-video generator. Our product center is explainable structure transfer.
- Do not copy task code directly unless license and attribution are explicitly handled.

## 2. viral-video-analyzer

### What It Is

viral-video-analyzer is closer to our core domain: short-video breakdown, frame extraction, transcription, visual analysis, segment grouping, and viral analysis output.

Useful local anchors:

- `backend/models/schemas.py`: video metadata, frame analysis, segment analysis, full analysis result.
- `backend/services/pipeline.py`: download, audio/frame extraction, ASR, vision analysis, segment grouping, viral analysis.
- `backend/services/video_processor.py`: FFmpeg frame extraction and scene change detection.
- `backend/services/vision_analyzer.py`: frame and segment prompt contracts.
- `backend/routers/analyze.py`: analysis start and SSE progress stream.
- `frontend/src/components/ProgressStream.tsx`: frontend progress subscription.
- `frontend/src/components/SegmentCard.tsx`: segment-level result display.

### What To Borrow

1. **Frame/segment-level analysis schema**

   Its frame schema includes shot type, camera movement, composition, transition, text overlay, mood, and key elements. Its segment schema groups frames with transcript and AI prompts.

   This maps well to our future `VideoUnderstandingResult` upgrades:

   - keep FFmpeg physical features
   - add optional model-derived visual semantics
   - group into explainable segments
   - connect segments to structure slots
   - expose confidence and method for each inference

2. **Analysis pipeline observability**

   The pipeline emits stage progress and completion events. Our `/api/generate/stream` already uses SSE, but sample analysis and video jobs should use a consistent event shape too.

   Candidate event shape:

   - `started`
   - `progress`
   - `stage_complete`
   - `artifact`
   - `done`
   - `error`

3. **Segment-to-prompt bridge**

   The repo does not just describe a video; it produces segment-level generation prompts. That bridge is highly relevant to our structure transfer:

   - source segment
   - source structure role
   - new topic/material mapping
   - adapted scene prompt
   - missing material or packaging suggestion

4. **Frontend result decomposition**

   The result UI is organized around progress, segments, transcript, and prompt cards. Our workbench already has stronger editing surfaces, but can borrow this clearer separation for diagnosis and analysis pages.

### What Not To Borrow

- Do not copy code directly unless licensing is clarified.
- Do not claim complete semantic video understanding unless real multimodal analysis is implemented and tested.
- Do not depend on external video downloading as a core MVP capability; user upload remains the safer contest flow.

## 3. Fashion-AI

### What It Is

Fashion-AI is not a short-video tool, but its architecture is very relevant: it searches market-validated visual references, summarizes style patterns, then generates new promotional imagery.

Useful local anchors:

- `main.py`: setup, search, and generate CLI flows.
- `embeddings.py`: dense image embeddings and sparse TF-IDF features.
- `milvus_store.py`: hybrid retrieval and RRF ranking.
- `style_analyzer.py`: multimodal style summary from retrieved references.
- `image_generator.py`: image generation request handling.
- `config.py`: provider/model configuration.

### What To Borrow

1. **Reference case retrieval as a first-class step**

   The useful pattern is:

   `new input -> retrieve similar validated cases -> summarize reusable patterns -> generate new output`

   For our project, this becomes:

   `new brief/materials -> retrieve similar structure cases -> summarize transferable structure tactics -> generate storyboard/timeline`

2. **Hybrid retrieval**

   The repo combines dense image embeddings, sparse text features, scalar filters, and RRF. We can implement a lighter version first:

   - sparse text score from title/tags/goal/material needs
   - scalar filters for template, duration band, content goal, material type
   - optional semantic score later
   - rank fusion once enough cases exist

3. **Retrieved examples should affect generation**

   Our current structure experience matching is useful as sidebar guidance, but the next upgrade should feed matched cases into prompt context and output explanation.

4. **Separation between retrieval and generation**

   Retrieval should not be hidden inside the generation provider. It should be an inspectable pipeline step with its own inputs, outputs, and tests.

### What Not To Borrow

- Do not introduce Milvus before we have enough curated structure cases to justify it.
- Do not commit secrets. This repo appears to contain risky `.env.example` practices; treat that as a negative example.
- Do not copy code directly unless licensing is clarified.

## Cross-Project Lessons For ByteDanceOneDragon

### A. Use A Shared Job Model Across Long-Running Work

MoneyPrinterTurbo and viral-video-analyzer both show that long-running AI/media workflows need observable state. We should avoid each endpoint inventing its own status format.

Recommended direction:

- define shared job/status schema in `packages/shared`
- make analysis, generation, and rendering jobs use the same lifecycle
- persist enough state for refresh/retry/download
- expose progress through polling and SSE where appropriate

### B. Upgrade Video Understanding Without Overclaiming

viral-video-analyzer shows a better decomposition target than our current mostly structural FFmpeg analysis. The safe product framing is:

- FFmpeg gives physical/time structure
- multimodal model can optionally add semantic annotations
- every annotation should state source method and confidence
- UI should explain what is observed, inferred, or fallback-generated

### C. Turn Structure Cases Into Generation Context

Fashion-AI's main lesson is that references should guide generation, not just decorate the UI. For our project:

- curated cases should remain typed and validated
- retrieval results should be inspectable
- selected cases should be passed into transfer planning prompts
- output should cite which case patterns were reused

### D. Keep Rendering As A Product Step, Not A Hidden Utility

MoneyPrinterTurbo treats rendering as a pipeline product with real artifact handling. Our Remotion fallback should expose:

- render input summary
- timeline version
- aspect ratio
- subtitle/packaging choices
- progress
- output URL
- failure reason and fallback status

## Mapping To Current Goals And Issues

| Area | Reference source | Suggested impact |
| --- | --- | --- |
| Goal 2: creative questions | viral-video-analyzer | Move fallback frontend questions toward backend-driven schema and prompt contract |
| Goal 3/4: diagnosis and storyboard | viral-video-analyzer | Add frame/segment analysis, segment prompts, source-to-target mapping explanation |
| Goal 5/6/9: executable plan, versioning, jobs | MoneyPrinterTurbo | Use staged jobs, intermediate artifacts, status, retry/delete/download |
| Goal 8 / issue #65 / #69: structure cases and retrieval | Fashion-AI | Evolve from tag matching to hybrid case retrieval, then feed results into prompts |
| issue #67: architecture notes | all three | Use diagrams/tables to explain pipeline boundaries and non-goals |
| issue #71: Remotion fallback and public URLs | MoneyPrinterTurbo | Borrow rendering lifecycle, subtitles/BGM/aspect controls, codec fallback thinking |

## Recommended Discussion Decisions

Before implementing new code, align on these product choices:

1. Should analysis, generation, and rendering use one shared job lifecycle?

   Recommendation: yes. Keep it lightweight first, but use shared schemas.

2. Should `/api/analyze-sample` become a staged/SSE workflow?

   Recommendation: yes. It is the best place to show real progress and explainability.

3. Should structure experience matching affect generation prompts?

   Recommendation: yes. Otherwise the experience library remains mostly decorative.

4. Should MVP introduce a vector database?

   Recommendation: no. Start with typed local cases plus hybrid-style scoring. Revisit vector DB after 30+ strong cases and clear retrieval evaluation.

5. Should rendering controls be expanded now?

   Recommendation: limited expansion only. Add fields that support judge-visible output and Remotion fallback, but avoid becoming a full video editor.

## Suggested Implementation Order

1. Define a shared job/event vocabulary in `packages/shared`.
2. Convert sample analysis into staged progress events.
3. Expand video understanding schema with optional frame/segment semantic fields.
4. Feed matched structure experience cases into transfer planning.
5. Add retrieval explanation to UI and generated plan output.
6. Strengthen video job persistence, retry, and artifact listing.
7. Add render packaging controls only after the above pipeline is inspectable.

## Guardrails

- No code import from unlicensed repositories.
- No secret values copied from reference repos.
- No RAG claim until indexed retrieval and citation behavior are implemented.
- No full video understanding claim until semantic multimodal analysis exists and passes tests.
- No multi-agent claim until independent agent roles and coordination state exist.
- Every new AI output shape starts in `packages/shared`, then updates API and web in the same PR.
