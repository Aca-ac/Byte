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

// ── Shared scene chrome ────────────────────────────────────────────
// High-contrast content panels so captions stay legible regardless of the
// background, and a kicker chip for the scene's role/packaging label.

export function lightPanelStyle(overrides: CSSProperties = {}): CSSProperties {
  return {
    background: "rgba(255, 255, 255, 0.9)",
    border: "1px solid rgba(15, 23, 42, 0.08)",
    borderRadius: 36,
    boxShadow: "0 30px 80px rgba(15, 23, 42, 0.22)",
    padding: "64px 72px",
    ...overrides,
  };
}

export function darkPanelStyle(overrides: CSSProperties = {}): CSSProperties {
  return {
    background: "rgba(8, 14, 34, 0.5)",
    border: "1px solid rgba(255, 255, 255, 0.16)",
    borderRadius: 36,
    boxShadow: "0 30px 80px rgba(2, 6, 23, 0.45)",
    padding: "56px 64px",
    backdropFilter: "blur(10px)",
    ...overrides,
  };
}

export function kickerChipStyle(accent: string): CSSProperties {
  return {
    ...readableTextStyle(),
    alignSelf: "flex-start",
    fontSize: 26,
    fontWeight: 700,
    letterSpacing: 2,
    color: "#ffffff",
    background: accent,
    borderRadius: 999,
    padding: "12px 28px",
    boxShadow: "0 12px 30px rgba(15, 23, 42, 0.25)",
  };
}
