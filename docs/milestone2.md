# Milestone 2 — AI Architecture & System Documentation

> Product scope: [`product-scope.md`](./product-scope.md)
> Capability boundaries: [`capability-boundaries.md`](./capability-boundaries.md)
> Prompt contract: [`prompt-contract.md`](./prompt-contract.md)
> Structure protocol: [`structure-protocol.md`](./structure-protocol.md)

## 1. AI Architecture Overview

ByteDance OneDragon uses a **three-layer pipeline** to transform a reference short video into an editable creation plan. Each layer has a distinct responsibility and produces structured output consumed by the next stage.

```
┌─────────────────────────────────────────────────────────────┐
│                     Layer 1 — Video Understanding           │
│  FFmpeg structural analysis + AI structure extraction       │
│  Input: uploaded video file                                 │
│  Output: ViralStructure (slots, pacing, style)              │
├─────────────────────────────────────────────────────────────┤
│                     Layer 2 — Deep Analysis                 │
│  AI reasoning for gap detection + plan generation           │
│  Input: ViralStructure + ContentBrief + MaterialAsset[]     │
│  Output: GapReport + GeneratedTimeline                      │
├─────────────────────────────────────────────────────────────┤
│                     Layer 3 — Video Generation              │
│  Remotion rendering pipeline (P1)                           │
│  Input: GeneratedTimeline                                   │
│  Output: MP4 video (1080×1920, 30fps)                       │
└─────────────────────────────────────────────────────────────┘
```

### Layer 1 — Video Understanding

**Current implementation**: FFmpeg CLI tools + AI provider (OpenAI-compatible API or deterministic mock).

| Component | Technology | Responsibility |
|-----------|-----------|----------------|
| Metadata extraction | `ffprobe` | Duration, resolution, FPS, codec, bitrate, format |
| Scene detection | `ffmpeg` scene filter (`gt(scene,0.3)`) | Shot change boundaries with timestamps |
| Audio analysis | `ffmpeg` silencedetect | Silence segments, energy estimation |
| Shot classification | Heuristic algorithm | Shot types: fast_cut / close_up / medium / wide_static / motion |
| Highlight scoring | Weighted multi-factor | Motion (35%) + audio (25%) + visual variety (25%) + position (15%) |
| Segment recommendation | Rule-based mapping | Phase assignment: hook / setup / development / proof / transition / cta |
| Structure extraction | AI provider | Produces `ViralStructure` from analysis data + template knowledge |

**Inputs**:
- Uploaded video file (MP4, MOV, WebM, AVI; max 200MB)
- Selected template ID (`local-life-record`, `emotional-minimal`, `knowledge-explainer`)

**Outputs** (`ViralStructure`):
- `slots[]`: Structural beats with phase, role, duration, visual need, required asset types, packaging tags, confidence
- `pacing`: Average shot seconds + rhythm curve (time → intensity)
- `style`: Tone keywords, subtitle density, packaging tags
- `explainabilityNotes[]`: Human-readable explanations of structural decisions

**Data transferred to Layer 2**: The complete `ViralStructure` object, validated via `ViralStructureSchema.parse()`.

> **Important distinction**: FFmpeg provides **structural analysis** (physical video features and temporal structure), not **semantic content understanding**. The system can detect "a fast cut at 5 seconds" but cannot understand "the画面 shows a bowl of noodles." This is a known capability boundary documented in [`capability-boundaries.md`](./capability-boundaries.md).

> **Model integration point**: The `AiProvider` interface (`apps/api/src/providers/types.ts`) defines `analyzeSample()` as the integration point for video understanding models. The current OpenAI-compatible provider sends FFmpeg analysis data as text metadata. A dedicated video understanding model (e.g., MiMo Video Understanding) could be integrated here to provide semantic scene comprehension on top of the existing structural analysis.

### Layer 2 — Deep Analysis

**Current implementation**: AI provider performs gap detection and plan generation in a single `generatePlan()` call.

