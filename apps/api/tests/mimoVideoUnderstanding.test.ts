import { describe, expect, it } from "vitest";
import { VideoUnderstandingOutputSchema } from "@bod/shared";
import { normalizeVideoUnderstandingOutput } from "../src/providers/mimoVideoUnderstanding";

describe("normalizeVideoUnderstandingOutput", () => {
  const input = {
    sampleName: "demo.mp4",
    templateId: "local-life-record" as const,
    durationSeconds: 12,
  };

  it("fills missing id, sampleName, and analyzedAt from input context", () => {
    const normalized = normalizeVideoUnderstandingOutput(
      {
        durationSeconds: 12,
        scenes: [
          {
            sceneIndex: 0,
            startTimeSeconds: 0,
            endTimeSeconds: 12,
            description: "A street food vlog opening shot.",
            objects: ["noodles"],
            actions: ["cooking"],
            onScreenText: [],
          },
        ],
        overallSummary: "A short local food vlog with upbeat pacing.",
        styleNotes: ["warm tone"],
        detectedStructure: {
          estimatedPhases: ["hook", "cta"],
          rhythmPattern: "balanced",
          dominantShotTypes: ["medium"],
        },
        processingNotes: ["from mimo"],
      },
      input,
    );

    expect(() => VideoUnderstandingOutputSchema.parse(normalized)).not.toThrow();
    const parsed = VideoUnderstandingOutputSchema.parse(normalized);
    expect(parsed.sampleName).toBe("demo.mp4");
    expect(parsed.id.length).toBeGreaterThan(0);
    expect(parsed.analyzedAt.length).toBeGreaterThan(0);
  });

  it("creates a fallback scene when MiMo omits scenes", () => {
    const normalized = normalizeVideoUnderstandingOutput(
      {
        summary: "Quick montage of city life.",
      },
      input,
    );

    const parsed = VideoUnderstandingOutputSchema.parse(normalized);
    expect(parsed.scenes).toHaveLength(1);
    expect(parsed.overallSummary.length).toBeGreaterThanOrEqual(8);
  });
});
