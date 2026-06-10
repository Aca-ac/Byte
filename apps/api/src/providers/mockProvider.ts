import {
  demoCases,
  GapReportSchema,
  GeneratedTimelineSchema,
  type GapReport,
  type GeneratedTimeline,
  type GenerationOptions,
  type MaterialAsset,
  type StructureSlot,
  ViralStructureSchema,
  type ViralStructure,
} from "@bod/shared";
import {
  rankMaterialsForSlot,
  selectStrategy,
  detectVersionStyle,
  type VersionStyle,
  VERSION_SCRIPTS,
} from "./sharedMockUtils";
import type {
  AdjustPlanInput,
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
  GeneratePlanStreamChunk,
} from "./types";

// ── Mock AI Provider ──────────────────────────────────────────
// 确定性 mock 实现，用于本地开发和测试。
// 不调用任何外部 API，而是基于 demoCases 的数据做结构变换。
// 所有函数的输出都经过 Zod schema.parse 校验，确保类型安全。

// ── 结构分析 ─────────────────────────────────────────────────
// 从 demoCases 中按 templateId 匹配一个结构模板，
// 然后用用户输入覆盖 id、sourceVideoName、durationSeconds。
// 如果 templateId 匹配不到，回退到 demoCases[0]。
// 同时集成 FFmpeg 分析数据（shot/audio/highlight）到 explainabilityNotes。

function pickStructure(input: AnalyzeSampleInput, counter: { value: number }): ViralStructure {
  const fixture =
    demoCases.find((item) => item.structure.templateId === input.templateId) ??
    demoCases[0];

  const effectiveDuration =
    input.durationSeconds ??
    input.videoMetadata?.durationSeconds ??
    fixture.structure.durationSeconds;

  const durationRatio =
    effectiveDuration !== fixture.structure.durationSeconds &&
    fixture.structure.durationSeconds > 0
      ? effectiveDuration / fixture.structure.durationSeconds
      : 1;

  const scaledSlots = fixture.structure.slots.map((slot) => ({
    ...slot,
    targetDurationSeconds: Math.max(
      2,
      Math.round(slot.targetDurationSeconds * durationRatio),
    ),
  }));

  const scaledRhythmCurve = fixture.structure.pacing.rhythmCurve.map(
    (point) => ({
      ...point,
      atSecond: Math.round(point.atSecond * durationRatio),
    }),
  );
  const sceneCount = input.sceneBoundaries?.length ?? 0;
  const averageShotSeconds =
    sceneCount > 0
      ? Number((effectiveDuration / sceneCount).toFixed(1))
      : fixture.structure.pacing.averageShotSeconds;
  const rhythmCurve =
    sceneCount >= 2
      ? input.sceneBoundaries!.slice(0, 6).map((scene, index) => {
          const sceneDuration = Math.max(
            0.1,
            scene.endTimeSeconds - scene.startTimeSeconds,
          );
          return {
            atSecond: Math.round(scene.startTimeSeconds),
            intensity: Number(
              Math.min(
                1,
                Math.max(0.25, 1 - sceneDuration / effectiveDuration),
              ).toFixed(2),
            ),
            note: `检测场景 ${index + 1}`,
          };
        })
      : scaledRhythmCurve;
  const sampleSummary =
    input.videoMetadata || sceneCount > 0
      ? [
          `已解析 ${input.sampleName}:`,
          `${Math.round(effectiveDuration)} 秒`,
          sceneCount > 0 ? `${sceneCount} 个场景` : "未检测到明显场景切分",
          input.audio?.hasAudio === false ? "无声轨" : undefined,
          "基于 ffmpeg 结构信号生成，不代表完整语义理解。",
        ]
          .filter(Boolean)
          .join("，")
      : fixture.structure.sampleSummary;

  // Enrich explainability with real analysis data
  const enrichedNotes = [...fixture.structure.explainabilityNotes];

  if (input.shotClassifications && input.shotClassifications.length > 0) {
    const fastCuts = input.shotClassifications.filter((s) => s.shotType === "fast_cut").length;
    const motionShots = input.shotClassifications.filter((s) => s.shotType === "motion").length;
    enrichedNotes.push(
      `素材分析: ${input.shotClassifications.length} 个镜头, ${fastCuts} 快切, ${motionShots} 高运动`,
    );
  }

  if (input.audio) {
    if (input.audio.hasAudio) {
      const silentCount = input.audio.silenceSegments.length;
      enrichedNotes.push(
        `音频分析: 检测到 ${silentCount} 个静音段落`,
      );
    } else {
      enrichedNotes.push("音频分析: 无声轨");
    }
  }

  if (input.recommendations && input.recommendations.length > 0) {
    const hookRecs = input.recommendations.filter((r) => r.suitableFor.includes("hook"));
    const ctaRecs = input.recommendations.filter((r) => r.suitableFor.includes("cta"));
    if (hookRecs.length > 0) {
      enrichedNotes.push(
        `推荐hook片段: scene ${hookRecs.map((r) => r.sceneIndex).join(", ")}`,
      );
    }
    if (ctaRecs.length > 0) {
      enrichedNotes.push(
        `推荐CTA片段: scene ${ctaRecs.map((r) => r.sceneIndex).join(", ")}`,
      );
    }
  }

  if (input.highlights && input.highlights.length > 0) {
    const top = [...input.highlights].sort((a, b) => b.score - a.score).slice(0, 3);
    enrichedNotes.push(
      `高光片段: ${top.map((h) => `scene ${h.sceneIndex} (${h.score})`).join(", ")}`,
    );
  }

  return ViralStructureSchema.parse({
    ...fixture.structure,
    id: `structure-${input.templateId}-${++counter.value}`,
    sourceVideoName: input.sampleName,
    sampleSummary,
    durationSeconds: effectiveDuration,
    slots: scaledSlots,
    pacing: {
      ...fixture.structure.pacing,
      averageShotSeconds,
      rhythmCurve,
    },
    explainabilityNotes: enrichedNotes,
  });
}

