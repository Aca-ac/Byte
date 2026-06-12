import { describe, expect, it } from "vitest";
import { KnowledgeCaseSchema } from "@bod/shared";
import { loadKnowledgeCases } from "../src/services/knowledgeCaseStore";

describe("curated knowledge cases", () => {
  it("loads reviewed cases across the PRO-02 target categories", async () => {
    const cases = await loadKnowledgeCases();

    expect(cases.length).toBeGreaterThanOrEqual(25);
    for (const item of cases) {
      expect(() => KnowledgeCaseSchema.parse(item)).not.toThrow();
    }

    const countsByCategory = new Map<string, number>();
    for (const item of cases) {
      countsByCategory.set(
        item.category,
        (countsByCategory.get(item.category) ?? 0) + 1,
      );
    }

    for (const category of ["local-life", "knowledge", "product", "emotional"]) {
      expect(countsByCategory.get(category) ?? 0).toBeGreaterThanOrEqual(3);
    }
  });
});
