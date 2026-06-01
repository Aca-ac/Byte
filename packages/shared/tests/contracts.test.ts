import { describe, expect, it } from "vitest";
import {
  ContentBriefSchema,
  GeneratedTimelineSchema,
  MaterialAssetSchema,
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

  it("accepts every shipped demo brief fixture", () => {
    for (const demoCase of demoCases) {
      expect(() =>
        ContentBriefSchema.parse(demoCase.brief),
      ).not.toThrow();
    }
  });

  it("accepts every shipped demo material fixture", () => {
    for (const demoCase of demoCases) {
      for (const material of demoCase.materials) {
        expect(() =>
          MaterialAssetSchema.parse(material),
        ).not.toThrow();
      }
    }
  });

  it("every demo scene maps back to a slot defined in its structure", () => {
    for (const demoCase of demoCases) {
      const slotIds = new Set(
        demoCase.structure.slots.map((slot) => slot.id),
      );
      for (const scene of demoCase.timeline.scenes) {
        for (const sourceId of scene.sourceSlotIds) {
          expect(slotIds.has(sourceId)).toBe(true);
        }
      }
    }
  });

  it("every demo material usableForSlotIds references existing slots", () => {
    for (const demoCase of demoCases) {
      const slotIds = new Set(
        demoCase.structure.slots.map((slot) => slot.id),
      );
      for (const material of demoCase.materials) {
        for (const slotId of material.usableForSlotIds) {
          expect(slotIds.has(slotId)).toBe(true);
        }
      }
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