// ── 素材缺口报告生成 ──────────────────────────────────────────
// 遍历结构的所有槽位，对每个槽位执行 rankMaterialsForSlot：
//   - 得分 ≥ 0.55 → 归入 reusableAssets（可复用）
//   - 得分 < 0.55  → 归入 missingSlots（缺口），附带补全策略
// 最终 coverageScore = 各槽位最高分之和 / 总槽位数

function buildGapReport(
  structure: ViralStructure,
  materials: MaterialAsset[],
): GapReport {
  const reusableAssets: GapReport["reusableAssets"] = [];
  const missingSlots: GapReport["missingSlots"] = [];
  let totalScore = 0;

  for (const slot of structure.slots) {
    const ranked = rankMaterialsForSlot(slot, materials);
    const best = ranked[0];
    totalScore += best?.score ?? 0;

    if (best && best.score >= 0.55) {
      reusableAssets.push({
        assetId: best.asset.id,
        slotId: slot.id,
        fitScore: best.score,
        rationale: `${best.asset.label} → ${slot.role} (tag overlap ${best.breakdown.tagOverlap.toFixed(2)}, type match ${best.breakdown.typeMatch.toFixed(2)}).`,
      });
    } else {
      const { strategy, note } = selectStrategy(slot, ranked);
      missingSlots.push({
        slotId: slot.id,
        role: slot.role,
        severity:
          slot.phase === "hook" || slot.phase === "cta"
            ? "high"
            : slot.phase === "proof"
              ? "medium"
              : "low",
        reason: note,
        suggestedStrategy: strategy,
      });
    }
  }

  const coverageScore =
    structure.slots.length > 0
      ? Number((totalScore / structure.slots.length).toFixed(2))
      : 0;

  return GapReportSchema.parse({
    id: `gap-${structure.id}`,
    coverageScore,
    missingSlots,
    reusableAssets,
    notes: [
      `Coverage score ${coverageScore} across ${structure.slots.length} slots with ${materials.length} materials.`,
      missingSlots.length === 0
        ? "All slots have sufficient material coverage."
        : `${missingSlots.length} slot(s) need gap handling: ${missingSlots.map((s) => s.suggestedStrategy).join(", ")}.`,
      "Scoring weights: explicit slot mapping 35%, tag overlap 30%, type match 20%, asset strength 15%.",
    ],
  });
}