**Reasoning that happens here**:
1. **Material-to-slot matching**: Each user-provided material is scored against each structural slot using 4 weighted dimensions:
   - Explicit slot mapping (35%): Does the material declare `usableForSlotIds` for this slot?
   - Tag overlap (30%): Jaccard similarity between material tags and slot role/beat/visualNeed
   - Type match (20%): Is the material type in the slot's `requiredAssetTypes`?
   - Asset strength (15%): The material's self-assessed quality score
2. **Gap identification**: Slots with no material scoring above 0.55 are flagged as gaps
3. **Strategy selection**: Each gap gets a completion strategy based on score range and phase:
   - Score ≥ 0.70 → `reuse` (direct asset use)
   - Score ≥ 0.40 with visual asset → `packaging` (visual enhancement)
   - Text asset available → `copywriting` (text fill)
   - Early phases (hook/setup) → `packaging` (title card substitution)
   - Development/proof phases → `reorder` (sequence adjustment)
4. **Timeline generation**: Structure slots are converted to executable `TimelineScene` objects with scripts, visual directions, and packaging assignments
5. **Version differentiation**: Three creative directions (Balanced / High Tempo / High Resonance) influence script style, pacing multipliers (fast ×0.78, slow ×1.22), and packaging density

**What is generated for downstream use**:
- `GapReport`: Coverage score, reusable assets with fit scores, missing slots with severity and suggested strategies
- `GeneratedTimeline`: Title, total duration, scenes array (each with timing, script, visual direction, source slot IDs, material IDs, packaging, gap strategy), packaging summary, validation notes

> **Model integration point**: The `AiProvider` interface defines `generatePlan()` and `generatePlanStream()` as the integration points for reasoning models. The current implementation uses a single AI call. A dedicated analysis model (e.g., DeepSeek) could be integrated to provide deeper content relationship inference, multi-step reasoning for gap resolution, or more sophisticated material-to-scene mapping.

### Layer 3 — Video Generation

**Current implementation**: Remotion rendering pipeline (P1 — reserved interface, wired but not part of P0 demo scope).

**Rendering workflow**:
1. `@remotion/bundler` bundles the Remotion entry point (cached at module level)
2. `@remotion/renderer` selects the composition (1080×1920, 30fps)
3. Each `TimelineScene` is mapped to a Remotion `Sequence` with frame-accurate positioning
4. Scene rendering is dispatched by `gapHandledBy` strategy:
   - `copywriting` / `packaging` / `aigc` → `TextOverlayScene` (text-focused with packaging tags)
   - `direct_asset` / `reuse` → `ImageCardScene` (image with gradient overlay)
   - `reorder` / default → `TitleCardScene` (title + script text)
5. Output: H.264 MP4 at 30fps, 1080×1920 (portrait)
6. Progress reported via callback (wired to SSE in `POST /api/render/stream`)

**Inputs**: `GeneratedTimeline` object with scenes, scripts, visual directions, and packaging assignments.

**Outputs**: MP4 video file.

> **Model integration point**: The rendering pipeline currently uses template-based scene compositions. A dedicated video generation model (e.g., Seedance) could be integrated to generate actual video content for scenes that lack direct asset matches, replacing the current text-overlay and image-card fallbacks.

---

## 2. Autonomous Implementation vs Third-Party Models

This section clearly separates what is built by the team from what is provided by external AI services.

### Project-Owned Implementation

