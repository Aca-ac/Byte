import { describe, expect, it } from "vitest";
import {
  cleanDisplayText,
  containsUnsafeDisplayMarkdown,
  dedupeDisplayTexts,
  toCaptionText,
} from "../src/displayText";

describe("display text sanitization", () => {
  it("removes raw model markdown headings and keeps readable Chinese text", () => {
    const raw = [
      "### 视频内容详细分析 ##### 一、画面主体与场景变化",
      "1. **开场微观场景（00:00-00:05）**：画面聚焦夜市摊位灯光。",
      "- 迁移建议：保留夜市烟火气。",
    ].join("\n");

    expect(cleanDisplayText(raw, { maxLength: 48 })).toBe(
      "画面主体与场景变化 开场微观场景（00:00-00:05）：画面聚焦夜市摊位灯光。",
    );
  });

  it("detects unsafe raw markdown before text reaches UI cards", () => {
    expect(containsUnsafeDisplayMarkdown("### 视频内容详细分析")).toBe(true);
    expect(containsUnsafeDisplayMarkdown("入口钩子")).toBe(false);
  });

  it("keeps the Chinese line when a caption mixes English and Chinese", () => {
    const raw =
      "Rapidly cycle through diverse ocean activities: swimming pig, surfing, diving, fish swarms, capturing the thrill of water.： 从身边日常到广阔天地，一次视觉的逃离之旅";
    expect(toCaptionText(raw, { maxLength: 40 })).toBe(
      "从身边日常到广阔天地，一次视觉的逃离之旅",
    );
  });

  it("cuts production metadata (视觉方向/包装) out of the subtitle", () => {
    const raw = "把校园夜市拍出家乡烟火气\n\n视觉方向: 街口远景\n包装: 标题卡";
    expect(toCaptionText(raw)).toBe("把校园夜市拍出家乡烟火气");
  });

  it("caps overly long captions with an ellipsis", () => {
    const raw = "这是一段非常非常非常非常非常非常非常非常非常非常非常非常长的字幕文案需要被截断";
    const result = toCaptionText(raw, { maxLength: 20 });
    expect(result.length).toBeLessThanOrEqual(20);
    expect(result.endsWith("…")).toBe(true);
  });

  it("leaves a clean Chinese caption untouched", () => {
    expect(toCaptionText("夜市最动人的不是摊位多")).toBe("夜市最动人的不是摊位多");
  });

  it("deduplicates near-identical display text after cleanup", () => {
    expect(
      dedupeDisplayTexts([
        "### 视频内容详细分析 #### 钩子",
        "视频内容详细分析 钩子",
        "夜市入口钩子",
      ]),
    ).toEqual(["钩子", "夜市入口钩子"]);
  });
});
