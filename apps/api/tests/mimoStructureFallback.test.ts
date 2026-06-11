import { describe, expect, it } from "vitest";
import { VideoUnderstandingOutputSchema } from "@bod/shared";
import { buildViralStructureFromVideoUnderstanding } from "../src/providers/mimoStructureFallback";

describe("buildViralStructureFromVideoUnderstanding", () => {
  it("builds a valid ViralStructure from video understanding", () => {
    const vu = VideoUnderstandingOutputSchema.parse({
      id: "vu-1",
      sampleName: "demo.mp4",
      analyzedAt: new Date().toISOString(),
      durationSeconds: 20,
      scenes: [
        {
          sceneIndex: 0,
          startTimeSeconds: 0,
          endTimeSeconds: 20,
          description: "Night market opening shot with food stalls.",
          objects: ["stall"],
          actions: ["walking"],
          onScreenText: [],
          shotType: "wide",
        },
      ],
      overallSummary: "A short night market food walk with upbeat pacing.",
      styleNotes: ["warm"],
      detectedStructure: {
        estimatedPhases: ["hook", "cta"],
        rhythmPattern: "balanced",
        dominantShotTypes: ["medium"],
      },
      processingNotes: ["test"],
    });

    const structure = buildViralStructureFromVideoUnderstanding({
      videoUnderstanding: vu,
      templateId: "local-life-record",
      sampleName: "demo.mp4",
      durationSeconds: 20,
    });

    expect(structure.templateId).toBe("local-life-record");
    expect(structure.slots.length).toBeGreaterThanOrEqual(3);
    expect(structure.sampleSummary).toContain("night market");
  });
});