| Component | Location | Description |
|-----------|----------|-------------|
| **Workflow orchestration** | `apps/api/src/app.ts`, `apps/web/src/contexts/WorkspaceContext.tsx` | Three-page workflow (Parse → Imitate → Edit), streaming-first fallback chain, per-scene editing loop |
| **API integration** | `apps/api/src/providers/openAiCompatibleProvider.ts` | OpenAI-compatible API client with retry, timeout, JSON extraction fallback |
| **Material mapping algorithm** | `apps/api/src/providers/mockProvider.ts` | 4-dimension weighted scoring (explicitSlot + tagOverlap + typeMatch + strength), Jaccard similarity |
| **Structure extraction pipeline** | `apps/api/src/analysis/` | FFmpeg-based metadata extraction, scene detection, audio analysis, shot classification, highlight scoring, segment recommendation |
| **Gap detection & strategy** | `apps/api/src/providers/mockProvider.ts` | Rule-based gap identification (threshold 0.55), 5-strategy selection engine |
| **Timeline construction** | `apps/api/src/providers/mockProvider.ts` | Slot-to-scene conversion, pacing multipliers, version-specific script templates, subtitle density filtering |
| **Schema validation** | `packages/shared/src/schemas.ts`, `apps/api/src/pipeline/generate.ts` | Zod double-validation gate: inputs validated before provider call, outputs validated after |
| **Prompt construction** | `apps/api/src/providers/openAiCompatibleProvider.ts` | Version-specific guides (HIGH-ENERGY / EMOTIONAL / BALANCED), adjustment instruction builder |
| **UI interaction** | `apps/web/src/pages/`, `apps/web/src/components/` | Template switching, brief editing, version selection, scene inspector, per-scene editing, adjustments |
| **Progress tracking** | `apps/web/src/api/client.ts` | SSE streaming parser, fallback chain (streaming → non-streaming → demo fixture) |
| **Safety validation** | `apps/api/src/routes/upload.ts`, `apps/api/src/app.ts` | MIME allowlist, UUID filenames, 200MB limit, structured error handler, cross-platform path handling |
| **Rendering pipeline** | `packages/renderer/` | Remotion compositions, server-side bundling, frame-accurate scene sequencing, SSE progress reporting |
| **I18n** | `apps/web/src/contexts/I18nContext.tsx` | Chinese/English bilingual support (360+ translation keys) |
| **Demo fixtures** | `packages/shared/src/demoCases.ts` | 3 complete end-to-end verification chains covering all template types |

### Third-Party AI Capabilities

| Capability | Current Provider | Interface | Integration Point |
|-----------|-----------------|-----------|-------------------|
| **Video understanding** | OpenAI-compatible API (default `gpt-4.1-mini`) | `AiProvider.analyzeSample()` | `apps/api/src/providers/types.ts` — receives FFmpeg analysis data as text, returns `ViralStructure` |
| **Content reasoning** | OpenAI-compatible API (default `gpt-4.1-mini`) | `AiProvider.generatePlan()` | `apps/api/src/providers/types.ts` — receives structure + brief + materials, returns `GapReport` + `GeneratedTimeline` |
| **Plan adjustment** | OpenAI-compatible API (default `gpt-4.1-mini`) | `AiProvider.adjustPlan()` | `apps/api/src/providers/types.ts` — applies user adjustments to existing plan |

**Provider configuration**: The `AI_PROVIDER` environment variable selects between:
- `mock` (default): Deterministic implementation using template matching and rule-based algorithms. No external API calls. Used for local development and testing.
- `openai-compatible`: Calls any OpenAI-compatible API endpoint. Configured via `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_TEXT_MODEL`, `OPENAI_COMPAT_VISION_MODEL`.

**What the team built vs what external models provide**:
- **Team-built**: All orchestration logic, material scoring algorithms, gap detection rules, timeline construction, schema validation, UI components, rendering pipeline, API infrastructure
- **External models**: Natural language understanding for structure extraction from video metadata, content reasoning for gap resolution strategy, script generation for timeline scenes

---

## 3. Tool Protocol — Execution Flow

### End-to-End Request Flow

