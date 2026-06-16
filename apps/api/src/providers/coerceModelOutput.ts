// ── Model output repair-and-coerce layer ──────────────────────────
// LLMs rarely emit a deeply nested object that passes a strict Zod schema
// on the first try. Instead of throwing the whole response away on the first
// imperfect field (which silently degrades the product to deterministic
// fallbacks), we best-effort REPAIR the parsed JSON into a schema-valid shape
// using the surrounding context, then validate.
//
// Design rules:
//   - Never fabricate semantic content the model did not provide; only fill
//     structural gaps (ids, enum normalization, min-length padding from
//     context, array shape) so genuine model wording survives validation.
//   - If a response is so broken it cannot be salvaged, the coercer still
//     throws so the caller's honest deterministic fallback runs.

import {
  ContentBriefSchema,
  GapReportSchema,
  GeneratedTimelineSchema,
  MaterialUnderstandingOutputSchema,
  ViralStructureSchema,
  cleanDisplayText,
  type ContentBrief,
  type GapReport,
  type GeneratedTimeline,
  type GenerationRoute,
  type MaterialAsset,
  type MaterialUnderstandingOutput,
  type TemplateId,
  type ViralStructure,
} from "@bod/shared";

// ── primitive coercion helpers ─────────────────────────────────────

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Clean a model string and guarantee a minimum length, padding from fallback. */
function str(value: unknown, fallback: string, minLength = 1): string {
  const cleaned =
    typeof value === "string" || typeof value === "number"
      ? cleanDisplayText(String(value))
      : "";
  if (cleaned.length >= minLength) return cleaned;
  const fb = cleanDisplayText(fallback) || fallback;
  if (fb.length >= minLength) return fb;
  // Last resort: pad so the value is structurally valid without inventing meaning.
  return (fb + "　").padEnd(minLength, "·");
}

function num(
  value: unknown,
  fallback: number,
  opts: { min?: number; max?: number; positive?: boolean } = {},
): number {
  let n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  if (opts.positive && n <= 0) n = fallback > 0 ? fallback : 1;
  if (opts.min !== undefined) n = Math.max(opts.min, n);
  if (opts.max !== undefined) n = Math.min(opts.max, n);
  return n;
}

function clamp01(value: unknown, fallback: number): number {
  return num(value, fallback, { min: 0, max: 1 });
}

function stringArray(value: unknown): string[] {
  return asArray(value)
    .map((item) => cleanDisplayText(typeof item === "string" ? item : String(item ?? "")))
    .filter((item) => item.length > 0);
}

function pickEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = typeof value === "string" ? value.trim() : "";
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

const PHASES = ["hook", "setup", "development", "proof", "transition", "cta"] as const;
const ASSET_TYPES = ["video", "image", "text", "audio"] as const;
const DENSITIES = ["low", "medium", "high"] as const;
const SEVERITIES = ["low", "medium", "high"] as const;
const STRATEGIES = ["reorder", "copywriting", "packaging", "aigc", "reuse"] as const;
const GAP_HANDLERS = [
  "direct_asset",
  "reorder",
  "copywriting",
  "packaging",
  "aigc",
  "reuse",
] as const;

/** Locate a named sub-object whether the model nested it or returned it raw. */
function locate(raw: Record<string, unknown>, key: string, marker: string): Record<string, unknown> {
  const nested = asRecord(raw[key]);
  if (Object.keys(nested).length > 0) return nested;
  // The model may have returned the inner object at the top level.
  if (marker in raw) return raw;
  return nested;
}

// ── ViralStructure (analyze-sample) ────────────────────────────────

