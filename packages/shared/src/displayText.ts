const MARKDOWN_HEADING_RE = /(^|\s)#{2,}\s*/;
const GENERIC_ANALYSIS_LABEL_RE = /视频内容详细分析/g;

function stripMarkdownSyntax(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^#{1,6}\s*/gm, " ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)、]\s*/gm, "")
    .replace(/[>#`*_~]+/g, " ");
}

function stripGenericAnalysisLabels(value: string): string {
  return value
    .replace(GENERIC_ANALYSIS_LABEL_RE, " ")
    .replace(/迁移建议[:：][\s\S]*$/g, " ")
    .replace(/^\s*(一|二|三|四|五|六|七|八|九|十)[、.]\s*/g, "");
}

export function cleanDisplayText(
  value: string,
  options: { maxLength?: number; fallback?: string } = {},
): string {
  const fallback = options.fallback ?? "";
  const normalized = stripGenericAnalysisLabels(stripMarkdownSyntax(value))
    .replace(/\s+/g, " ")
    .trim();

  const cleaned = normalized || fallback;
  if (!options.maxLength || cleaned.length <= options.maxLength) {
    return cleaned;
  }
  return cleaned.slice(0, Math.max(0, options.maxLength)).trim();
}

// Structural markers that the Seedance/scene prompt builders append after the
// human-facing caption (e.g. `字幕\n\n视觉方向: ...\n包装: ...`). When such a
// blob accidentally reaches a subtitle, everything from the first marker on is
// production metadata, not something a viewer should read.
const CAPTION_CUT_MARKERS = [
  /视觉方向\s*[:：]/,
  /画面方向\s*[:：]/,
  /镜头\s*[:：]/,
  /包装\s*[:：]/,
  /生成路线\s*[:：]/,
  /\n\n/,
];

function hasCjk(value: string): boolean {
  return /[一-鿿㐀-䶿]/.test(value);
}

/**
 * Produce a clean, single-language caption suitable for on-screen subtitles.
 *
 * Real model output (and legacy prompt concatenation) sometimes mixes an English
 * visual prompt with a Chinese line, or appends `视觉方向:` / `包装:` metadata. For
 * a Southeast-Asia product whose UI is Chinese we keep the Chinese sentences when
 * the text is mixed, drop the production metadata, and cap the length so the
 * lower-third stays legible instead of becoming a wall of text.
 */
export function toCaptionText(
  value: string,
  options: { maxLength?: number; fallback?: string } = {},
): string {
  const maxLength = options.maxLength ?? 40;
  const fallback = options.fallback ?? "";

  let text = cleanDisplayText(value);

  // 1. Drop everything from the first production-metadata marker onward.
  for (const marker of CAPTION_CUT_MARKERS) {
    const match = marker.exec(text);
    if (match && match.index > 0) {
      text = text.slice(0, match.index).trim();
    }
  }

  // 2. When the text mixes Chinese and Latin sentences, keep the Chinese ones.
  if (hasCjk(text) && /[A-Za-z]/.test(text)) {
    const segments = text
      .split(/(?<=[。！？!?；;…\n.：:])/)
      .map((segment) => segment.trim())
      .filter(Boolean);
    const chineseSegments = segments.filter((segment) => hasCjk(segment));
    if (chineseSegments.length > 0) {
      text = chineseSegments.join("");
    }
  }

  // 3. Tidy dangling separators left by the cuts above.
  text = text.replace(/^[\s:：,，.。、;；-]+/, "").replace(/[\s:：,，、;；-]+$/, "").trim();

  const cleaned = text || cleanDisplayText(value) || fallback;
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
}

export function containsUnsafeDisplayMarkdown(value: string): boolean {
  return (
    MARKDOWN_HEADING_RE.test(value) ||
    /\*\*[^*]+\*\*/.test(value) ||
    /```/.test(value) ||
    GENERIC_ANALYSIS_LABEL_RE.test(value)
  );
}

function dedupeKey(value: string): string {
  return value
    .replace(/[\s，。；、：:,.!?！？「」"'“”‘’（）()【】\]-]+|\[/g, "")
    .toLowerCase();
}

export function dedupeDisplayTexts(
  values: string[],
  options: { maxLength?: number; fallback?: string } = {},
): string[] {
  const seen = new Set<string>();
  const results: string[] = [];

  for (const value of values) {
    const cleaned = cleanDisplayText(value, options);
    if (!cleaned) continue;
    const key = dedupeKey(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    results.push(cleaned);
  }

  return results;
}
