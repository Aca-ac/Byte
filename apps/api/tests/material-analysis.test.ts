import { describe, expect, it } from "vitest";
import { MaterialAssetSchema, type MaterialAsset, type ViralStructure } from "@bod/shared";
import { analyzeMaterialAsset, analyzeMaterials } from "../src/analysis/materialAnalysis";

function asset(overrides: Partial<MaterialAsset>): MaterialAsset {
  return MaterialAssetSchema.parse({
    id: "asset-1",
    type: "image",
    label: "demo.jpg",
    description: "demo.jpg (image/jpeg, 12KB)",
    tags: ["image", "jpg"],
    usableForSlotIds: [],
    strength: 0.5,
    analysisStatus: "pending",
    ...overrides,
  });
}

describe("material analysis", () => {
  it("advances pending assets to ready", () => {
    const result = analyzeMaterialAsset(asset({ analysisStatus: "pending" }));
    expect(result.analysisStatus).toBe("ready");
  });

  it("handles audio without crashing and tags it as non-visual", () => {
    const result = analyzeMaterialAsset(
      asset({ id: "a", type: "audio", label: "bgm.mp3", tags: ["audio", "mp3"] }),
    );
    expect(result.analysisStatus).toBe("ready");
    expect(result.tags).toContain("音频");
  });

  it("maps assets to matching slots when a structure is provided", () => {
    const structure = {
      slots: [
        { id: "slot-1", phase: "proof", requiredAssetTypes: ["image"] },
        { id: "slot-2", phase: "cta", requiredAssetTypes: ["text"] },
      ],
    } as unknown as ViralStructure;
    const result = analyzeMaterialAsset(asset({ type: "image" }), structure);
    expect(result.usableForSlotIds).toContain("slot-1");
  });

  it("enriches filename keywords into tags", () => {
    const result = analyzeMaterialAsset(
      asset({ id: "c", label: "价格优惠卡.png", description: "价格优惠卡 png" }),
    );
    expect(result.tags).toContain("价格");
  });

  it("analyzes a batch and keeps every asset ready", () => {
    const results = analyzeMaterials([
      asset({ id: "1", type: "video", label: "process.mp4" }),
      asset({ id: "2", type: "audio", label: "bgm.mp3" }),
      asset({ id: "3", type: "text", label: "cta.txt" }),
    ]);
    expect(results.every((r) => r.analysisStatus === "ready")).toBe(true);
  });
});
