import type {
  ContentBrief,
  GapReport,
  GeneratedTimeline,
  GenerationOptions,
  MaterialAsset,
  SceneBoundary,
  TemplateId,
  VideoMetadata,
  ViralStructure,
} from "@bod/shared";
import type {
  AudioAnalysisResult,
  HighlightScore,
  SegmentRecommendation,
  ShotClassification,
} from "../analysis/types";

export interface AnalyzeSampleInput {
  sampleName: string;
  templateId: TemplateId;
  durationSeconds?: number;
  videoMetadata?: VideoMetadata;
  sceneBoundaries?: SceneBoundary[];
  audio?: AudioAnalysisResult;
  shotClassifications?: ShotClassification[];
  highlights?: HighlightScore[];
  recommendations?: SegmentRecommendation[];
}

export interface GeneratePlanInput {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options: GenerationOptions;
}

export interface GeneratePlanOutput {
  gapReport: GapReport;
  timeline: GeneratedTimeline;
}

export interface Adjustments {
  /** Override the hook scene's approach, e.g. "更抓人的问题开场" */
  hookStyle?: string;
  /** Reorder selling points / key messages */
  sellingPointOrder?: string[];
  /** Override visual packaging style, e.g. "极简白字" */
  packagingStyle?: string;
  /** Override pacing */
  pacing?: "slow" | "balanced" | "fast";
  /** Override the ending/CTA expression, e.g. "留悬念" */
  endingExpression?: string;
}

export interface AdjustPlanInput {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options: GenerationOptions;
  adjustments: Adjustments;
}

export interface AiProvider {
  name: string;
  analyzeSample(input: AnalyzeSampleInput): Promise<ViralStructure>;
  generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput>;
  generatePlanStream?(
    input: GeneratePlanInput,
  ): AsyncIterable<GeneratePlanStreamChunk>;
  adjustPlan?(input: AdjustPlanInput): Promise<GeneratePlanOutput>;
}

export interface GeneratePlanStreamChunk {
  type: "gapReport" | "timeline" | "scene" | "done" | "error";
  payload?: unknown;
}
