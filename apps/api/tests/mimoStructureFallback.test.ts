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

  it("derives fallback slots and style from actual video understanding instead of fixture slots", () => {
    const vu = VideoUnderstandingOutputSchema.parse({
      id: "vu-lake",
      sampleName: "lake.mp4",
      analyzedAt: "2026-06-11T00:00:00.000Z",
      durationSeconds: 24,
      scenes: [
        {
          sceneIndex: 0,
          startTimeSeconds: 0,
          endTimeSeconds: 5,
          description: "镜头从湖面水纹推向蓝色餐车招牌，字幕写着 SKYLINE。",
          objects: ["湖面", "蓝色餐车", "SKYLINE 招牌"],
          actions: ["推近招牌"],
          onScreenText: ["SKYLINE"],
          shotType: "motion",
        },
        {
          sceneIndex: 1,
          startTimeSeconds: 5,
          endTimeSeconds: 12,
          description: "店员把三明治切开，奶酪拉丝，镜头切到排队人群。",
          objects: ["三明治", "奶酪", "排队人群"],
          actions: ["切开食物", "展示排队"],
          onScreenText: [],
          shotType: "detail",
        },
        {
          sceneIndex: 2,
          startTimeSeconds: 12,
          endTimeSeconds: 20,
          description: "顾客坐在水边吃东西，画面节奏明显放慢。",
          objects: ["顾客", "水边座位"],
          actions: ["用餐", "放慢节奏"],
          onScreenText: [],
          shotType: "medium",
        },
      ],
      overallSummary: "湖边蓝色餐车短视频，围绕 SKYLINE 招牌、三明治特写和水边用餐展开。",
      styleNotes: ["湖边蓝调", "轻松休闲", "食物特写"],
      detectedStructure: {
        estimatedPhases: ["hook", "development", "proof", "cta"],
        rhythmPattern: "slow_build",
        dominantShotTypes: ["motion", "detail", "medium"],
      },
      processingNotes: ["test"],
    });

    const structure = buildViralStructureFromVideoUnderstanding({
      videoUnderstanding: vu,
      templateId: "local-life-record",
      sampleName: "lake.mp4",
      durationSeconds: 24,
    });

    const slotText = structure.slots
      .map((slot) => `${slot.role} ${slot.beat} ${slot.visualNeed}`)
      .join("\n");

    expect(slotText).toContain("湖面");
    expect(slotText).toContain("蓝色餐车");
    expect(slotText).toContain("三明治");
    expect(slotText).not.toContain("地点钩子");
    expect(slotText).not.toContain("路线展开");
    expect(structure.style.toneKeywords.join("、")).toContain("湖边蓝调");
    expect(structure.explainabilityNotes.join("\n")).not.toContain("模板迁移");
  });
});