function buildSceneScript(
  slot: StructureSlot,
  brief: GeneratePlanInput["brief"],
  options: GenerationOptions,
  _assetLabel?: string,
): string {
  const style = detectVersionStyle(options);
  const scripts = VERSION_SCRIPTS[style];
  const templateFn = scripts[slot.phase];
  if (templateFn) return templateFn(brief);
  return `${brief.title} — ${slot.beat}`;
}

// ── 时间线生成 ────────────────────────────────────────────────
// 将结构槽位逐个转换为可执行的 TimelineScene：
//   - 有匹配素材 → 直接使用，gapHandledBy = "direct_asset"
//   - 无匹配素材 → 用补全策略填充 visualDirection，gapHandledBy = 策略名
// 根据 pacing 选项调整每个场景的时长（fast ×0.78 / slow ×1.22）

const SUBTITLE_PACKAGING_KEYWORDS = ["字幕", "标题", "文字", "caption"];

function filterPackagingByDensity(
  packaging: string[],
  density: GenerationOptions["subtitleDensity"],
): string[] {
  if (density === "high") {
    const hasSubtitle = packaging.some((p) =>
      SUBTITLE_PACKAGING_KEYWORDS.some((kw) => p.includes(kw)),
    );
    return hasSubtitle ? packaging : [...packaging, "高密度字幕"];
  }
  if (density === "low") {
    return packaging.filter(
      (p) => !SUBTITLE_PACKAGING_KEYWORDS.some((kw) => p.includes(kw)),
    );
  }
  return packaging;
}

function visualDirectionForVersion(
  baseDirection: string,
  options: GenerationOptions,
): string {
  const style = detectVersionStyle(options);
  if (style === "fast") return `${baseDirection} 快切节奏，信息密度高。`;
  if (style === "emotional") return `${baseDirection} 留白停顿，让情绪沉淀。`;
  return baseDirection;
}

function buildTimeline(
  input: GeneratePlanInput,
  gapReport: GapReport,
): GeneratedTimeline {
  let cursor = 0;
  const reusableMap = new Map(
    gapReport.reusableAssets.map((r) => [r.slotId, r]),
  );
  const missingMap = new Map(
    gapReport.missingSlots.map((m) => [m.slotId, m]),
  );

  const scenes = input.structure.slots.map((slot, index) => {
    const match = reusableMap.get(slot.id);
    const missing = missingMap.get(slot.id);
    const asset = match
      ? input.materials.find((m) => m.id === match.assetId)
      : undefined;

    const pacingMultiplier =
      input.options.pacing === "fast"
        ? 0.78
        : input.options.pacing === "slow"
          ? 1.22
          : 1;

    const durationSeconds = Math.max(
      2,
      Math.round(slot.targetDurationSeconds * pacingMultiplier),
    );

    const script = buildSceneScript(
      slot,
      input.brief,
      input.options,
      asset?.label ?? missing?.suggestedStrategy,
    );

    const rawDirection = asset
      ? `${asset.label}: ${asset.description}`
      : `无直接素材，使用${missing?.suggestedStrategy ?? "packaging"}方式补充${slot.visualNeed}`;

    const packaging = filterPackagingByDensity(
      slot.packaging,
      input.options.subtitleDensity,
    );

    const scene = {
      id: `scene-${index + 1}-${slot.phase}`,
      startSeconds: cursor,
      durationSeconds,
      title: slot.role,
      script,
      visualDirection: visualDirectionForVersion(rawDirection, input.options),
      sourceSlotIds: [slot.id],
      materialAssetIds: asset ? [asset.id] : [],
      packaging,
      gapHandledBy: match
        ? ("direct_asset" as const)
        : (missing?.suggestedStrategy as
            | "reorder"
            | "copywriting"
            | "packaging"
            | "aigc"
            | "reuse"
            | undefined),
    };

    cursor += durationSeconds;
    return scene;
  });

  const style = detectVersionStyle(input.options);
  const styleNotes: Record<VersionStyle, string[]> = {
    balanced: [
      "稳态策略：保持原结构节奏，字幕和包装按默认配置。",
    ],
    fast: [
      "高节奏策略：场景时长压缩至78%，脚本精炼、语气有力，字幕密度提升。",
    ],
    emotional: [
      "高共鸣策略：场景时长拉伸至122%，脚本叙事化、语气柔软，降低字幕干扰，强化情绪留白。",
    ],
  };

  return GeneratedTimelineSchema.parse({
    id: `timeline-${input.brief.id}`,
    title: `${input.brief.title} - ${input.options.versionLabel ?? "标准版"}`,
    totalDurationSeconds: cursor,
    scenes,
    packagingSummary: Array.from(
      new Set(scenes.flatMap((s) => s.packaging)),
    ),
    validationNotes: [
      `每个 scene 都映射回至少一个结构槽位`,
      `素材覆盖率: ${gapReport.coverageScore}`,
      `缺口数量: ${gapReport.missingSlots.length}`,
      ...styleNotes[style],
    ],
  });
}