export function coerceViralStructure(
  raw: unknown,
  ctx: { templateId: TemplateId; sampleName: string; durationSeconds?: number },
): ViralStructure {
  const root = asRecord(raw);
  const duration = num(root.durationSeconds, ctx.durationSeconds ?? 24, { positive: true });

  const rawSlots = asArray(root.slots);
  // Repair imperfect output, but do not fabricate a structure from nothing:
  // an empty response should fall through to the grounded fallback builder.
  if (rawSlots.length === 0) {
    throw new Error("Model structure output contained no slots to repair.");
  }
  const slotCount = Math.max(3, rawSlots.length);
  const slots = Array.from({ length: slotCount }).map((_, index) => {
    const slot = asRecord(rawSlots[index]);
    const phase = pickEnum(slot.phase, PHASES, PHASES[Math.min(index, PHASES.length - 1)]);
    const requiredAssetTypes = (() => {
      const types = asArray(slot.requiredAssetTypes)
        .map((t) => pickEnum(t, ASSET_TYPES, "video"))
        .filter((t, i, arr) => arr.indexOf(t) === i);
      return types.length > 0 ? types : (["video"] as ("video" | "image" | "text" | "audio")[]);
    })();
    const packaging = stringArray(slot.packaging);
    return {
      id: str(slot.id, `slot-${phase}-${index + 1}`),
      phase,
      role: str(slot.role, `${phase} 片段`, 2),
      beat: str(slot.beat, str(slot.role, "结构节拍", 2), 2),
      targetDurationSeconds: num(slot.targetDurationSeconds, Math.max(2, Math.round(duration / slotCount)), {
        positive: true,
      }),
      visualNeed: str(slot.visualNeed, str(slot.beat, "画面需求", 2), 2),
      requiredAssetTypes,
      packaging: packaging.length > 0 ? packaging : [`${phase} 包装`],
      audioCue: typeof slot.audioCue === "string" && slot.audioCue.trim() ? cleanDisplayText(slot.audioCue) : undefined,
      confidence: clamp01(slot.confidence, 0.7),
    };
  });

  const rawCurve = asArray(asRecord(root.pacing).rhythmCurve);
  const curve = (rawCurve.length >= 2 ? rawCurve : [{}, {}]).map((point, index) => {
    const p = asRecord(point);
    return {
      atSecond: num(p.atSecond, Math.round((duration / Math.max(1, rawCurve.length || 2)) * index), {
        min: 0,
      }),
      intensity: clamp01(p.intensity, 0.5),
      note: str(p.note, slots[index % slots.length]?.role ?? "节奏点", 1),
    };
  });

  const style = asRecord(root.style);
  const toneKeywords = stringArray(style.toneKeywords);
  const summary = str(root.sampleSummary, `${ctx.sampleName} 的结构解析摘要`, 8);
  const notes = stringArray(root.explainabilityNotes);

  return ViralStructureSchema.parse({
    id: str(root.id, `structure-${ctx.templateId}-${Date.now()}`),
    title: str(root.title, `${ctx.sampleName} 结构`, 2),
    templateId: ctx.templateId,
    sourceVideoName: str(root.sourceVideoName, ctx.sampleName, 1),
    sampleSummary: summary,
    durationSeconds: duration,
    slots,
    pacing: {
      averageShotSeconds: num(asRecord(root.pacing).averageShotSeconds, Math.max(1, duration / slots.length), {
        positive: true,
      }),
      rhythmCurve: curve,
    },
    style: {
      toneKeywords: toneKeywords.length > 0 ? toneKeywords : ["真实记录"],
      subtitleDensity: pickEnum(style.subtitleDensity, DENSITIES, "medium"),
      packagingTags: stringArray(style.packagingTags),
    },
    explainabilityNotes: notes.length > 0 ? notes : ["基于模型输出生成的结构解析。"],
  });
}

// ── ContentBrief (brief-completion) ────────────────────────────────

export function coerceBriefCompletion(
  raw: unknown,
  fallback: { brief: ContentBrief; assumptions: string[] },
): { brief: ContentBrief; assumptions: string[] } {
  const root = asRecord(raw);
  const briefObj = locate(root, "brief", "title");
  const fb = fallback.brief;

  const brief = ContentBriefSchema.parse({
    id: str(briefObj.id, fb.id, 1),
    templateId: pickEnum(
      briefObj.templateId,
      ["local-life-record", "emotional-minimal", "knowledge-explainer"] as const,
      fb.templateId,
    ),
    title: str(briefObj.title, fb.title, 2),
    audience: str(briefObj.audience, fb.audience, 2),
    goal: str(briefObj.goal, fb.goal, 2),
    keyMessage: str(briefObj.keyMessage, fb.keyMessage, 2),
    sourceText: str(briefObj.sourceText, fb.sourceText, 2),
    constraints: stringArray(briefObj.constraints),
  });

  const assumptions = stringArray(root.assumptions);
  return {
    brief,
    assumptions: assumptions.length > 0 ? assumptions : fallback.assumptions,
  };
}

// ── MaterialUnderstanding ──────────────────────────────────────────

