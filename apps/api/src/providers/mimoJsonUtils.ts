/** Unwrap common nested model JSON envelopes before normalization. */
export function unwrapModelPayload(raw: unknown): unknown {
  if (raw == null) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return unwrapModelPayload(JSON.parse(trimmed));
      } catch {
        return { overallSummary: trimmed, summary: trimmed, description: trimmed };
      }
    }
    return { overallSummary: trimmed, summary: trimmed, description: trimmed };
  }

  if (Array.isArray(raw)) {
    return raw.length > 0 ? unwrapModelPayload(raw[0]) : raw;
  }

  if (typeof raw !== "object") return raw;

  const obj = raw as Record<string, unknown>;
  for (const key of [
    "videoUnderstanding",
    "VideoUnderstanding",
    "viralStructure",
    "ViralStructure",
    "structure",
    "data",
    "result",
    "output",
  ]) {
    if (key in obj && obj[key] != null && typeof obj[key] === "object") {
      return unwrapModelPayload(obj[key]);
    }
  }

  const narrative = obj.content ?? obj.text ?? obj.message ?? obj.answer;
  if (typeof narrative === "string" && narrative.trim().length > 0) {
    const hasStructureFields =
      "scenes" in obj ||
      "overallSummary" in obj ||
      "slots" in obj ||
      "sampleSummary" in obj;
    if (!hasStructureFields) {
      return {
        overallSummary: narrative.trim(),
        summary: narrative.trim(),
        description: narrative.trim(),
      };
    }
  }

  return raw;
}

export function minString(value: string, minLen: number, fallback: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= minLen) return trimmed;
  return fallback.slice(0, Math.max(minLen, fallback.length));
}

export const MIMO_PLACEHOLDER_SUMMARY = "视频理解摘要待补充。";

export function isMiMoPlaceholderSummary(summary: string): boolean {
  const trimmed = summary.trim();
  return (
    trimmed === MIMO_PLACEHOLDER_SUMMARY ||
    trimmed === "MiMo video understanding summary" ||
    trimmed === "MiMo video understanding summary." ||
    trimmed.length < 12
  );
}
