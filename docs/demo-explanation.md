# Sprint 1 Demo Cases — Reviewer Explanation

> Fixture data: [`packages/shared/src/demoCases.ts`](../packages/shared/src/demoCases.ts)
> Contract tests: [`packages/shared/tests/contracts.test.ts`](../packages/shared/tests/contracts.test.ts)
> Schema source of truth: [`packages/shared/src/schemas.ts`](../packages/shared/src/schemas.ts)

## How to Read a Demo Case

Each `DemoCase` in `demoCases.ts` is a self-contained pipeline input/output pair:

```
structure  ──┐
brief      ──┼──▶  generatePlan()  ──▶  timeline + gapReport
materials  ──┘
```

- **structure**: what the AI extracted from a sample video (the "skeleton")
- **brief**: what the user wants to create (the "intent")
- **materials**: what the user can provide (the "assets")
- **timeline**: the final executable plan (the "output")

Every scene in the timeline traces back to a structure slot via `sourceSlotIds`. Every material gap is annotated with `gapHandledBy` showing how it was resolved.

---

## Case 1: 老街烟火气 → 校园夜市

**Template**: `local-life-record` (家乡记录 / 生活探店)

### Structure extracted from sample

Source video: `old-town-food-walk.mp4` (31s)

| Slot | Phase | Role | Beat |
|------|-------|------|------|
| `slot-local-hook` | hook | 地点钩子 | 三秒内给出街口、招牌或一句强记忆点 |
| `slot-local-route` | development | 路线展开 | 用 2-3 个移动镜头建立行走路径 |
| `slot-local-detail` | proof | 细节特写 | 用特写证明值得去的原因 |
| `slot-local-cta` | cta | 情绪收束 | 用一句可转发的生活感总结收尾 |

Rhythm curve: strong hook (0.82) → slow immersion (0.58) → detail burst (0.76) → gentle close (0.38)

### How structure maps to new content

User brief: "把校园夜市拍出家乡烟火气"
- Same 4-slot skeleton, different subject matter
- Hooks from street entrance → night market entrance
- Route from old town alleys → campus walkway
- Detail from food vendor → grilled cold noodles closeup
- CTA from hometown nostalgia → after-class relaxation

### Material gaps detected

| Slot | Status | Score | Reason |
|------|--------|-------|--------|
| hook (入口照片) | ✅ reusable | 0.82 | `asset-night-sign` explicitly mapped + tag match |
| route (行走镜头) | ❌ missing | 0.31 | No video asset with walking/movement tags |
| detail (食物特写) | ✅ reusable | 0.87 | `asset-food-closeup` explicitly mapped + strong quality |
| cta (情绪文案) | ⚠️ partial | 0.54 | `asset-copy-note` mapped but text-only, no visual |

Coverage: 2/4 slots directly covered (50%)

### How gaps are filled

| Gap | Strategy | Implementation |
|-----|----------|----------------|
| route slot | **packaging** | Use night market entrance photo + map-style arrow overlay + text transition to simulate route movement |
| cta slot | **copywriting** | Use copywriting short sentence as the primary content, entrance photo as blurred background |

### Final timeline

4 scenes, 31s total. Scene 2 (route) is the key gap: instead of real walking footage, it uses packaging elements (arrows, short subtitles) layered over the entrance photo to create a sense of movement. Scene 4 uses copywriting to deliver emotional closure without a dedicated visual.

**Live demo talking point**: "Notice how the route slot has no walking video, but the system fills it with packaging — arrows and text transitions. This is the gap handling in action."

---

## Case 2: 职场技能盲盒 → AI 简历优化

**Template**: `knowledge-explainer` (知识科普 / 职场技能)

### Structure extracted from sample

Source video: `career-tip-card.mp4` (42s)

| Slot | Phase | Role | Beat |
|------|-------|------|------|
| `slot-knowledge-hook` | hook | 知识盲盒开场 | 用一个反直觉问题制造停留 |
| `slot-knowledge-myth` | setup | 误区反转 | 指出用户常见做法为什么低效 |
| `slot-knowledge-steps` | development | 步骤拆解 | 给出 3 个可复用步骤 |
| `slot-knowledge-cta` | cta | 行动总结 | 用一句话总结可保存动作 |

Rhythm curve: strong question hook (0.9) → myth explanation (0.72) → fast step progression (0.8) → calm close (0.5)

### How structure maps to new content

User brief: "AI 简历优化的三个误区"
- Same question-myth-steps-action pattern, different topic
- Hook: "为什么 AI 改过的简历，反而更像模板？"
- Myth: common resume mistakes
- Steps: action → result → evidence three-step method
- CTA: "下次别让 AI 直接重写，先让它追问你的证据"

### Material gaps detected

| Slot | Status | Score | Reason |
|------|--------|-------|--------|
| hook (问题卡) | ❌ missing | 0.28 | No video/voice asset for presenter; only has image and text |
| myth (误区反转) | ✅ reusable | 0.79 | `asset-resume-screen` mapped, tag match on "简历" |
| steps (步骤拆解) | ✅ reusable | 0.84 | `asset-step-copy` explicitly mapped + strong quality |
| cta (行动总结) | ⚠️ partial | 0.61 | `asset-step-copy` mapped but same asset as steps |

