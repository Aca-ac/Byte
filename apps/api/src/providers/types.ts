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

export interface AnalyzeSampleInput {
  sampleName: string;
  templateId: TemplateId;
  durationSeconds?: number;
  videoMetadata?: VideoMetadata;
  sceneBoundaries?: SceneBoundary[];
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

export interface AiProvider {
  name: string;
  analyzeSample(input: AnalyzeSampleInput): Promise<ViralStructure>;
  generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput>;
  generatePlanStream?(
    input: GeneratePlanInput,
  ): AsyncIterable<GeneratePlanStreamChunk>;
}

export interface GeneratePlanStreamChunk {
  type: "gapReport" | "timeline" | "scene" | "done" | "error";
  payload?: unknown;
}