```
User Upload (POST /api/upload)
│   MIME allowlist validation
│   UUID filename generation
│   Save to uploads/ directory
│   Response: { filePath, originalName, mimeType, size }
│
▼
FFmpeg Video Analysis (POST /api/analyze-sample)
│   ├── ffprobe: metadata extraction (duration, resolution, FPS, codec)
│   ├── ffmpeg scene filter: shot change detection
│   ├── ffmpeg silencedetect: audio silence segments
│   ├── Heuristic: shot type classification
│   ├── Weighted scoring: highlight detection
│   └── Rule-based: segment-to-phase recommendation
│
▼
AI Structure Extraction (AiProvider.analyzeSample)
│   Input: sampleName + templateId + FFmpeg analysis data
│   Processing: AI model produces ViralStructure JSON
│   Validation: ViralStructureSchema.parse()
│   Output: ViralStructure (slots, pacing, style, explainability)
│
▼
User Input (Frontend)
│   Content brief: title, audience, goal, key message
│   Material assets: type, tags, usable slot IDs, strength
│   Generation options: pacing, subtitle density, version label
│
▼
AI Plan Generation (POST /api/generate/stream)
│   Input: ViralStructure + ContentBrief + MaterialAsset[] + GenerationOptions
│   Processing: AI model produces GapReport + GeneratedTimeline
│   Validation: GapReportSchema.parse() + GeneratedTimelineSchema.parse()
│   Output (SSE stream):
│     → data: { type: "gapReport", payload: GapReport }
│     → data: { type: "scene", payload: TimelineScene }  (×N)
│     → data: { type: "timeline", payload: GeneratedTimeline }
│     → data: { type: "done" }
│
▼
Frontend Fallback Chain
│   1. Try SSE streaming endpoint
│   2. If streaming fails → try non-streaming POST /api/generate
│   3. If API unavailable → use bundled demo fixture data
│
▼
Human Adjustment (POST /api/generate/adjust)
│   Input: original plan + Adjustments (hookStyle, sellingPointOrder, packagingStyle, pacing, endingExpression)
│   Processing: AI model applies adjustments to existing plan
│   Validation: same Zod double-validation gate
│   Output: updated GapReport + GeneratedTimeline
│
▼
Per-Scene Editing (Frontend)
│   User edits: subtitle, voiceover, visual direction, voice tone
│   Individual scene regeneration
│   All changes validated against TimelineSceneSchema
│
▼
Rendering (POST /api/render/stream) — P1
│   Input: GeneratedTimeline
│   Processing: Remotion bundler + renderer
│   Output: H.264 MP4 (1080×1920, 30fps)
│   Progress: SSE events with percentage
```

### Data Handoff Between Stages

| From | To | Data | Schema |
|------|-----|------|--------|
| Upload | FFmpeg Analysis | File path (`filePath`) | — |
| FFmpeg Analysis | AI Structure Extraction | `VideoMetadata` + `SceneBoundary[]` + `AudioAnalysisResult` + `ShotClassification[]` + `HighlightScore[]` + `SegmentRecommendation[]` | `VideoMetadataSchema`, `SceneBoundarySchema` |
| AI Structure Extraction | AI Plan Generation | `ViralStructure` | `ViralStructureSchema` |
| User Input | AI Plan Generation | `ContentBrief` + `MaterialAsset[]` + `GenerationOptions` | `ContentBriefSchema`, `MaterialAssetSchema`, `GenerationOptionsSchema` |
| AI Plan Generation | Frontend | `GapReport` + `GeneratedTimeline` | `GapReportSchema`, `GeneratedTimelineSchema` |
| AI Plan Generation | Rendering | `GeneratedTimeline` | `GeneratedTimelineSchema` |

### Error Handling & Fallback Behavior

| Error Type | Handling |
|-----------|----------|
| Invalid MIME type | Rejected at upload with 400 error, message lists allowed types |
| File too large (>200MB) | Rejected at upload with 413 error |
| FFmpeg not on PATH | Analysis returns partial results; AI provider receives reduced context |
| AI API timeout (30s default) | `AbortController` cancels request, retry with exponential backoff (up to 3 retries) |
| AI API rate limit (429) | Exponential backoff: 1s → 2s → 4s → 8s |
| AI API server error (5xx) | Same retry strategy as rate limits |
| Invalid JSON from AI model | 3-level fallback: raw JSON → fenced code block → brace extraction |
| Zod validation failure | Structured error response with field-level details |
| Streaming endpoint failure | Frontend falls back to non-streaming endpoint |
| Non-streaming endpoint failure | Frontend falls back to bundled demo fixture data |

---

## 4. Safety Boundaries

### Supported Inputs

