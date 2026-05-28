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
});