// ── 人工调整 ──────────────────────────────────────────────────
// 支持用户覆盖 hook 风格、卖点顺序、包装风格、节奏和结尾表达。
// 调整后重新计算时间线，保持 schema 校验。

function mergeAdjustments(
  base: GenerationOptions,
  adjustments: AdjustPlanInput["adjustments"],
): GenerationOptions {
  const merged: GenerationOptions = {
    ...base,
  };
  if (adjustments.pacing) {
    merged.pacing = adjustments.pacing;
  }
  return merged;
}

function applyAdjustments(
  basePlan: GeneratePlanOutput,
  input: GeneratePlanInput,
  adjustments: AdjustPlanInput["adjustments"],
  _style: VersionStyle,
): GeneratePlanOutput {
  const timeline = basePlan.timeline;
  const scenes = timeline.scenes.map((scene) => {
    let { script, visualDirection, packaging } = scene;

    const slot = input.structure.slots.find((s) => s.id === scene.sourceSlotIds[0]);

    // hookStyle → override the hook scene
    if (adjustments.hookStyle && slot?.phase === "hook") {
      script = adjustments.hookStyle;
      visualDirection = `根据 "${adjustments.hookStyle}" 调整开场视觉，强化第一印象。`;
    }

    // endingExpression → override the CTA scene
    if (adjustments.endingExpression && slot?.phase === "cta") {
      script = adjustments.endingExpression;
      visualDirection = `根据 "${adjustments.endingExpression}" 调整结尾表达，收束情绪。`;
    }

    // packagingStyle → override packaging for all scenes
    if (adjustments.packagingStyle) {
      packaging = [adjustments.packagingStyle];
    }

    return { ...scene, script, visualDirection, packaging };
  });

  // sellingPointOrder → reorder development/proof scenes
  if (adjustments.sellingPointOrder && adjustments.sellingPointOrder.length > 0) {
    const order = adjustments.sellingPointOrder;
    const devProofScenes = scenes.filter(
      (s) => {
        const slot = input.structure.slots.find((sl) => sl.id === s.sourceSlotIds[0]);
        return slot?.phase === "development" || slot?.phase === "proof";
      },
    );
    const otherScenes = scenes.filter(
      (s) => {
        const slot = input.structure.slots.find((sl) => sl.id === s.sourceSlotIds[0]);
        return slot?.phase !== "development" && slot?.phase !== "proof";
      },
    );

    // reorder dev/proof scenes based on selling point order keywords
    const reordered = order
      .map((keyword) =>
        devProofScenes.find(
          (s) =>
            s.script.includes(keyword) ||
            s.title.includes(keyword) ||
            s.visualDirection.includes(keyword),
        ),
      )
      .filter((s): s is NonNullable<typeof s> => s != null);

    // append any remaining dev/proof scenes not matched
    for (const s of devProofScenes) {
      if (!reordered.includes(s)) reordered.push(s);
    }

    // rebuild the scene list with recalculated start times
    const allScenes = [...otherScenes, ...reordered];
    allScenes.sort((a, b) => {
      const aIndex = scenes.indexOf(a);
      const bIndex = scenes.indexOf(b);
      // keep original order for non-reordered, insert reordered at dev/proof positions
      const aIsDevProof = devProofScenes.includes(a);
      const bIsDevProof = devProofScenes.includes(b);
      if (aIsDevProof && bIsDevProof) {
        return reordered.indexOf(a) - reordered.indexOf(b);
      }
      return aIndex - bIndex;
    });

    // recalculate start times
    let cursor = 0;
    const rebuiltScenes = allScenes.map((s) => {
      const updated = { ...s, startSeconds: cursor };
      cursor += s.durationSeconds;
      return updated;
    });

    return {
      gapReport: basePlan.gapReport,
      timeline: GeneratedTimelineSchema.parse({
        ...timeline,
        scenes: rebuiltScenes,
        totalDurationSeconds: cursor,
        validationNotes: [
          ...timeline.validationNotes,
          `已应用人工调整: ${Object.keys(adjustments).filter(k => (adjustments as Record<string, unknown>)[k] != null).join(", ")}`,
        ],
      }),
    };
  }

  // recalculate start times after any scene modifications
  let cursor = 0;
  const rebuiltScenes = scenes.map((s) => {
    const updated = { ...s, startSeconds: cursor };
    cursor += s.durationSeconds;
    return updated;
  });

  return {
    gapReport: basePlan.gapReport,
    timeline: GeneratedTimelineSchema.parse({
      ...timeline,
      scenes: rebuiltScenes,
      totalDurationSeconds: cursor,
      validationNotes: [
        ...timeline.validationNotes,
        `已应用人工调整: ${Object.keys(adjustments).filter(k => (adjustments as Record<string, unknown>)[k] != null).join(", ")}`,
      ],
    }),
  };
}