| Input Type | Formats | Limits |
|-----------|---------|--------|
| Video files | MP4, MOV, WebM, AVI | 200MB max, MIME allowlist enforced |
| Image files | JPEG, PNG, WebP, GIF, SVG | 200MB max |
| Text files | Plain text | 200MB max |
| Content brief | Structured text (title, audience, goal, key message) | No hard limit |
| Material assets | Type + tags + slot IDs + strength score | Validated via `MaterialAssetSchema` |
| Template selection | 3 predefined templates | `local-life-record`, `emotional-minimal`, `knowledge-explainer` |

### Unsupported Inputs

- Videos with no audio stream (audio analysis returns empty results)
- Videos longer than what FFmpeg can process
- Encoded/DRM-protected video files
- Real-time video streams
- URLs (no remote file fetching — all files must be uploaded)
- Non-Latin filenames (may cause FFmpeg issues on some platforms)

### Maximum Processing Scope

- **Video duration**: No hard limit, but analysis time scales with duration
- **Scene boundaries**: No hard limit on detected scenes
- **Structural slots**: Minimum 3 per template (enforced by schema)
- **Material assets**: No hard limit, but matching complexity is O(slots × assets)
- **Concurrent requests**: Limited by Fastify server configuration

### Failure Handling

| Scenario | Behavior |
|----------|----------|
| AI model returns invalid JSON | `extractJson` tries 3 parsing strategies; throws if all fail |
| AI model returns schema-invalid output | Zod validation rejects with detailed error; user sees structured error message |
| AI API unavailable | Frontend falls through to demo fixture data; user can still complete the workflow |
| FFmpeg crashes or times out | Analysis produces partial results; AI provider receives reduced context |
| Upload interrupted | Fastify handles partial uploads; no cleanup needed (UUID filenames prevent conflicts) |
| Rendering fails (P1) | Error event sent via SSE; timeline data remains available for manual editing |

### User-Facing Limitations

**Explicitly stated to users**:
- The system depends on external AI services for structure extraction and plan generation
- Generated output quality is not guaranteed and varies by model, temperature, and input quality
- Some source videos may not be fully understood — FFmpeg provides structural analysis, not semantic content understanding
- Generation results may vary between runs, especially with non-deterministic AI providers
- The system produces an **editable creation plan**, not a final rendered video (P0 scope)
- Remotion rendering is a P1 reserved interface; full MP4 export is pending

**Technical limitations**:
- Mock provider (default) is deterministic and does not call external AI — results are template-based
- Real provider prompts are relatively short; no few-shot examples or chain-of-thought reasoning
- FFmpeg analysis data is injected into provider context but does not directly influence structure decisions in the real provider
- Material matching uses tag text overlap (Jaccard), not ML embeddings or semantic similarity
- Confidence values come from template presets, not from model uncertainty estimation

---

## 5. Capability Boundary Update

### Current Status (Sprint 2)

| Capability | Status | Notes |
|-----------|--------|-------|
| Structure extraction from video metadata | **Implemented (P0)** | FFmpeg analysis + AI provider produces `ViralStructure` |
| Material gap analysis | **Implemented (P0)** | 4-dimension weighted scoring, threshold-based gap detection |
| Timeline generation | **Implemented (P0)** | Structure + brief + materials → executable timeline with scripts |
| Human adjustment | **Implemented (P0)** | Hook, selling points, packaging, pacing, ending overrides |
| Per-scene editing | **Implemented (P0)** | Edit subtitle, voiceover, visual direction per scene |
| Streaming generation | **Implemented (P0)** | SSE with fallback chain (streaming → non-streaming → demo) |
| Schema validation | **Implemented (P0)** | Zod double-validation gate on all AI outputs |
| Bilingual UI | **Implemented (P0)** | Chinese/English (360+ translation keys) |
| MP4 video understanding | **Sprint 2 target** | MP4 processing is the target capability for Sprint 2 and is currently dependent on backend integration status. The system accepts MP4 uploads and runs FFmpeg analysis, but does not perform semantic content understanding of video frames. |
| Semantic content understanding | **Not implemented** | No object detection, face recognition, scene type classification, or CLIP-based reasoning. FFmpeg provides structural/physical analysis only. |
| RAG (Retrieval-Augmented Generation) | **Not implemented** | No vector database, no document retrieval pipeline |
| Multi-agent orchestration | **Not implemented** | Single provider call per step, no multi-agent coordination |
| Rendered video output | **P1 (reserved interface)** | Remotion pipeline is wired and testable but not part of P0 demo scope. System prompt explicitly states "Do not claim rendered video output." |
| Real-time collaboration | **Not implemented** | Single-user workflow |
| Automatic material collection | **Not implemented** | Materials are user-provided |

