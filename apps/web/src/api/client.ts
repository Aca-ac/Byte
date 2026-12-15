import {
  CreativePipelineResultSchema,
  CreativeStreamEventSchema,
} from "@bod/shared";
import type {
  ContentBrief,
  CreativeRun,
  CreativeQuestionSet,
  ExecutablePlan,
  GeneratedTimeline,
  GenerationOptions,
  MaterialAsset,
  MaterialDiagnosis,
  ProjectRecord,
  PromptTemplate,
  SceneGenerationPlan,
  StoryboardDraft,
  TemplateId,
  VideoGenerateRequest,
  VideoGenerateResponse,
  VideoJobStatusResponse,
  VersionVariant,
  ViralStructure,
  WorkflowJob,
} from "@bod/shared";

// ---- web-local upload response types (not in shared schema) ----

export interface UploadAssetResponse extends MaterialAsset {
  storedAs: string;
  sizeBytes: number;
  mimeType: string;
  publicUrl: string;
  previewUrl?: string;
  analysisStatus: "pending" | "analyzing" | "ready" | "error";
}

export interface UploadBatchResponse {
  assets: UploadAssetResponse[];
  errors?: { filename: string; error: string }[];
}

export interface UploadError {
  status: number;
  message: string;
  details?: string;
}

export function parseUploadError(
  status: number,
  body?: { error?: string; details?: string },
): UploadError {
  const fallbackMessages: Record<number, string> = {
    400: "upload.error.400",
    413: "upload.error.413",
    415: "upload.error.415",
    500: "upload.error.500",
  };

  return {
    status,
    message: body?.error ?? fallbackMessages[status] ?? "upload.error.unknown",
    details: body?.details,
  };
}

// ---- streaming types (web-local) ----

export interface StreamChunk {
  type: "gapReport" | "scene" | "timeline" | "done" | "error";
  payload?: unknown;
}

export interface StreamHandlers {
  onGapReport?: (payload: unknown) => void;
  onScene?: (payload: unknown) => void;
  onTimeline?: (payload: GeneratedTimeline) => void;
  onDone?: () => void;
  onError?: (message: string) => void;
}

// ---- API functions ----

export async function uploadFile(file: File): Promise<UploadAssetResponse> {
  const form = new FormData();
  form.append("file", file);
  const response = await apiFetch("/api/upload", {
    method: "POST",
    body: form,
  });
  if (!response.ok) {
    let body: { error?: string; details?: string } | undefined;
    try {
      body = await response.json();
    } catch {
      // ignore parse error
    }
    throw parseUploadError(response.status, body);
  }
  return (await response.json()) as UploadAssetResponse;
}

export async function uploadFiles(files: File[]): Promise<UploadBatchResponse> {
  const form = new FormData();
  for (const file of files) {
    form.append("files", file);
  }
  const response = await apiFetch("/api/upload/batch", {
    method: "POST",
    body: form,
  });
  if (!response.ok) {
    let body: { error?: string; details?: string } | undefined;
    try {
      body = await response.json();
    } catch {
      // ignore parse error
    }
    throw parseUploadError(response.status, body);
  }
  return (await response.json()) as UploadBatchResponse;
}

/**
 * Run lightweight analysis on uploaded materials, advancing their
 * analysisStatus from "pending" to "ready" and enriching tags / slot mapping.
 */
export async function analyzeMaterials(
  assets: MaterialAsset[],
  structure?: ViralStructure,
): Promise<MaterialAsset[]> {
  const response = await apiFetch("/api/materials/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ assets, structure }),
  });
  if (!response.ok) {
    throw new Error(`Material analysis failed: ${response.status}`);
  }
  const data = (await response.json()) as { assets: MaterialAsset[] };
  return data.assets;
}