export function coerceMaterialUnderstanding(
  raw: unknown,
  ctx: { structure: ViralStructure; materials: MaterialAsset[] },
): MaterialUnderstandingOutput {
  const root = asRecord(raw);
  const validAssetIds = new Set(ctx.materials.map((m) => m.id));
  const validSlotIds = new Set(ctx.structure.slots.map((s) => s.id));
  const firstSlotId = ctx.structure.slots[0]?.id ?? "slot-1";

  const analyzedMaterials = asArray(root.analyzedMaterials)
    .map((item) => {
      const m = asRecord(item);
      const assetId = str(m.assetId, "", 1);
      if (!validAssetIds.has(assetId)) return null;
      const slotId = validSlotIds.has(str(m.slotId, "", 1)) ? str(m.slotId, firstSlotId, 1) : firstSlotId;
      return {
        assetId,
        slotId,
        relevanceScore: clamp01(m.relevanceScore, 0.5),
        reasoning: str(m.reasoning, "素材与该结构槽位相关。", 2),
        suggestedUse: str(m.suggestedUse, "用于该结构槽位的画面或字幕。", 2),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const materialGaps = asArray(root.materialGaps)
    .map((item) => {
      const g = asRecord(item);
      const slotId = str(g.slotId, firstSlotId, 1);
      const slot = ctx.structure.slots.find((s) => s.id === slotId);
      return {
        slotId,
        slotRole: str(g.slotRole, slot?.role ?? "结构槽位", 1),
        reason: str(g.reason, "当前素材无法直接覆盖该槽位。", 2),
      };
    });

  return MaterialUnderstandingOutputSchema.parse({
    id: str(root.id, `material-understanding-${Date.now()}`),
    analyzedMaterials,
    coverageAssessment: str(root.coverageAssessment, "已根据素材类型、标签与结构槽位评估覆盖情况。", 2),
    coverageScore: clamp01(
      root.coverageScore,
      ctx.structure.slots.length > 0
        ? Number((analyzedMaterials.length / ctx.structure.slots.length).toFixed(2))
        : 0,
    ),
    materialGaps,
    recommendations: (() => {
      const recs = stringArray(root.recommendations);
      return recs.length > 0 ? recs : ["对缺口槽位优先使用字幕包装或 AI 生成补足。"];
    })(),
  });
}

// ── TransferPlan: { gapReport, timeline } ──────────────────────────

export function coerceTransferPlan(
  raw: unknown,
  ctx: { structure: ViralStructure; materialIds: string[] },
): { gapReport: GapReport; timeline: GeneratedTimeline } {
  const root = asRecord(raw);
  const slotIds = ctx.structure.slots.map((s) => s.id);
  const fallbackSlot = slotIds[0] ?? "slot-1";
  const validAssetIds = new Set(ctx.materialIds);

  // timeline ----------------------------------------------------------
  const timelineObj = locate(root, "timeline", "scenes");
  // Cap at 7 scenes: a 15-30s short video does not need more, and the
  // downstream StoryboardDraftSchema enforces a max of 7. Without this cap a
  // longer model timeline would fail storyboard validation and bounce the whole
  // pipeline back to the deterministic fallback.
  const rawScenes = asArray(timelineObj.scenes).slice(0, 7);
  // No scenes => the model gave us nothing to repair; let the deterministic
  // multi-scene planner produce a better plan than a single stub scene.
  if (rawScenes.length === 0) {
    throw new Error("Model transfer plan contained no timeline scenes to repair.");
  }
  let cursor = 0;
  const scenes = rawScenes.map((item, index) => {
    const s = asRecord(item);
    const duration = num(s.durationSeconds, 5, { positive: true });
    const start = num(s.startSeconds, cursor, { min: 0 });
    cursor = start + duration;
    const sourceSlotIds = (() => {
      const ids = stringArray(s.sourceSlotIds).filter((id) => slotIds.includes(id));
      if (ids.length > 0) return ids;
      const mapped = slotIds[index % Math.max(1, slotIds.length)] ?? fallbackSlot;
      return [mapped];
    })();
    const materialAssetIds = stringArray(s.materialAssetIds).filter((id) => validAssetIds.has(id));
    const packaging = stringArray(s.packaging);
    const title = str(s.title, `片段 ${index + 1}`, 1);
    return {
      id: str(s.id, `scene-${index + 1}`),
      startSeconds: start,
      durationSeconds: duration,
      title,
      script: str(s.script, title, 2),
      visualDirection: str(s.visualDirection, title, 2),
      sourceSlotIds,
      materialAssetIds,
      packaging: packaging.length > 0 ? packaging : ["标准包装"],
      gapHandledBy:
        typeof s.gapHandledBy === "string"
          ? pickEnum(s.gapHandledBy, GAP_HANDLERS, "packaging")
          : undefined,
    };
  });

  const timeline = GeneratedTimelineSchema.parse({
    id: str(timelineObj.id, `timeline-${Date.now()}`),
    title: str(timelineObj.title, str(ctx.structure.title, "迁移时间线", 2), 2),
    totalDurationSeconds: num(timelineObj.totalDurationSeconds, cursor || 20, { positive: true }),
    scenes,
    packagingSummary: stringArray(timelineObj.packagingSummary),
    validationNotes: stringArray(timelineObj.validationNotes),
  });

  // gapReport ---------------------------------------------------------
  const gapObj = locate(root, "gapReport", "missingSlots");
  const missingSlots = asArray(gapObj.missingSlots).map((item) => {
    const g = asRecord(item);
    const slotId = slotIds.includes(str(g.slotId, "", 1)) ? str(g.slotId, fallbackSlot, 1) : fallbackSlot;
    const slot = ctx.structure.slots.find((s) => s.id === slotId);
    return {
      slotId,
      role: str(g.role, slot?.role ?? "结构槽位", 1),
      severity: pickEnum(g.severity, SEVERITIES, "medium"),
      reason: str(g.reason, "该槽位缺少可直接使用的素材。", 2),
      suggestedStrategy: pickEnum(g.suggestedStrategy, STRATEGIES, "packaging"),
    };
  });
  const reusableAssets = asArray(gapObj.reusableAssets)
    .map((item) => {
      const a = asRecord(item);
      const assetId = str(a.assetId, "", 1);
      if (!validAssetIds.has(assetId)) return null;
      const slotId = slotIds.includes(str(a.slotId, "", 1)) ? str(a.slotId, fallbackSlot, 1) : fallbackSlot;
      return {
        assetId,
        slotId,
        fitScore: clamp01(a.fitScore, 0.6),
        rationale: str(a.rationale, "素材可复用于该结构槽位。", 2),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const gapReport = GapReportSchema.parse({
    id: str(gapObj.id, `gap-${Date.now()}`),
    coverageScore: clamp01(
      gapObj.coverageScore,
      slotIds.length > 0 ? Number((reusableAssets.length / slotIds.length).toFixed(2)) : 0,
    ),
    missingSlots,
    reusableAssets,
    notes: stringArray(gapObj.notes),
  });

  return { gapReport, timeline };
}

// ── Scene route orchestration (LLM as workflow director) ───────────
// The model chooses one generation route per scene from a fixed catalogue.
// We normalize the route to the GenerationRoute enum, drop entries for scene
// ids that do not exist (so a hallucinated id can't poison the plan), and keep
// only a concise seedance prompt for the scenes that asked for AI footage.

export interface SceneRoutePlan {
  sceneId: string;
  route: GenerationRoute;
  reason: string;
  /** Concise visual prompt for seedance-video scenes (<=120 chars). */
  seedancePrompt?: string;
}

// "hybrid" is intentionally excluded: it requires structured params.subRoutes,
// so we never let the free-form route plan select it as a primary route.
const LLM_SELECTABLE_ROUTES = [
  "material-reuse",
  "crop-zoom",
  "subtitle-packaging",
  "dynamic-card",
  "seedance-video",
  "remotion-composite",
  "hyperframes-html",
] as const satisfies readonly GenerationRoute[];

export function coerceSceneRoutes(
  raw: unknown,
  ctx: { sceneIds: string[] },
): SceneRoutePlan[] {
  const root = asRecord(raw);
  const rawRoutes = Array.isArray(raw)
    ? raw
    : asArray(root.routes ?? root.scenes ?? root.generationRoutes ?? root.scenePlans);
  const validSceneIds = new Set(ctx.sceneIds);
  const seen = new Set<string>();
  const plans: SceneRoutePlan[] = [];

  for (const item of rawRoutes) {
    const r = asRecord(item);
    const sceneId = str(r.sceneId, "", 1);
    if (!validSceneIds.has(sceneId) || seen.has(sceneId)) continue;
    seen.add(sceneId);
    const route = pickEnum(r.route, LLM_SELECTABLE_ROUTES, "remotion-composite");
    const seedancePrompt =
      route === "seedance-video"
        ? cleanDisplayText(typeof r.seedancePrompt === "string" ? r.seedancePrompt : "").slice(0, 120)
        : "";
    plans.push({
      sceneId,
      route,
      reason: str(r.reason, `模型为该镜头选择「${route}」路线`, 2),
      ...(seedancePrompt.length > 0 ? { seedancePrompt } : {}),
    });
  }

  // An empty/garbage route plan should let the deterministic router decide
  // rather than silently forcing a single route onto every scene.
  if (plans.length === 0) {
    throw new Error("Model route plan contained no usable scene routes to repair.");
  }
  return plans;
}