### What We Do Not Claim

Per [`product-scope.md`](./product-scope.md) and [`capability-boundaries.md`](./capability-boundaries.md):

- ❌ Full video semantic understanding from raw video alone
- ❌ RAG or citation-backed retrieval
- ❌ Multi-agent automatic collaboration
- ❌ Automatic web material collection
- ❌ Completed P0 Remotion export
- ❌ Production-ready video understanding for all formats
- ❌ Universal video compatibility

---

## 6. Demo Cases

### Demo Case 1: Old Town Food Walk → Campus Night Market

**Template**: `local-life-record` (Hometown/local-life visit)

#### Input

**Source video**: `old-town-food-walk.mp4` (31 seconds)
**Target topic**: Campus night market
**Content brief**:
- Title: "把校园夜市拍出家乡烟火气"
- Audience: 大学生（喜欢生活记录和城市散步）
- Goal: 让观众产生想去逛一次的兴趣
- Key message: 夜市最动人的不是摊位多，而是放学后一起慢下来

**Materials provided**:
| ID | Type | Label | Tags | Usable Slots | Strength |
|----|------|-------|------|-------------|----------|
| `asset-night-sign` | image | 夜市入口照片 | 入口, 招牌, 人群 | hook | 0.86 |
| `asset-food-closeup` | video | 烤冷面特写 | 食物, 特写, 手作 | detail | 0.91 |
| `asset-copy-note` | text | 情绪文案 | 情绪, 朋友, 夜晚 | cta | 0.72 |

#### Extracted Structure

```
ViralStructure: 老街烟火气探店结构
Duration: 31s | Template: local-life-record

Slots:
  [hook]        地点钩子    3s   置信度 0.87  "三秒内给出街口、招牌或一句强记忆点"
  [development] 路线展开   10s   置信度 0.81  "用 2 到 3 个移动镜头建立行走路径"
  [proof]       细节特写   12s   置信度 0.84  "用特写证明值得去的原因"
  [cta]         情绪收束    6s   置信度 0.79  "用一句可转发的生活感总结收尾"

Pacing: avg 2.8s/shot
  0s → 0.82 (强地点钩子)
  12s → 0.58 (路线变慢，建立沉浸感)
  23s → 0.76 (细节密集展示)
  31s → 0.38 (情绪收束)

Style: 烟火气, 真实, 轻种草 | 字幕密度: medium
Packaging: 地点标题条, 路线箭头, 卖点卡片
```

#### Transferred Mapping

| Scene | Source Slot | Material | Gap Strategy | Script |
|-------|-----------|----------|-------------|--------|
| 入口钩子 (0-3s) | hook | `asset-night-sign` (direct_asset) | — | "学校旁边这条夜市，最像放学后的家。" |
| 路线补全 (3-13s) | development | `asset-night-sign` (reuse) | **packaging** | "从旧操场拐出来，第一眼看到的不是摊位，是人慢下来的样子。" |
| 细节证明 (13-25s) | proof | `asset-food-closeup` (direct_asset) | — | "烤冷面翻起来的那一下，比任何滤镜都热闹。" |
| 情绪收束 (25-31s) | cta | `asset-copy-note` (copywriting) | **copywriting** | "下课后的十分钟，也可以是今天最松弛的地方。" |

#### Material Gap Analysis

| Gap | Slot | Severity | Strategy | Rationale |
|-----|------|----------|----------|-----------|
| 路线移动镜头 | development | medium | packaging | No walking/movement video available; fill with map-style arrows and text transitions |
| 情绪收束素材 | cta | low | copywriting | Text asset available for emotional closing; use with night scene image |

**Coverage score**: 0.72 (2 of 4 slots have direct asset matches)

