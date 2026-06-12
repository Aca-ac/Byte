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
