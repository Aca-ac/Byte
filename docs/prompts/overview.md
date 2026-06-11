# Prompt Registry — Overview

> Architecture: [`../milestone2.md`](../milestone2.md)
> Prompt contract (legacy): [`../prompt-contract.md`](../prompt-contract.md)
> Structure protocol: [`../structure-protocol.md`](../structure-protocol.md)

## Purpose

This registry is the **single source of truth** for all AI prompt definitions in ByteDance OneDragon. It centralizes prompt templates that were previously scattered across individual provider implementations, enabling:

- Consistent prompt wording across mock and real providers
- Versioned prompt evolution without breaking contracts
- Input/output schema documentation for each prompt
- Validation rules and fallback behavior documentation
- Testable fixtures that verify schema compliance

## Registry Structure

```
docs/prompts/
├── overview.md                          ← this file
├── sample-video-understanding.md        ← MiMo: video → scene descriptions
├── structure-analysis.md                ← MiMo: scene descriptions → ViralStructure
├── material-understanding.md            ← DeepSeek: materials + structure → coverage
├── transfer-planning.md                 ← DeepSeek: structure + coverage → timeline
├── seedance-generation.md               ← Seedance: timeline → video generation
└── fixtures/
    ├── demo-case-1.md                   ← Old town food walk → Campus night market
    └── demo-case-2.md                   ← Career skill blind box → AI resume
```

## Pipeline Position

```
┌─────────────────────────────────────────────────────────────────────┐
│ Step 1: Sample Video Understanding                                  │
│ Model: MiMo (mimo-v2.5)                                            │
│ Prompt: sample-video-understanding.md                               │
│ Input: video file + metadata + templateId                           │
│ Output: VideoUnderstandingOutput                                    │
├─────────────────────────────────────────────────────────────────────┤
│ Step 2: Structure Analysis                                          │
│ Model: MiMo (mimo-v2.5)                                            │
│ Prompt: structure-analysis.md                                       │
│ Input: VideoUnderstandingOutput + templateId                        │
│ Output: ViralStructure                                              │
├─────────────────────────────────────────────────────────────────────┤
│ Step 3: Material Understanding                                      │
│ Model: DeepSeek (deepseek-chat)                                     │
│ Prompt: material-understanding.md                                   │
│ Input: MaterialAsset[] + ViralStructure + ContentBrief              │
│ Output: MaterialUnderstandingOutput                                 │
├─────────────────────────────────────────────────────────────────────┤
│ Step 4: Transfer Planning                                           │
│ Model: DeepSeek (deepseek-chat)                                     │
│ Prompt: transfer-planning.md                                        │
│ Input: ViralStructure + ContentBrief + MaterialUnderstandingOutput  │
│ Output: GapReport + GeneratedTimeline                               │
├─────────────────────────────────────────────────────────────────────┤
│ Step 5: Seedance Video Generation                                   │
│ Model: doubao-seedance-1-5-pro-251215                               │
│ Prompt: seedance-generation.md                                      │
│ Input: GeneratedTimeline scenes                                     │
│ Output: SeedanceTaskStatus (async job)                              │
└─────────────────────────────────────────────────────────────────────┘
```

## Model Responsibility Matrix

| Model | Responsible For | Not Responsible For |
|-------|----------------|---------------------|
| **MiMo (mimo-v2.5)** | Video understanding, scene extraction, timeline extraction, visual element detection | Final planning, video generation, material analysis |
| **DeepSeek (deepseek-chat)** | Reasoning, material-to-slot mapping, transfer strategy, gap analysis, timeline planning | Video generation, video understanding |
| **Seedance (`doubao-seedance-1-5-pro-251215`)** | 4-12s MP4 generation from text plus optional image | Reasoning, material analysis, transfer planning |

## Prompt Versioning

Prompts follow a `name:vN` versioning scheme:

```
sample-video-understanding:v1
structure-analysis:v1
material-understanding:v1
transfer-planning:v1
seedance-generation:v2
```

Rules:
- **Patch changes** (typo fixes, formatting): same version number, update date
- **Minor changes** (added optional fields, improved instructions): bump minor (v1 → v2)
- **Breaking changes** (output schema changes, required field additions): bump major (v1 → v2)
- All prompt documents include a version header and last-updated date

## Source Code Mapping

| Prompt Document | Source Code Location | System Prompt Location |
|----------------|---------------------|----------------------|
| sample-video-understanding | `apps/api/src/prompts/templates.ts` → `buildVideoUnderstandingPrompt()` | `apps/api/src/prompts/templates.ts` → `MIMO_SYSTEM_PROMPT` |
| structure-analysis | `apps/api/src/prompts/templates.ts` → `buildStructureAnalysisPrompt()` | Same as above |
| material-understanding | `apps/api/src/prompts/templates.ts` → `buildMaterialUnderstandingPrompt()` | `apps/api/src/prompts/templates.ts` → `DEEPSEEK_SYSTEM_PROMPT` |
| transfer-planning | `apps/api/src/prompts/templates.ts` → `buildTransferPlanningPrompt()` | Same as above |
| seedance-generation | `apps/api/src/pipeline/orchestrator.ts` → `buildVideoGenerationPrep()` | N/A (direct API call) |

## Shared HTTP Client

All real providers use `apps/api/src/providers/httpClient.ts` for:
- Exponential backoff retry (429, 5xx): 1s → 2s → 4s → 8s, max 3 retries
- Configurable timeout via `AbortController` (default 30s, MiMo/DeepSeek use 60s)
- JSON extraction with 3-level fallback: raw JSON → fenced code block → brace extraction
