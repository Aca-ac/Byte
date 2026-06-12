import type { VideoUnderstandingInput } from "./types";
import { cleanDisplayText, dedupeDisplayTexts } from "@bod/shared";
import {
  isMiMoPlaceholderSummary,
  minString,
  MIMO_PLACEHOLDER_SUMMARY,
  unwrapModelPayload,
} from "./mimoJsonUtils";

export { isMiMoPlaceholderSummary, MIMO_PLACEHOLDER_SUMMARY };

const RHYTHM_PATTERNS = new Set([
  "fast_cut",
  "slow_build",
  "balanced",
  "irregular",
]);

const SHOT_TYPES = new Set([
  "wide",
  "medium",
  "close_up",
  "detail",
  "motion",
  "static",
  "fast_cut",
]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function pickString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && cleanDisplayText(value).length > 0) {
      return cleanDisplayText(value);
    }
  }
  return undefined;
}

function positiveNumber(value: unknown): number | undefined {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return dedupeDisplayTexts(value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim()));
}

function normalizeShotType(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (SHOT_TYPES.has(raw)) return raw;
  return "medium";
}

function normalizeRhythmPattern(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (RHYTHM_PATTERNS.has(raw)) return raw;
  return "balanced";
}

function normalizeScene(
  raw: unknown,
  index: number,
  durationSeconds: number,
  fallbackDescription: string,
): Record<string, unknown> {
  const scene = asRecord(raw);
  const start = positiveNumber(scene.startTimeSeconds) ?? 0;
  const end =
    positiveNumber(scene.endTimeSeconds) ??
    (index === 0 ? durationSeconds : Math.min(durationSeconds, start + 3));

  const description = minString(
    pickString(scene.description, scene.summary, scene.content) ??
      fallbackDescription,
    2,
    fallbackDescription,
  );

  return {
    sceneIndex:
      Number.isInteger(scene.sceneIndex) && Number(scene.sceneIndex) >= 0
        ? Number(scene.sceneIndex)
        : index,
    startTimeSeconds: start,
    endTimeSeconds: end > start ? end : start + 1,
    description,
    objects: stringArray(scene.objects),
    actions: stringArray(scene.actions),
    onScreenText: stringArray(scene.onScreenText),
    shotType: normalizeShotType(scene.shotType),
  };
}

function normalizeDetectedStructure(raw: unknown): Record<string, unknown> {
  const detected = asRecord(raw);
  const phases = stringArray(detected.estimatedPhases);
  const shotTypes = stringArray(detected.dominantShotTypes).map(normalizeShotType);

  return {
    estimatedPhases:
      phases.length > 0
        ? phases
        : ["hook", "setup", "development", "proof", "transition", "cta"],
    rhythmPattern: normalizeRhythmPattern(detected.rhythmPattern),
    dominantShotTypes:
      shotTypes.length > 0 ? [...new Set(shotTypes)] : ["medium"],
  };
}

/** 视频理解结果常省略 id/sampleName 等字段，补全后再走 Zod 校验 */
export function normalizeVideoUnderstandingOutput(
  raw: unknown,
  input: VideoUnderstandingInput,
): unknown {
  const obj = asRecord(unwrapModelPayload(raw));

  const durationSeconds =
    positiveNumber(obj.durationSeconds) ??
    input.durationSeconds ??
    input.videoMetadata?.durationSeconds ??
    30;

  const overallSummary = minString(
    pickString(
      obj.overallSummary,
      obj.summary,
      obj.description,
      obj.analysis,
      obj.video_description,
    ) ?? MIMO_PLACEHOLDER_SUMMARY,
    8,
    MIMO_PLACEHOLDER_SUMMARY,
  );

  const paddedSummary = overallSummary;

  const rawScenes = Array.isArray(obj.scenes) ? obj.scenes : [];
  const scenes =
    rawScenes.length > 0
      ? rawScenes.map((scene, index) =>
          normalizeScene(scene, index, durationSeconds, paddedSummary),
        )
      : [
          normalizeScene(
            {
              sceneIndex: 0,
              startTimeSeconds: 0,
              endTimeSeconds: durationSeconds,
              description: paddedSummary,
            },
            0,
            durationSeconds,
            paddedSummary,
          ),
        ];

  const styleNotes = stringArray(obj.styleNotes);
  const processingNotes = stringArray(obj.processingNotes);

  return {
    ...obj,
    id: pickString(obj.id) ?? `vu-${input.sampleName}-${Date.now()}`,
    sampleName: pickString(obj.sampleName) ?? input.sampleName,
    analyzedAt: pickString(obj.analyzedAt) ?? new Date().toISOString(),
    durationSeconds,
    scenes,
    overallSummary: paddedSummary,
    styleNotes:
      styleNotes.length > 0 ? styleNotes : ["Inferred from video understanding"],
    detectedStructure: normalizeDetectedStructure(obj.detectedStructure),
    processingNotes:
      processingNotes.length > 0
        ? processingNotes
        : ["Normalized video understanding response"],
  };
}