#### Completion Strategy

1. **路线展开** → `packaging` strategy: Use entrance image with map-style arrow overlay and text transitions to simulate route movement. Visual direction: "缺少行走视频，用入口图、地图感箭头和文字转场补路线。"
2. **情绪收束** → `copywriting` strategy: Use entrance night scene image at reduced speed with text overlay. Visual direction: "用入口夜景图降速，字幕留白收尾。"

#### Final Generation Path

```
Upload: old-town-food-walk.mp4
  → FFmpeg Analysis: 31s, 4 scene boundaries, 2 silence segments, shot classifications
  → AI Structure Extraction: 4-slot local-life structure with pacing curve
  → User Input: campus night market brief + 3 materials
  → AI Gap Analysis: coverage 0.72, 2 gaps identified (packaging + copywriting strategies)
  → AI Timeline Generation: 4 scenes with scripts, visual directions, packaging
  → Human Adjustment: (optional) hook style, pacing, ending overrides
  → Edit Page: per-scene script/visual editing
  → Final: Editable creation plan with explainable mapping
```

---

### Demo Case 2: Career Skill Blind Box → AI Resume Optimization

**Template**: `knowledge-explainer` (Knowledge/career skill)

#### Input

**Source video**: `career-tip-card.mp4` (42 seconds)
**Target topic**: AI resume optimization
**Content brief**:
- Title: "AI 简历优化的三个误区"
- Audience: 准备实习和校招的学生
- Goal: 让观众保存一套可执行的简历修改流程
- Key message: AI 不是帮你写得更满，而是帮你把证据链写清楚

**Materials provided**:
| ID | Type | Label | Tags | Usable Slots | Strength |
|----|------|-------|------|-------------|----------|
| `asset-resume-screen` | image | 简历截图 | 简历, 截图, 项目 | myth, steps | 0.83 |
| `asset-step-copy` | text | 三步法文案 | 步骤, 文案, 方法论 | steps, cta | 0.88 |

#### Extracted Structure

```
ViralStructure: 职场知识盲盒结构
Duration: 42s | Template: knowledge-explainer

Slots:
  [hook]        知识盲盒开场  4s   置信度 0.90  "用一个反直觉问题制造停留"
  [setup]       误区反转      9s   置信度 0.84  "指出用户常见做法为什么低效"
  [development] 步骤拆解     21s   置信度 0.88  "给出 3 个可复用步骤"
  [cta]         行动总结      8s   置信度 0.82  "用一句话总结可保存动作"

Pacing: avg 2.1s/shot
  0s → 0.90 (问题强开场)
  10s → 0.72 (误区解释)
  30s → 0.80 (步骤快速推进)
  42s → 0.50 (清单收束)

Style: 清晰, 职场, 可保存 | 字幕密度: high
Packaging: 大字标题, 编号步骤, 进度条
```

#### Transferred Mapping

| Scene | Source Slot | Material | Gap Strategy | Script |
|-------|-----------|----------|-------------|--------|
| 反直觉开场 (0-4s) | hook | `asset-resume-screen` (packaging) | **packaging** | "为什么 AI 改过的简历，反而更像模板？" |
| 误区反转 (4-13s) | setup | `asset-resume-screen` (direct_asset) | — | "问题不是写得不够高级，而是项目证据链不够清楚。" |
| 三步拆解 (13-34s) | development | `asset-step-copy` (copywriting) | **copywriting** | "第一写清动作，第二补上结果，第三给出可验证证据。" |
| 行动总结 (34-42s) | cta | `asset-step-copy` (direct_asset) | — | "下次别让 AI 直接重写，先让它追问你的证据。" |

#### Material Gap Analysis

| Gap | Slot | Severity | Strategy | Rationale |
|-----|------|----------|----------|-----------|
| 真人口播镜头 | hook | high | packaging | No talking-head video; use large question card with blurred resume background |
| 步骤可视化 | development | medium | copywriting | Text asset available; use numbered cards with step-by-step text overlay |

**Coverage score**: 0.68 (0 of 4 slots have direct video/image matches for all needs; text assets provide partial coverage)