export async function analyzeSample(input: {
  sampleName: string;
  templateId: TemplateId;
  uploadedFileName?: string;
  durationSeconds?: number;
}): Promise<ViralStructure> {
  const response = await apiFetch("/api/analyze-sample", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    let body: { error?: string; details?: string } | undefined;
    try {
      body = await response.json();
    } catch {
      // ignore parse error
    }
    throw parseUploadError(response.status, body);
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
  const response = await apiFetch("/api/generate", {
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

// ---- adjust types (web-local) ----

export interface Adjustments {
  pacing?: "slow" | "balanced" | "fast";
  packagingStyle?: string;
  endingExpression?: string;
}

export interface AdjustInput {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  options: GenerationOptions;
  adjustments: Adjustments;
}

export interface AdjustResponse {
  timeline: GeneratedTimeline;
}

export async function adjustTimeline(
  input: AdjustInput,
): Promise<AdjustResponse> {
  const response = await apiFetch("/api/generate/adjust", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(`Adjust failed: ${response.status}`);
  }
  return (await response.json()) as AdjustResponse;
}

// ---- Creative staged API ----

export async function fetchCreativeQuestions(input: {
  brief: Partial<ContentBrief>;
  materials: MaterialAsset[];
}): Promise<CreativeQuestionSet> {
  const response = await apiFetch("/api/creative/questions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<CreativeQuestionSet>(response);
}

export async function completeBrief(input: {
  structure: ViralStructure;
  brief: Partial<ContentBrief>;
  materials: MaterialAsset[];
}): Promise<{ brief: ContentBrief; assumptions: string[] }> {
  const response = await apiFetch("/api/creative/brief-completion", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<{ brief: ContentBrief; assumptions: string[] }>(
    response,
  );
}

export async function runCreativePipeline(
  input: {
    structure: ViralStructure;
    brief: ContentBrief;
    materials: MaterialAsset[];
    memory?: import("@bod/shared").PlanningMemory;
  },
  onEvent?: (event: import("@bod/shared").CreativeStreamEvent) => void,
): Promise<{
  storyboard: StoryboardDraft;
  diagnosis: MaterialDiagnosis;
  executablePlan: ExecutablePlan;
  run: CreativeRun;
}> {
  if (onEvent) return streamCreativePipeline(input, onEvent);
  const response = await apiFetch("/api/creative/pipeline", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<{
    storyboard: StoryboardDraft;
    diagnosis: MaterialDiagnosis;
    executablePlan: ExecutablePlan;
    run: CreativeRun;
  }>(response);
}

async function streamCreativePipeline(
  input: {
    structure: ViralStructure;
    brief: ContentBrief;
    materials: MaterialAsset[];
    memory?: import("@bod/shared").PlanningMemory;
  },
  onEvent: (event: import("@bod/shared").CreativeStreamEvent) => void,
): Promise<import("@bod/shared").CreativePipelineResult> {
  const controller = new AbortController();
  const handshake = setTimeout(
    () => controller.abort(new Error("Creative stream connection timeout")),
    30_000,
  );
  let response: Response;
  try {
    response = await apiFetch("/api/creative/pipeline/stream", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(handshake);
  }
  if (!response.ok || !response.body)
    throw new Error(`Creative stream failed: ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: import("@bod/shared").CreativePipelineResult | undefined;
  let completed = false;
  let idle: ReturnType<typeof setTimeout>;
  const reset = () => {
    clearTimeout(idle);
    idle = setTimeout(
      () => controller.abort(new Error("Creative stream idle timeout")),
      180_000,
    );
  };
  const total = setTimeout(
    () => controller.abort(new Error("Creative stream total timeout")),
    15 * 60_000,
  );
  const abortRead = () => {
    void reader.cancel(controller.signal.reason).catch(() => undefined);
  };
  controller.signal.addEventListener("abort", abortRead, { once: true });
  const processLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const event = CreativeStreamEventSchema.parse(
      JSON.parse(line.slice(5).trim()),
    );
    if (event.type === "error") throw new Error(event.payload);
    if (event.type === "result")
      result = CreativePipelineResultSchema.parse(event.payload);
    if (event.type === "done") completed = true;
    onEvent(event);
  };
  reset();
  try {
    for (;;) {
      const item = await reader.read();
      controller.signal.throwIfAborted();
      if (item.done) break;
      reset();
      buffer += decoder.decode(item.value, { stream: true });
      if (buffer.length > 2_000_000)
        throw new Error("Creative event exceeded size budget");
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        processLine(line);
      }
      if (completed) break;
    }
    if (buffer.trim()) processLine(buffer.trim());
    if (!completed || !result)
      throw new Error("Creative stream ended before final result");
    return result;
  } finally {
    clearTimeout(idle!);
    clearTimeout(total);
    controller.signal.removeEventListener("abort", abortRead);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function createStoryboardDraft(input: {
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
}): Promise<StoryboardDraft> {
  const response = await apiFetch("/api/creative/storyboard", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<StoryboardDraft>(response);
}

export async function createMaterialDiagnosis(input: {
  storyboard: StoryboardDraft;
  materials: MaterialAsset[];
  structure?: ViralStructure;
  brief?: ContentBrief;
}): Promise<MaterialDiagnosis> {
  const response = await apiFetch("/api/creative/diagnosis", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<MaterialDiagnosis>(response);
}

export async function createExecutablePlan(input: {
  storyboard: StoryboardDraft;
  diagnosis: MaterialDiagnosis;
  structure?: ViralStructure;
  brief?: ContentBrief;
  materials?: MaterialAsset[];
}): Promise<ExecutablePlan> {
  const response = await apiFetch("/api/creative/executable-plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<ExecutablePlan>(response);
}

export async function regenerateCreativeScene(input: {
  sceneId: string;
  plan: ExecutablePlan;
  patch?: { subtitleDraft?: string; visualDirection?: string };
}): Promise<ExecutablePlan> {
  const response = await apiFetch(
    `/api/creative/scenes/${encodeURIComponent(input.sceneId)}/regenerate`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan: input.plan, patch: input.patch }),
    },
  );
  return parseProjectResponse<ExecutablePlan>(response);
}

export async function generateTimelineStream(
  input: {
    structure: ViralStructure;
    brief: ContentBrief;
    materials: MaterialAsset[];
    options: GenerationOptions;
  },
  handlers: StreamHandlers,
): Promise<void> {
  const response = await apiFetch("/api/generate/stream", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    throw new Error(`Stream request failed: ${response.status}`);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("No response body");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) continue;

        const json = trimmed.slice(6);
        if (!json) continue;

        try {
          const chunk = JSON.parse(json) as StreamChunk;
          switch (chunk.type) {
            case "gapReport":
              handlers.onGapReport?.(chunk.payload);
              break;
            case "scene":
              handlers.onScene?.(chunk.payload);
              break;
            case "timeline":
              handlers.onTimeline?.(chunk.payload as GeneratedTimeline);
              break;
            case "done":
              handlers.onDone?.();
              return;
            case "error":
              handlers.onError?.(
                typeof chunk.payload === "string"
                  ? chunk.payload
                  : "Stream error",
              );
              return;
          }
        } catch {
          // skip malformed chunks
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ---- Video job API ----

export async function createVideoJob(
  input: VideoGenerateRequest,
): Promise<VideoGenerateResponse> {
  const response = await apiFetch("/api/video/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<VideoGenerateResponse>(response);
}

export async function fetchVideoJob(
  jobId: string,
): Promise<VideoJobStatusResponse> {
  const response = await apiFetch(
    `/api/video/jobs/${encodeURIComponent(jobId)}`,
  );
  return parseProjectResponse<VideoJobStatusResponse>(response);
}

export function videoJobDownloadUrl(jobId: string): string {
  return `/api/video/jobs/${encodeURIComponent(jobId)}/download`;
}

export interface WorkflowGenerateRequest {
  planId: string;
  mode: "full-video" | "scene-regeneration";
  targetSceneId?: string;
  scenePlans: SceneGenerationPlan[];
  versionVariant?: VersionVariant;
}

export async function createWorkflowJob(
  input: WorkflowGenerateRequest,
  idempotencyKey: string = crypto.randomUUID(),
): Promise<WorkflowJob> {
  const response = await apiFetch("/api/video/workflows", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify(input),
  });
  return parseProjectResponse<WorkflowJob>(response);
}

export async function fetchWorkflowJob(jobId: string): Promise<WorkflowJob> {
  const response = await apiFetch(
    `/api/video/workflows/${encodeURIComponent(jobId)}`,
  );
  return parseProjectResponse<WorkflowJob>(response);
}

// ---- Project library API ----

export interface UserProjectsResponse {
  username: string;
  projects: ProjectRecord[];
}

export interface UserProjectResponse {
  username: string;
  project: ProjectRecord;
}

function userProjectsBase(username: string): string {
  return `/api/users/${encodeURIComponent(username)}/projects`;
}

async function parseProjectResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let body: { error?: string; details?: string } | undefined;
    try {
      body = await response.json();
    } catch {
      // ignore parse error
    }
    throw parseUploadError(response.status, body);
  }
  return (await response.json()) as T;
}

export interface SessionResponse {
  protected: boolean;
  username: string | null;
}

export async function fetchSession(): Promise<SessionResponse> {
  return parseProjectResponse<SessionResponse>(await apiFetch("/api/session"));
}

export async function loginSession(
  username: string,
  credential?: string,
): Promise<SessionResponse> {
  return parseProjectResponse<SessionResponse>(await apiFetch("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, ...(credential ? { credential } : {}) }),
  }));
}

export async function logoutSession(): Promise<void> {
  const response = await apiFetch("/api/session", { method: "DELETE" });
  if (!response.ok) throw parseUploadError(response.status);
}

export async function fetchUserProjects(
  username: string,
): Promise<UserProjectsResponse> {
  const response = await apiFetch(userProjectsBase(username));
  return parseProjectResponse<UserProjectsResponse>(response);
}

export async function saveUserProject(
  username: string,
  project: ProjectRecord,
  options: { create?: boolean } = {},
): Promise<UserProjectResponse> {
  const response = await apiFetch(
    options.create
      ? userProjectsBase(username)
      : `${userProjectsBase(username)}/${encodeURIComponent(project.id)}`,
    {
      method: options.create ? "POST" : "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ project }),
    },
  );
  return parseProjectResponse<UserProjectResponse>(response);
}

export async function deleteUserProject(
  username: string,
  projectId: string,
): Promise<{ username: string; projectId: string; deleted: boolean }> {
  const response = await apiFetch(
    `${userProjectsBase(username)}/${encodeURIComponent(projectId)}`,
    { method: "DELETE" },
  );
  return parseProjectResponse(response);
}

// ---- Admin config types (web-local, not in shared schema) ----

export interface AdminMiMoConfig {
  baseUrl: string;
  apiKey: string; // masked on GET, full key on PUT
  model: string;
  fps: number;
  mediaResolution: string;
}

export interface AdminDeepSeekConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AdminSeedanceConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  duration: number;
  ratio: string;
  cameraFixed: boolean;
  watermark: boolean;
  quality: "low" | "medium" | "high";
}

export interface AdminAiConfig {
  mimo: AdminMiMoConfig;
  deepseek: AdminDeepSeekConfig;
  seedance: AdminSeedanceConfig;
  publicBaseUrl: string;
}

export interface TestConnectionResult {
  ok: boolean;
  message: string;
}

export interface TestConnectionResponse {
  mimo?: TestConnectionResult;
  deepseek?: TestConnectionResult;
  seedance?: TestConnectionResult;
}

export interface AdminPromptListResponse {
  templates: PromptTemplate[];
}

export interface AdminPromptResponse {
  template: PromptTemplate;
}

export interface CreatePromptVersionInput {
  systemPrompt: string;
  userPromptTemplate: string;
  changelog: string;
}

// ---- Admin API functions ----

function adminHeaders(token: string): HeadersInit {
  return {
    "content-type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchAdminConfig(token: string): Promise<AdminAiConfig> {
  const response = await apiFetch("/api/admin/config", {
    headers: adminHeaders(token),
  });
  if (!response.ok) {
    throw parseUploadError(response.status);
  }
  return response.json();
}

export async function updateMiMoConfig(
  token: string,
  config: Omit<AdminMiMoConfig, "apiKey"> & { apiKey?: string },
): Promise<AdminMiMoConfig> {
  const body: Record<string, unknown> = { ...config };
  // Never send empty or masked key — only send if user provided a new full key
  if (
    !body.apiKey ||
    (typeof body.apiKey === "string" && body.apiKey.includes("****"))
  ) {
    delete body.apiKey;
  }
  const response = await apiFetch("/api/admin/config/mimo", {
    method: "PUT",
    headers: adminHeaders(token),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => undefined);
    throw parseUploadError(response.status, err);
  }
  return response.json();
}

export async function updateDeepSeekConfig(
  token: string,
  config: Omit<AdminDeepSeekConfig, "apiKey"> & { apiKey?: string },
): Promise<AdminDeepSeekConfig> {
  const body: Record<string, unknown> = { ...config };
  if (
    !body.apiKey ||
    (typeof body.apiKey === "string" && body.apiKey.includes("****"))
  ) {
    delete body.apiKey;
  }
  const response = await apiFetch("/api/admin/config/deepseek", {
    method: "PUT",
    headers: adminHeaders(token),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => undefined);
    throw parseUploadError(response.status, err);
  }
  return response.json();
}

export async function updatePublicBaseUrl(
  token: string,
  publicBaseUrl: string,
): Promise<{ publicBaseUrl: string }> {
  const response = await apiFetch("/api/admin/config/public-base-url", {
    method: "PUT",
    headers: adminHeaders(token),
    body: JSON.stringify({ publicBaseUrl }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => undefined);
    throw parseUploadError(response.status, err);
  }
  return response.json();
}

export async function updateSeedanceConfig(
  token: string,
  config: Omit<AdminSeedanceConfig, "apiKey"> & { apiKey?: string },
): Promise<AdminSeedanceConfig> {
  const body: Record<string, unknown> = { ...config };
  if (
    !body.apiKey ||
    (typeof body.apiKey === "string" && body.apiKey.includes("****"))
  ) {
    delete body.apiKey;
  }
  const response = await apiFetch("/api/admin/config/seedance", {
    method: "PUT",
    headers: adminHeaders(token),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => undefined);
    throw parseUploadError(response.status, err);
  }
  return response.json();
}

export async function testConnection(
  token: string,
  provider: "mimo" | "deepseek" | "seedance",
): Promise<TestConnectionResponse> {
  const response = await apiFetch("/api/admin/config/test-connection", {
    method: "POST",
    headers: adminHeaders(token),
    body: JSON.stringify({ provider }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => undefined);
    throw parseUploadError(response.status, err);
  }
  return response.json();
}

export async function fetchAdminPrompts(
  token: string,
): Promise<AdminPromptListResponse> {
  const response = await apiFetch("/api/admin/prompts", {
    headers: adminHeaders(token),
  });
  return parseProjectResponse<AdminPromptListResponse>(response);
}

export async function fetchAdminPrompt(
  token: string,
  id: string,
): Promise<AdminPromptResponse> {
  const response = await apiFetch(
    `/api/admin/prompts/${encodeURIComponent(id)}`,
    {
      headers: adminHeaders(token),
    },
  );
  return parseProjectResponse<AdminPromptResponse>(response);
}

export async function createAdminPromptVersion(
  token: string,
  id: string,
  input: CreatePromptVersionInput,
): Promise<AdminPromptResponse> {
  const response = await apiFetch(
    `/api/admin/prompts/${encodeURIComponent(id)}/versions`,
    {
      method: "POST",
      headers: adminHeaders(token),
      body: JSON.stringify(input),
    },
  );
  return parseProjectResponse<AdminPromptResponse>(response);
}

export async function activateAdminPromptVersion(
  token: string,
  id: string,
  version: string,
): Promise<AdminPromptResponse> {
  const response = await apiFetch(
    `/api/admin/prompts/${encodeURIComponent(id)}/active-version`,
    {
      method: "PUT",
      headers: adminHeaders(token),
      body: JSON.stringify({ version }),
    },
  );
  return parseProjectResponse<AdminPromptResponse>(response);
}

export async function rollbackAdminPrompt(
  token: string,
  id: string,
): Promise<AdminPromptResponse> {
  const response = await apiFetch(
    `/api/admin/prompts/${encodeURIComponent(id)}/rollback`,
    {
      method: "POST",
      headers: adminHeaders(token),
    },
  );
  return parseProjectResponse<AdminPromptResponse>(response);
}
async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  let username: string | null = null;
  try {
    username = localStorage.getItem("bod-username")?.trim() ?? null;
  } catch {
    username = null;
  }
  if (!username) return init === undefined ? fetch(input) : fetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set("x-user-id", encodeURIComponent(username));
  return fetch(input, {
    ...init,
    headers: Object.fromEntries(headers.entries()),
  });
}
