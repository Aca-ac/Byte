import type {
  ContentBrief,
  GeneratedTimeline,
  GenerationOptions,
  MaterialAsset,
  ViralStructure,
} from "@bod/shared";

export interface GenerateResponse {
  gapReport: unknown;
  timeline: GeneratedTimeline;
}

export async function generateTimeline(input: {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options: GenerationOptions;
}): Promise<GenerateResponse> {
  const response = await fetch("/api/generate", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    throw new Error(`Generate request failed: ${response.status}`);
  }

  return (await response.json()) as GenerateResponse;
}