#### Completion Strategy

1. **知识盲盒开场** → `packaging` strategy: Large question card ("为什么 AI 改过的简历，反而更像模板？") with resume screenshot as blurred background. Visual direction: "大字问题卡，背景用简历截图虚化。"
2. **步骤拆解** → `copywriting` strategy: Three numbered cards entering sequentially, each with a short explanation. Visual direction: "三张编号卡依次进入，每张卡对应一句短解释。"

#### Final Generation Path

```
Upload: career-tip-card.mp4
  → FFmpeg Analysis: 42s, 5 scene boundaries, 3 silence segments, shot classifications
  → AI Structure Extraction: 4-slot knowledge-explainer structure with fast pacing
  → User Input: AI resume optimization brief + 2 materials
  → AI Gap Analysis: coverage 0.68, 2 gaps identified (packaging + copywriting strategies)
  → AI Timeline Generation: 4 scenes with scripts, visual directions, packaging
  → Human Adjustment: (optional) hook style, pacing, ending overrides
  → Edit Page: per-scene script/visual editing
  → Final: Editable creation plan with explainable mapping
```

---

## 7. Schema Validation Architecture

All AI outputs pass through a **Zod double-validation gate** before reaching the frontend:

```
HTTP Request
  → Fastify JSON Schema validation (structural: required fields, types)
    → Zod input validation (semantic: constraints, enums, ranges)
      → AiProvider call
        → Zod output validation (same schemas, provider output side)
          → HTTP Response
```

### Validation Rules

| Boundary | Schemas Applied |
|----------|----------------|
| `analyzeSample` output | `ViralStructureSchema.parse()` |
| `generatePlan` input | `ViralStructureSchema`, `ContentBriefSchema`, `MaterialAssetSchema`, `GenerationOptionsSchema` |
| `generatePlan` output | `GapReportSchema.parse()`, `GeneratedTimelineSchema.parse()` |
| `adjustPlan` input | Same as `generatePlan` input + `Adjustments` |
| `adjustPlan` output | Same as `generatePlan` output |

### Schema Invariants

1. **sourceSlotIds non-empty**: Every `TimelineScene` must have `sourceSlotIds.min(1)` — each generated scene is traceable to a source structure slot
2. **Pre-UI validation**: All data must pass Zod parse before reaching UI state
3. **Schema is single source of truth**: Types are derived via `z.infer`, no manually maintained duplicate definitions

---

## 8. Verification Results

Run the following commands to verify the build:

```bash
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:contracts
corepack pnpm build
```

### Summary

| Item | Details |
|------|---------|
| **Files modified** | `docs/milestone2.md` (new file) |
| **New sections added** | AI Architecture Overview, Autonomous vs Third-Party, Tool Protocol, Safety Boundaries, Capability Boundary Update, Demo Cases, Schema Validation |
| **Capability claims adjusted** | All claims verified against actual codebase; no RAG, multi-agent, semantic understanding, or rendered video claims made |
| **Remaining risks** | Real provider prompt quality not benchmarked; FFmpeg analysis data not directly consumed by real provider prompts; Remotion rendering is P1 only |

### Key Risks & Assumptions

1. **Real provider prompt quality**: The OpenAI-compatible provider uses relatively short prompts without few-shot examples. Production quality depends on the external model's ability to produce valid structured JSON from minimal context.
2. **FFmpeg → AI data flow**: FFmpeg analysis data (shot classifications, highlights, recommendations) is injected into `explainabilityNotes` in mock mode but only mentioned as text in the real provider's prompt. The real provider may not fully leverage this structural signal.
3. **Material matching accuracy**: Mock provider uses Jaccard tag overlap (not ML embeddings). Real provider receives the full material list as JSON and must reason about fit.
4. **Rendering pipeline maturity**: Remotion rendering is wired and testable but not part of the P0 demo scope. Full MP4 export quality depends on issue #8 decision.
5. **Cross-platform FFmpeg**: Scene detection uses platform-specific null devices (`NUL` on Windows, `/dev/null` elsewhere). Analysis reliability depends on FFmpeg version and platform.
