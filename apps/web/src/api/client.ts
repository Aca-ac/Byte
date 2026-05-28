import type {
  ContentBrief,
  GeneratedTimeline,
  GenerationOptions,
  MaterialAsset,
  TemplateId,
  ViralStructure,
} from "@bod/shared";

// ---- web-local upload response types (not in shared schema) ----

export interface UploadAssetResponse extends MaterialAsset {
  storedAs: string;
  sizeBytes: number;
  mimeType: string;
}

export interface UploadBatchResponse {
  assets: UploadAssetResponse[];
  errors?: { filename: string; error: string }[];
}

// ---- API functions ----

export async function uploadFile(file: File): Promise<UploadAssetResponse> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/upload", { method: "POST", body: form });
  if (!response.ok) {
    throw new Error(`Upload failed: ${response.status}`);
  }
  return (await response.json()) as UploadAssetResponse;
}

export async function uploadFiles(files: File[]): Promise<UploadBatchResponse> {
  const form = new FormData();
  for (const file of files) {
    form.append("files", file);
  }
  const response = await fetch("/api/upload/batch", {
    method: "POST",
    body: form,
  });
  if (!response.ok) {
    throw new Error(`Batch upload failed: ${response.status}`);
  }
  return (await response.json()) as UploadBatchResponse;
}

export async function analyzeSample(input: {
  sampleName: string;
  templateId: TemplateId;
  uploadedFileName?: string;
  durationSeconds?: number;
}): Promise<ViralStructure> {
  const response = await fetch("/api/analyze-sample", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(`Analyze failed: ${response.status}`);
  }
  return (await response.json()) as ViralStructure;
}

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
