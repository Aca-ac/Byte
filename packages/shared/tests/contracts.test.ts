import { describe, expect, it } from "vitest";
import {
  GeneratedTimelineSchema,
  ViralStructureSchema,
  demoCases,
} from "../src/index";

describe("structure protocol contracts", () => {
  it("accepts every shipped demo structure and timeline fixture", () => {
    for (const demoCase of demoCases) {
      expect(() =>
        ViralStructureSchema.parse(demoCase.structure),
      ).not.toThrow();
      expect(() =>
        GeneratedTimelineSchema.parse(demoCase.timeline),
      ).not.toThrow();
    }
  });

  it("rejects generated timelines without mapped source slots", () => {
    const invalidTimeline = {
      id: "timeline-invalid",
      title: "Invalid",
      totalDurationSeconds: 12,
      scenes: [
        {
          id: "scene-1",
          startSeconds: 0,
          durationSeconds: 6,
          title: "Missing mapping",
          script: "This should fail",
          visualDirection: "No slot mapping",
          sourceSlotIds: [],
          packaging: [],
        },
      ],
      packagingSummary: [],
      validationNotes: [],
    };

    expect(() => GeneratedTimelineSchema.parse(invalidTimeline)).toThrow();
  });
});
