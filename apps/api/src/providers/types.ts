import type {
  ContentBrief,
  GapReport,
  GeneratedTimeline,
  GenerationOptions,
  MaterialAsset,
  TemplateId,
  ViralStructure,
} from "@bod/shared";

export interface AnalyzeSampleInput {
  sampleName: string;
  templateId: TemplateId;
  durationSeconds?: number;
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
}
