import { z } from "zod";

export const TemplateIdSchema = z.enum([
  "local-life-record",
  "emotional-minimal",
  "knowledge-explainer",
]);

export const AssetTypeSchema = z.enum(["video", "image", "text", "audio"]);

export const StructureSlotSchema = z.object({
  id: z.string().min(1),
  phase: z.enum(["hook", "setup", "development", "proof", "transition", "cta"]),
  role: z.string().min(2),
  beat: z.string().min(2),
  targetDurationSeconds: z.number().positive(),
  visualNeed: z.string().min(2),
  requiredAssetTypes: z.array(AssetTypeSchema).min(1),
  packaging: z.array(z.string().min(1)),
  audioCue: z.string().optional(),
  confidence: z.number().min(0).max(1),
});

export const RhythmPointSchema = z.object({
  atSecond: z.number().min(0),
  intensity: z.number().min(0).max(1),
  note: z.string().min(1),
});

export const ViralStructureSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2),
  templateId: TemplateIdSchema,
  sourceVideoName: z.string().min(1),
  sampleSummary: z.string().min(8),
  durationSeconds: z.number().positive(),
  slots: z.array(StructureSlotSchema).min(3),
  pacing: z.object({
    averageShotSeconds: z.number().positive(),
    rhythmCurve: z.array(RhythmPointSchema).min(2),
  }),
  style: z.object({
    toneKeywords: z.array(z.string().min(1)).min(1),
    subtitleDensity: z.enum(["low", "medium", "high"]),
    packagingTags: z.array(z.string().min(1)),
  }),
  explainabilityNotes: z.array(z.string().min(1)),
});

export const ContentBriefSchema = z.object({
  id: z.string().min(1),
  templateId: TemplateIdSchema,
  title: z.string().min(2),
  audience: z.string().min(2),
  goal: z.string().min(2),
  keyMessage: z.string().min(2),
  sourceText: z.string().min(2),
  constraints: z.array(z.string().min(1)).default([]),
});

export const MaterialAssetSchema = z.object({
  id: z.string().min(1),
  type: AssetTypeSchema,
  label: z.string().min(1),
  description: z.string().min(2),
  tags: z.array(z.string().min(1)),
  usableForSlotIds: z.array(z.string().min(1)).default([]),
  strength: z.number().min(0).max(1),
  filePath: z.string().optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
});

export const VideoMetadataSchema = z.object({
  durationSeconds: z.number().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  codec: z.string().min(1),
  bitrate: z.number().int().positive().optional(),
  format: z.string().min(1),
});

export const SceneBoundarySchema = z.object({
  sceneIndex: z.number().int().min(0),
  startTimeSeconds: z.number().min(0),
  endTimeSeconds: z.number().positive(),
});

export const GapReportSchema = z.object({
  id: z.string().min(1),
  coverageScore: z.number().min(0).max(1),
  missingSlots: z.array(
    z.object({
      slotId: z.string().min(1),
      role: z.string().min(1),
      severity: z.enum(["low", "medium", "high"]),
      reason: z.string().min(2),
      suggestedStrategy: z.enum([
        "reorder",
        "copywriting",
        "packaging",
        "aigc",
        "reuse",
      ]),
    }),
  ),
  reusableAssets: z.array(
    z.object({
      assetId: z.string().min(1),
      slotId: z.string().min(1),
      fitScore: z.number().min(0).max(1),
      rationale: z.string().min(2),
    }),
  ),
  notes: z.array(z.string().min(1)),
});

export const TimelineSceneSchema = z.object({
  id: z.string().min(1),
  startSeconds: z.number().min(0),
  durationSeconds: z.number().positive(),
  title: z.string().min(1),
  script: z.string().min(2),
  visualDirection: z.string().min(2),
  sourceSlotIds: z.array(z.string().min(1)).min(1),
  materialAssetIds: z.array(z.string().min(1)).default([]),
  packaging: z.array(z.string().min(1)),
  gapHandledBy: z
    .enum([
      "direct_asset",
      "reorder",
      "copywriting",
      "packaging",
      "aigc",
      "reuse",
    ])
    .optional(),
});

export const GeneratedTimelineSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2),
  totalDurationSeconds: z.number().positive(),
  scenes: z.array(TimelineSceneSchema).min(1),
  packagingSummary: z.array(z.string().min(1)),
  validationNotes: z.array(z.string().min(1)),
});

export const GenerationOptionsSchema = z.object({
  pacing: z.enum(["slow", "balanced", "fast"]).default("balanced"),
  subtitleDensity: z.enum(["low", "medium", "high"]).default("medium"),
  versionLabel: z.string().min(1).default("稳态展示版"),
});

export type TemplateId = z.infer<typeof TemplateIdSchema>;
export type AssetType = z.infer<typeof AssetTypeSchema>;
export type StructureSlot = z.infer<typeof StructureSlotSchema>;
export type ViralStructure = z.infer<typeof ViralStructureSchema>;
export type ContentBrief = z.infer<typeof ContentBriefSchema>;
export type MaterialAsset = z.infer<typeof MaterialAssetSchema>;
export type GapReport = z.infer<typeof GapReportSchema>;
export type TimelineScene = z.infer<typeof TimelineSceneSchema>;
export type GeneratedTimeline = z.infer<typeof GeneratedTimelineSchema>;
export type GenerationOptions = z.infer<typeof GenerationOptionsSchema>;
export type VideoMetadata = z.infer<typeof VideoMetadataSchema>;
export type SceneBoundary = z.infer<typeof SceneBoundarySchema>;
