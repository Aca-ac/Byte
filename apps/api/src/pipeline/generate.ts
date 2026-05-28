import {
  ContentBriefSchema,
  GapReportSchema,
  GeneratedTimelineSchema,
  GenerationOptionsSchema,
  MaterialAssetSchema,
  ViralStructureSchema,
} from "@bod/shared";
import type {
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
} from "../providers/types";

export async function analyzeSample(
  provider: AiProvider,
  input: AnalyzeSampleInput,
) {
  return ViralStructureSchema.parse(await provider.analyzeSample(input));
}

export async function generatePlan(
  provider: AiProvider,
  input: GeneratePlanInput,
): Promise<GeneratePlanOutput> {
  const normalizedInput = {
    structure: ViralStructureSchema.parse(input.structure),
    brief: ContentBriefSchema.parse(input.brief),
    materials: input.materials.map((material) =>
      MaterialAssetSchema.parse(material),
    ),
    options: GenerationOptionsSchema.parse(input.options ?? {}),
  };
  const output = await provider.generatePlan(normalizedInput);

  return {
    gapReport: GapReportSchema.parse(output.gapReport),
    timeline: GeneratedTimelineSchema.parse(output.timeline),
  };
}
