import type { CSSProperties } from "react";

export const CJK_FONT_FAMILY = [
  "Noto Sans SC",
  "Source Han Sans SC",
  "Microsoft YaHei",
  "PingFang SC",
  "Hiragino Sans GB",
  "Arial Unicode MS",
  "sans-serif",
].join(", ");

export function readableTextStyle(
  overrides: CSSProperties = {},
): CSSProperties {
  return {
    fontFamily: CJK_FONT_FAMILY,
    letterSpacing: 0,
    textRendering: "geometricPrecision",
    wordBreak: "break-word",
    overflowWrap: "anywhere",
    ...overrides,
  };
}