Coverage: 2/4 slots directly covered (50%)

### How gaps are filled

| Gap | Strategy | Implementation |
|-----|----------|----------------|
| hook slot | **packaging** | Large question card with resume screenshot as blurred background; progress bar overlay to create "knowledge box" feeling |
| cta slot | **direct_asset** | Reuse `asset-step-copy` — the copywriting already contains the closing message |

### Final timeline

4 scenes, 42s total. Scene 1 (hook) has no real presenter footage — it uses a large-font question card with the resume screenshot as background. This is a packaging strategy, not a material match. Scene 4 reuses the step copywriting asset for the closing.

**Live demo talking point**: "The hook slot has zero video assets. The system fills it with a packaging element — a big question card. This is exactly what the gap report recommended."

---

## Case 3: 深夜书桌 → 雨天窗台

**Template**: `emotional-minimal` (情感共鸣 / 极简治愈)

### Structure extracted from sample

Source video: `late-night-desk.mp4` (25s)

| Slot | Phase | Role | Beat |
|------|-------|------|------|
| `slot-emotion-hook` | hook | 情绪问题 | 用一个安静画面和一句短问制造停留 |
| `slot-emotion-develop` | development | 静物承接 | 用两到三个静物镜头缓慢推进情绪 |
| `slot-emotion-proof` | proof | 短句递进 | 用一句手写或字幕短句让情绪落地 |
| `slot-emotion-cta` | cta | 余味结尾 | 用空镜和留白让观众自己接住情绪 |

Rhythm curve: quiet entry (0.6) → slow immersion (0.45) → gentle text touch (0.55) → lingering silence (0.25)

### How structure maps to new content

User brief: "雨天窗台的五分钟安静"
- Same emotion-static-text-silence pattern, different setting
- Hook: desk lamp photo + soft focus + emotion card
- Develop: rain window photo + slow zoom + breathing animation
- Proof: short text "允许自己安静五分钟，不需要理由" + handwriting font
- CTA: desk lamp photo + heavy blur + minimal subtitles

### Material gaps detected

| Slot | Status | Score | Reason |
|------|--------|-------|--------|
| hook (台灯照片) | ✅ reusable | 0.81 | `asset-desk-lamp` explicitly mapped |
| develop (雨窗照片) | ✅ reusable | 0.87 | `asset-rain-window` explicitly mapped + strong quality |
| proof (短句文案) | ⚠️ partial | 0.62 | `asset-short-text` mapped but text-only, no visual |
| cta (余味收束) | ⚠️ partial | 0.58 | Reuses `asset-desk-lamp`, no dedicated closing visual |

Coverage: 2/4 slots directly covered (50%)

### How gaps are filled

| Gap | Strategy | Implementation |
|-----|----------|----------------|
| proof slot | **copywriting** | Use the short text as primary content, desk lamp photo as blurred background, handwriting font with breathing animation |
| cta slot | **packaging** | Desk lamp photo with heavy blur, ultra-low subtitle density, let the silence speak |

### Final timeline

4 scenes, 25s total. This case demonstrates the emotional template's key characteristic: **less is more**. Scene 3 (proof) uses copywriting to deliver the emotional anchor through text alone. Scene 4 (cta) uses packaging to create a sense of lingering quiet — the desk lamp photo is barely visible through the blur, and the subtitles are almost absent.

**Live demo talking point**: "Notice how the emotional template works differently from the knowledge template. Here, gaps are filled with restraint — blur, silence, breathing animations. The system understands that for this content type, adding more would ruin the mood."

---

## Demo Flow for Live Presentation

### Step 1: Show the structure (30s)
- Open the demo case, point to the 4 slots
- "This is what the AI extracted from the sample video — not the content, but the organizational pattern"

### Step 2: Show the materials (20s)
- List the 2-3 assets the user provides
- "These are the actual materials the user has"

### Step 3: Show the gap report (30s)
- Highlight which slots are covered and which are missing
- "The system detected that the route/hook slot has no matching material"
- Point to the suggested strategy (packaging / copywriting / reorder)

### Step 4: Show the timeline (30s)
- Walk through each scene
- For gap-filled scenes: "This scene has no direct material, but the system filled it with packaging — arrows, question cards, text transitions"
- Point to `sourceSlotIds` and `gapHandledBy` fields

### Step 5: Show the validation (10s)
- "Every scene traces back to a source slot. Every output passes Zod schema validation before reaching the UI."

## What This Demo Does NOT Claim

- No real video semantic understanding (we work with metadata/structure features, not raw video content comprehension)
- No production-grade autonomous video output; workflow preview/download artifacts are demo/fallback outputs driven by the timeline protocol
- No RAG or multi-agent orchestration
- Material matching is tag-based, not ML-based
- Gap strategies are rule-based, not learned
- FFmpeg analysis provides structural features (shot type, audio energy, highlight scoring), not semantic content understanding

## Verification

```bash
corepack pnpm test:contracts   # validates all fixtures against schemas
corepack pnpm test             # end-to-end pipeline + API tests
```