// ── Mock Provider 工厂 ────────────────────────────────────────
// 返回一个符合 AiProvider 契约的 mock 实例。
// analyzeSample → pickStructure（从 demoCases 中取数据 + FFmpeg 分析）
// generatePlan  → buildGapReport + buildTimeline（确定性计算）
// generatePlanStream → 逐场景推送（模拟流式生成）
// adjustPlan    → 合并人工调整后重新生成

export function createMockAiProvider(): AiProvider {
  const counter = { value: 0 };

  return {
    name: "mock",

    async analyzeSample(input) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return pickStructure(input, counter);
    },

    async generatePlan(input): Promise<GeneratePlanOutput> {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const gapReport = buildGapReport(input.structure, input.materials);
      const timeline = buildTimeline(input, gapReport);
      return { gapReport, timeline };
    },

    async *generatePlanStream(
      input: GeneratePlanInput,
    ): AsyncIterable<GeneratePlanStreamChunk> {
      const gapReport = buildGapReport(input.structure, input.materials);
      const timeline = buildTimeline(input, gapReport);

      yield { type: "gapReport", payload: gapReport };

      for (const scene of timeline.scenes) {
        await new Promise((resolve) => setTimeout(resolve, 80));
        yield { type: "scene", payload: scene };
      }

      yield { type: "timeline", payload: timeline };
      yield { type: "done" };
    },

    async adjustPlan(input: AdjustPlanInput): Promise<GeneratePlanOutput> {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const mergedOptions = mergeAdjustments(input.options, input.adjustments);
      const planInput: GeneratePlanInput = {
        structure: input.structure,
        brief: input.brief,
        materials: input.materials,
        options: mergedOptions,
      };
      const basePlan = await this.generatePlan(planInput);
      const style = detectVersionStyle(mergedOptions);
      return applyAdjustments(basePlan, planInput, input.adjustments, style);
    },
  };
}
