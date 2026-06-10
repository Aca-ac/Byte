import { describe, expect, it } from "vitest";
import {
  StructureExperienceCaseSchema,
  findStructureExperienceCases,
  structureExperienceCases,
} from "../src/index";

describe("structure experience library", () => {
  it("ships a curated first batch of valid experience cases", () => {
    expect(structureExperienceCases.length).toBeGreaterThanOrEqual(10);
    expect(structureExperienceCases.length).toBeLessThanOrEqual(30);

    for (const experienceCase of structureExperienceCases) {
      expect(() =>
        StructureExperienceCaseSchema.parse(experienceCase),
      ).not.toThrow();
      expect(experienceCase.commonGaps.length).toBeGreaterThan(0);
      expect(experienceCase.suggestions.length).toBeGreaterThan(0);
    }
  });

  it("ranks local-life storefront cases for visit-style content", () => {
    const matches = findStructureExperienceCases({
      templateId: "local-life-record",
      contentTags: ["night market", "storefront", "food", "walk route"],
      goal: "drive offline visit",
      materialTypes: ["image", "video"],
      limit: 3,
    });

    expect(matches).toHaveLength(3);
    expect(matches[0].case.templateId).toBe("local-life-record");
    expect(matches[0].matchedTags).toEqual(
      expect.arrayContaining(["storefront"]),
    );
    expect(matches[0].score).toBeGreaterThan(matches[2].score);
  });

  it("uses material types when ranking knowledge explainer cases", () => {
    const matches = findStructureExperienceCases({
      templateId: "knowledge-explainer",
      contentTags: ["resume", "step", "screen recording"],
      goal: "save and follow",
      materialTypes: ["text", "image"],
      limit: 2,
    });

    expect(matches[0].case.templateId).toBe("knowledge-explainer");
    expect(matches[0].case.requiredAssetTypes).toEqual(
      expect.arrayContaining(["text"]),
    );
    expect(matches[0].reason.length).toBeGreaterThan(10);
  });
});
