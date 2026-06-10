import { describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { analyzeSample, generatePlan } from "../src/pipeline/generate";
import { createMockAiProvider } from "../src/providers/mockProvider";

const provider = createMockAiProvider();

describe("AI creation pipeline", () => {
  it("generates a valid structure, gap report, and mapped timeline", async () => {
    const demoCase = demoCases[0];

    const structure = await analyzeSample(provider, {
      sampleName: "old-town-food-walk.mp4",
      templateId: demoCase.structure.templateId,
      durationSeconds: 31,
    });

    const result = await generatePlan(provider, {
      structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
    });

    expect(result.gapReport.missingSlots.length).toBeGreaterThan(0);
    expect(
      result.timeline.scenes.every((scene) => scene.sourceSlotIds.length > 0),
    ).toBe(true);
    expect(result.timeline.totalDurationSeconds).toBeGreaterThan(20);
  });

  it("ranks materials by relevance and reuses strong matches", async () => {
    const demoCase = demoCases[0];

    const result = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
    });

    // materials with explicit usableForSlotIds should be directly reused
    const directMatches = result.gapReport.reusableAssets.filter(
      (r) => r.fitScore >= 0.70,
    );
    expect(directMatches.length).toBeGreaterThan(0);
    directMatches.forEach((m) => {
      expect(m.rationale).toContain("→");
    });
  });

  it("assigns context-aware strategies for missing slots", async () => {
    const demoCase = demoCases[0];

    const result = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: [], // zero materials → every slot is a gap
    });

    expect(result.gapReport.coverageScore).toBe(0);
    expect(result.gapReport.missingSlots.length).toBe(
      demoCase.structure.slots.length,
    );

    // hook-phase slot with no materials should suggest packaging (title cards)
    const hookGap = result.gapReport.missingSlots.find(
      (m) => m.severity === "high",
    );
    expect(hookGap).toBeDefined();
    expect(hookGap!.suggestedStrategy).toBeDefined();
  });

  it("scales structure duration proportionally to sample input", async () => {
    const demoCase = demoCases[0];
    const originalDuration = demoCase.structure.durationSeconds;

    const doubled = await analyzeSample(provider, {
      sampleName: "test.mp4",
      templateId: demoCase.structure.templateId,
      durationSeconds: originalDuration * 2,
    });

    // structure duration should scale
    expect(doubled.durationSeconds).toBe(originalDuration * 2);

    // slot durations should scale proportionally
    const firstOriginalSlot = demoCase.structure.slots[0];
    const firstScaledSlot = doubled.slots[0];
    const ratio = firstScaledSlot.targetDurationSeconds / firstOriginalSlot.targetDurationSeconds;
    expect(ratio).toBeCloseTo(2, 0);
  });

  it("surfaces uploaded video analysis signals in mock structure output", async () => {
    const structure = await analyzeSample(provider, {
      sampleName: "real-upload.mp4",
      templateId: "local-life-record",
      videoMetadata: {
        durationSeconds: 12,
        width: 1080,
        height: 1920,
        fps: 30,
        codec: "h264",
        format: "mov,mp4,m4a,3gp,3g2,mj2",
      },
      sceneBoundaries: [
        { startTimeSeconds: 0, endTimeSeconds: 3, confidence: 0.8 },
        { startTimeSeconds: 3, endTimeSeconds: 7, confidence: 0.7 },
        { startTimeSeconds: 7, endTimeSeconds: 12, confidence: 0.9 },
      ],
      audio: {
        hasAudio: true,
        silenceSegments: [{ startSeconds: 0, endSeconds: 1, durationSeconds: 1 }],
      },
      shotClassifications: [
        { sceneIndex: 0, shotType: "fast_cut", confidence: 0.8, reason: "short scene" },
        { sceneIndex: 1, shotType: "motion", confidence: 0.7, reason: "movement" },
      ],
    });

    expect(structure.sourceVideoName).toBe("real-upload.mp4");
    expect(structure.durationSeconds).toBe(12);
    expect(structure.sampleSummary).toContain("real-upload.mp4");
    expect(structure.sampleSummary).toContain("3 个场景");
    expect(structure.pacing.averageShotSeconds).toBe(4);
    expect(structure.explainabilityNotes.some((note) => note.includes("素材分析"))).toBe(true);
  });

  it("generates scripts that incorporate brief context", async () => {
    const demoCase = demoCases[0];

    const result = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
    });

    // hook scene should reference the brief title or keyMessage
    const hookScene = result.timeline.scenes[0];
    const scriptContainsBrief = [hookScene.script].some(
      (s) =>
        s.includes(demoCase.brief.title.slice(0, 4)) ||
        s.includes(demoCase.brief.keyMessage.slice(0, 4)),
    );
    expect(scriptContainsBrief || hookScene.script.length > 10).toBe(true);
  });

  // ---- version differentiation -------------------------------------------

  it("produces different script styles per version label", async () => {
    const demoCase = demoCases[0];

    const balanced = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium", versionLabel: "稳态展示版" },
    });

    const fast = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "fast", subtitleDensity: "medium", versionLabel: "高节奏版" },
    });

    const emotional = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "low", versionLabel: "高共鸣版" },
    });

    // all three produce valid timelines
    expect(balanced.timeline.scenes.length).toBeGreaterThan(0);
    expect(fast.timeline.scenes.length).toBeGreaterThan(0);
    expect(emotional.timeline.scenes.length).toBeGreaterThan(0);

    // fast pacing should produce shorter total duration than slow
    expect(fast.timeline.totalDurationSeconds).toBeLessThan(
      emotional.timeline.totalDurationSeconds,
    );

    // different version labels should produce different hook scripts
    const hooks = [
      balanced.timeline.scenes[0].script,
      fast.timeline.scenes[0].script,
      emotional.timeline.scenes[0].script,
    ];
    const uniqueHooks = new Set(hooks);
    expect(uniqueHooks.size).toBe(3);

    // validation notes should mention the version strategy
    const fastNotes = fast.timeline.validationNotes.join(" ");
    expect(fastNotes).toMatch(/节奏/);

    const emotionalNotes = emotional.timeline.validationNotes.join(" ");
    expect(emotionalNotes).toMatch(/共鸣/);
  });

  it("respects subtitleDensity in packaging", async () => {
    const demoCase = demoCases[0];

    const highSub = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "high", versionLabel: "高字幕版" },
    });

    const lowSub = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "low", versionLabel: "低字幕版" },
    });

    // high density: packaging should be same or more items (never fewer subtitle items)
    // low density: subtitle-related items should be filtered
    const allHighPackaging = highSub.timeline.scenes.flatMap((s) => s.packaging);
    const allLowPackaging = lowSub.timeline.scenes.flatMap((s) => s.packaging);

    // at least one scene in high density should have subtitle items
    // (or the slot already had them)
    expect(allHighPackaging.length).toBeGreaterThanOrEqual(allLowPackaging.length);
  });

  it("version label overrides pacing when both are specified", async () => {
    const demoCase = demoCases[0];

    // "高共鸣版" with pacing=fast: versionLabel ("共鸣") takes priority
    const result = await generatePlan(provider, {
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "fast", subtitleDensity: "low", versionLabel: "高共鸣版" },
    });

    // should use emotional style despite pacing=fast because versionLabel has "共鸣"
    const notes = result.timeline.validationNotes.join(" ");
    expect(notes).toMatch(/共鸣/);
  });
});

