import { describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { analyzeSample, generatePlan } from "../src/pipeline/generate";
import { createMockAiProvider } from "../src/providers/mockProvider";

describe("AI creation pipeline", () => {
  it("generates a valid structure, gap report, and mapped timeline with the mock provider", async () => {
    const provider = createMockAiProvider();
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
});
