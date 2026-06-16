import { describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import {
  coerceBriefCompletion,
  coerceMaterialUnderstanding,
  coerceSceneRoutes,
  coerceTransferPlan,
  coerceViralStructure,
} from "../src/providers/coerceModelOutput";

const demo = demoCases[0];
const structure = demo.structure;
const materials = demo.materials;

describe("coerceTransferPlan", () => {
  it("repairs an imperfect model response into a schema-valid plan", () => {
    // A realistic imperfect DeepSeek payload: empty sourceSlotIds, missing
    // validationNotes/packagingSummary, invalid gapHandledBy, unknown asset id.
    const raw = {
      timeline: {
        title: "迁移时间线",
        scenes: [
          {
            title: "开场钩子",
            script: "用一句话留住观众",
            visualDirection: "近景特写突出主体",
            sourceSlotIds: [],
            materialAssetIds: ["does-not-exist"],
            packaging: ["大字标题"],
            gapHandledBy: "MAGIC",
          },
          {
            title: "卖点展开",
            script: "讲清楚最关键的一个理由",
            visualDirection: "中景展示使用过程",
          },
        ],
      },
      gapReport: {
        missingSlots: [
          { role: "证明段", severity: "critical", reason: "缺少效果对比镜头" },
        ],
      },
    };

    const { gapReport, timeline } = coerceTransferPlan(raw, {
      structure,
      materialIds: materials.map((m) => m.id),
    });

    expect(timeline.scenes).toHaveLength(2);
    expect(timeline.scenes.every((s) => s.sourceSlotIds.length > 0)).toBe(true);
    // Every referenced slot id must be a real structure slot.
    const slotIds = new Set(structure.slots.map((s) => s.id));
    expect(
      timeline.scenes.every((s) => s.sourceSlotIds.every((id) => slotIds.has(id))),
    ).toBe(true);
    // Unknown asset ids are dropped, not passed through.
    expect(timeline.scenes[0].materialAssetIds).toEqual([]);
    // Invalid gapHandledBy is normalized to a valid enum.
    expect(timeline.scenes[0].gapHandledBy).toBe("packaging");
    // Invalid severity is normalized.
    expect(gapReport.missingSlots[0].severity).toBe("medium");
    expect(timeline.scenes[0].script).toBe("用一句话留住观众");
  });

  it("accepts a flat (non-nested) timeline shape", () => {
    const raw = {
      scenes: [{ title: "片段", script: "脚本内容", visualDirection: "画面方向" }],
    };
    const { timeline } = coerceTransferPlan(raw, {
      structure,
      materialIds: [],
    });
    expect(timeline.scenes).toHaveLength(1);
    expect(timeline.scenes[0].sourceSlotIds.length).toBeGreaterThan(0);
  });

  it("throws (rather than fabricating a stub) when the model returns no scenes", () => {
    expect(() =>
      coerceTransferPlan({ timeline: { scenes: [] } }, { structure, materialIds: [] }),
    ).toThrow();
  });

  it("caps scenes at 7 so downstream storyboard validation stays valid", () => {
    const scenes = Array.from({ length: 10 }).map((_, i) => ({
      title: `片段 ${i + 1}`,
      script: `脚本 ${i + 1}`,
      visualDirection: `画面 ${i + 1}`,
    }));
    const { timeline } = coerceTransferPlan(
      { timeline: { scenes } },
      { structure, materialIds: [] },
    );
    expect(timeline.scenes.length).toBeLessThanOrEqual(7);
  });
});

describe("coerceBriefCompletion", () => {
  it("preserves model wording and pads missing fields from fallback", () => {
    const fallbackBrief = demo.brief;
    const raw = {
      // Model returned brief fields at the top level, not nested under "brief".
      title: "校园夜市漫游",
      audience: "喜欢逛夜市的大学生",
      goal: "", // empty -> falls back
    };
    const { brief } = coerceBriefCompletion(raw, {
      brief: fallbackBrief,
      assumptions: ["fallback"],
    });
    expect(brief.title).toBe("校园夜市漫游");
    expect(brief.audience).toBe("喜欢逛夜市的大学生");
    expect(brief.goal).toBe(fallbackBrief.goal);
    expect(brief.keyMessage.length).toBeGreaterThanOrEqual(2);
  });
});

describe("coerceMaterialUnderstanding", () => {
  it("drops references to non-existent assets and clamps scores", () => {
    const raw = {
      analyzedMaterials: [
        { assetId: materials[0].id, slotId: structure.slots[0].id, relevanceScore: 5 },
        { assetId: "ghost-asset", slotId: structure.slots[0].id, relevanceScore: 0.4 },
      ],
      coverageScore: -2,
    };
    const out = coerceMaterialUnderstanding(raw, { structure, materials });
    expect(out.analyzedMaterials).toHaveLength(1);
    expect(out.analyzedMaterials[0].relevanceScore).toBeLessThanOrEqual(1);
    expect(out.coverageScore).toBeGreaterThanOrEqual(0);
    expect(out.recommendations.length).toBeGreaterThan(0);
  });
});

describe("coerceViralStructure", () => {
  it("repairs a sparse structure into >=3 valid slots", () => {
    const raw = {
      title: "测试结构",
      sampleSummary: "一个简短但足够长度的视频解析摘要内容。",
      slots: [{ role: "开场", beat: "用钩子留住观众" }],
    };
    const out = coerceViralStructure(raw, {
      templateId: "local-life-record",
      sampleName: "test.mp4",
      durationSeconds: 24,
    });
    expect(out.slots.length).toBeGreaterThanOrEqual(3);
    expect(out.pacing.rhythmCurve.length).toBeGreaterThanOrEqual(2);
    expect(out.style.toneKeywords.length).toBeGreaterThanOrEqual(1);
  });

  it("throws when the model returns no slots", () => {
    expect(() =>
      coerceViralStructure(
        { title: "空结构", slots: [] },
        { templateId: "local-life-record", sampleName: "test.mp4" },
      ),
    ).toThrow();
  });
});

describe("coerceSceneRoutes", () => {
  const sceneIds = ["scene-1", "scene-2", "scene-3"];

  it("normalizes routes, drops unknown scenes, and keeps seedance prompts", () => {
    const raw = {
      routes: [
        { sceneId: "scene-1", route: "seedance-video", reason: "缺素材", seedancePrompt: "城市夜景 霓虹" },
        { sceneId: "scene-2", route: "NOT_A_ROUTE", reason: "兜底" },
        { sceneId: "ghost", route: "material-reuse", reason: "幻觉场景" },
      ],
    };
    const plans = coerceSceneRoutes(raw, { sceneIds });
    expect(plans).toHaveLength(2);

    const first = plans.find((plan) => plan.sceneId === "scene-1");
    expect(first?.route).toBe("seedance-video");
    expect(first?.seedancePrompt).toBe("城市夜景 霓虹");

    // Unknown route is normalized to the safe composite fallback.
    const second = plans.find((plan) => plan.sceneId === "scene-2");
    expect(second?.route).toBe("remotion-composite");
    // A hallucinated scene id is dropped entirely.
    expect(plans.some((plan) => plan.sceneId === "ghost")).toBe(false);
  });

  it("accepts a bare array and ignores seedancePrompt for non-seedance routes", () => {
    const raw = [
      { sceneId: "scene-3", route: "hyperframes-html", reason: "标题动效", seedancePrompt: "应被忽略" },
    ];
    const plans = coerceSceneRoutes(raw, { sceneIds });
    expect(plans).toHaveLength(1);
    expect(plans[0].route).toBe("hyperframes-html");
    expect(plans[0].seedancePrompt).toBeUndefined();
  });

  it("coerces an LLM-selected hybrid route to remotion-composite", () => {
    const plans = coerceSceneRoutes(
      { routes: [{ sceneId: "scene-1", route: "hybrid", reason: "混合" }] },
      { sceneIds },
    );
    expect(plans[0].route).toBe("remotion-composite");
  });

  it("throws when no usable scene routes remain", () => {
    expect(() =>
      coerceSceneRoutes({ routes: [{ sceneId: "ghost", route: "material-reuse", reason: "x" }] }, {
        sceneIds,
      }),
    ).toThrow();
  });
});