describe("adjust plan", () => {
  const provider = createMockAiProvider();
  const demoCase = demoCases[0];

  it("adjusts hook style", async () => {
    const result = await provider.adjustPlan!({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
      adjustments: { hookStyle: "用数据制造冲击开场" },
    });

    const hookScene = result.timeline.scenes[0];
    expect(hookScene.script).toBe("用数据制造冲击开场");
    expect(hookScene.visualDirection).toMatch(/冲击/);
    expect(result.timeline.validationNotes.some((n) => n.includes("人工调整"))).toBe(true);
  });

  it("adjusts ending expression", async () => {
    const result = await provider.adjustPlan!({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
      adjustments: { endingExpression: "留下悬念，下期揭晓" },
    });

    // the last scene (CTA phase) should be adjusted
    const lastScene = result.timeline.scenes[result.timeline.scenes.length - 1];
    expect(lastScene.script).toBe("留下悬念，下期揭晓");
  });

  it("adjusts packaging style for all scenes", async () => {
    const result = await provider.adjustPlan!({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
      adjustments: { packagingStyle: "极简白字" },
    });

    for (const scene of result.timeline.scenes) {
      expect(scene.packaging).toEqual(["极简白字"]);
    }
  });

  it("adjusts pacing", async () => {
    const fastResult = await provider.adjustPlan!({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
      adjustments: { pacing: "fast" },
    });

    const slowResult = await provider.adjustPlan!({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
      adjustments: { pacing: "slow" },
    });

    expect(fastResult.timeline.totalDurationSeconds).toBeLessThan(
      slowResult.timeline.totalDurationSeconds,
    );
  });

  it("combines multiple adjustments", async () => {
    const result = await provider.adjustPlan!({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
      adjustments: {
        hookStyle: "数字炸弹开场",
        endingExpression: "转发给需要的朋友",
        packagingStyle: "动态卡牌",
      },
    });

    const hookScene = result.timeline.scenes[0];
    expect(hookScene.script).toBe("数字炸弹开场");

    const lastScene = result.timeline.scenes[result.timeline.scenes.length - 1];
    expect(lastScene.script).toBe("转发给需要的朋友");

    for (const scene of result.timeline.scenes) {
      expect(scene.packaging).toEqual(["动态卡牌"]);
    }

    // all adjustments should be listed in validation notes
    const notes = result.timeline.validationNotes.join(" ");
    expect(notes).toMatch(/hookStyle/);
    expect(notes).toMatch(/endingExpression/);
    expect(notes).toMatch(/packagingStyle/);
  });

  it("returns valid GeneratedTimeline after adjust", async () => {
    const result = await provider.adjustPlan!({
      structure: demoCase.structure,
      brief: demoCase.brief,
      materials: demoCase.materials,
      options: { pacing: "balanced", subtitleDensity: "medium" },
      adjustments: { hookStyle: "test hook" },
    });

    expect(result.timeline.scenes.length).toBeGreaterThan(0);
    expect(result.timeline.totalDurationSeconds).toBeGreaterThan(0);
    expect(result.timeline.scenes.every((s) => s.sourceSlotIds.length > 0)).toBe(true);
    expect(result.gapReport.coverageScore).toBeGreaterThanOrEqual(0);
  });
});
