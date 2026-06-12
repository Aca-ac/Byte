import { describe, expect, it } from "vitest";
import {
  cleanDisplayText,
  containsUnsafeDisplayMarkdown,
  dedupeDisplayTexts,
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
