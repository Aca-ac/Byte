import { describe, expect, it } from "vitest";
import { CJK_FONT_FAMILY, readableTextStyle } from "./textStyles";

describe("renderer text styles", () => {
  it("uses a CJK-capable font stack for Chinese captions", () => {
    expect(CJK_FONT_FAMILY).toContain("Noto Sans SC");
    expect(CJK_FONT_FAMILY).toContain("Microsoft YaHei");
    expect(readableTextStyle().fontFamily).toBe(CJK_FONT_FAMILY);
  });
});
