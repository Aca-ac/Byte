import { describe, expect, it } from "vitest";
import { compactContext } from "../src/providers/promptContext";

describe("bounded prompt context", () => {
  it("retains IDs, constraints and distributed evidence while shortening long descriptions", () => {
    const input = {
      id: "material-123",
      constraints: ["不要改价格", "必须保留 CTA"],
      sourceText: `${"background ".repeat(3000)}转折：新价格 29 元${" middle".repeat(3000)}最终 CTA：到店领取`,
      sourceSlotIds: ["hook", "proof"],
      nested: [{ assetId: "asset-456", description: "word ".repeat(2000) }],
    };
    const compact = compactContext(input, 5000);
    expect(JSON.stringify(compact).length).toBeLessThanOrEqual(5000);
    expect(compact.id).toBe("material-123");
    expect(compact.constraints).toEqual(input.constraints);
    expect(compact.sourceSlotIds).toEqual(input.sourceSlotIds);
    expect(compact.sourceText).toContain("到店领取");
    expect(compact.nested[0].assetId).toBe("asset-456");
  });
  it("rejects contexts whose protected identities cannot fit", () => {
    expect(() =>
      compactContext({ constraints: ["must ".repeat(2000)] }, 100),
    ).toThrow(/budget/i);
  });
});
