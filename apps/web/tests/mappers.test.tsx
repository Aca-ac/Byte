import { describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { mapViralStructureToAnalysisViewModel } from "../src/utils/mappers";

describe("mapViralStructureToAnalysisViewModel", () => {
  it("builds migration guidance from structure fields without generic replacement templates", () => {
    const structure: ViralStructure = {
      ...demoCases[0].structure,
      style: {
        toneKeywords: ["湖边蓝调", "轻松休闲"],
        subtitleDensity: "medium" as const,
        packagingTags: ["招牌字幕", "细节放大"],
      },
      slots: [
        {
          ...demoCases[0].structure.slots[0],
          id: "slot-lake-hook",
          role: "湖面餐车钩子",
          beat: "用 SKYLINE 招牌和湖面水纹建立地点记忆",
          visualNeed: "湖面水纹、蓝色餐车招牌、推近镜头",
          packaging: ["招牌字幕", "轻推镜头"],
          requiredAssetTypes: ["video", "text"],
          confidence: 0.82,
        },
        {
          ...demoCases[0].structure.slots[1],
          id: "slot-food-detail",
          role: "三明治细节证明",
          beat: "用切开三明治和奶酪拉丝证明值得停留",
          visualNeed: "食物近景、手部动作、排队人群",
          packaging: ["细节放大"],
          requiredAssetTypes: ["video", "image"],
          confidence: 0.76,
        },
        {
          ...demoCases[0].structure.slots[2],
          id: "slot-water-cta",
          role: "水边收束",
          beat: "用水边用餐的慢节奏收束情绪",
          visualNeed: "水边座位、顾客用餐、中景",
          packaging: ["留白字幕"],
          requiredAssetTypes: ["video", "audio"],
          confidence: 0.64,
        },
      ],
    };

    const vm = mapViralStructureToAnalysisViewModel(structure);
    const renderedText = [
      ...vm.reusableSlots.map((slot) => slot.transferHint),
      vm.migrationSuggestion.suitableContent,
      ...vm.migrationSuggestion.requiredMaterials,
      ...vm.migrationSuggestion.aiAssistAreas,
    ].join("\n");

    expect(renderedText).toContain("湖面餐车钩子");
    expect(renderedText).toContain("SKYLINE");
    expect(renderedText).toContain("三明治细节证明");
    expect(renderedText).toContain("水边座位");
    expect(renderedText).not.toContain("可替换为你的");
    expect(renderedText).not.toContain("适合湖边蓝调、轻松休闲风格的内容");
  });
});
