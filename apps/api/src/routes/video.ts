import { linkRun, traceFallback, traceRun } from "../services/diagnostics";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  GeneratedTimelineSchema,
  SceneGenerationPlanSchema,
  VersionVariantSchema,
  WorkflowJobSchema,
  cleanDisplayText,
  dedupeDisplayTexts,
  toCaptionText,
  type GenerationRoute,
  type SceneGenerationPlan,
  type WorkflowArtifact,
} from "@bod/shared";
import {
  renderTimeline,
  renderFilm,
  type RenderSceneInput,
} from "@bod/renderer";
import type { SeedanceProvider } from "../providers/types";
import {
  VideoGenerateRequestSchema,
  VideoGenerateResponseSchema,
  VideoJobStatusResponseSchema,
} from "../providers/types";
import {
  createVideoJob,
  createWorkflowJob,
  getVideoJob,
  getWorkflowJob,
  appendWorkflowJobEvent,
  listWorkflowJobEvents,
  subscribeWorkflowJob,
  listVideoJobs,
  updateVideoJob,
  updateWorkflowJob,
  syncSeedanceStatus,
} from "../services/videoJobStore";
import {
  generatedVideoDir,
  isGeneratedVideoFilename,
  persistGeneratedVideo,
} from "../services/generatedVideoStore";
import { resolveAbsoluteMediaUrl } from "../utils/mediaUrl";
import { incrementMetric, measureOperation } from "../services/observability";
import {
  CapacityError,
  createWorkflowQueue,
  renderQueue,
  BoundedQueue,
} from "../services/workQueue";
import { providerRequestContext } from "../providers/requestContext";
import { VideoQuotaError } from "../services/videoQuota";
import { abortableDelay } from "../providers/httpClient";
import { beginSse } from "../services/sse";
import { requestOwner } from "../services/ownership";
import { durableMode } from "../workflows/config";
import { openDurableQueue } from "../workflows/queue";
import { serveDurableEvents } from "../workflows/events";
import {
  registerMediaOwner,
  mediaCapability,
  canAccessMedia,
} from "../services/mediaAccess";

// ── Video Generation Routes ──────────────────────────────────────
// Seedance 视频生成 API 路由。
//
//   POST /api/video/generate      创建视频生成任务
//   GET  /api/video/jobs/:id      查询任务状态
//   GET  /api/video/jobs/:id/download  下载生成的视频
//
// 当 Seedance 不可用或创建失败时，自动回退到 Remotion 渲染。

const RENDER_DIR = join(process.cwd(), "renders");
const videoBodySchema = { type: "object", additionalProperties: true } as const;

// 允许 job-{uuid}.mp4（最终成片）和 clip-{uuid}.mp4（下载的 Seedance 片段）
// 两种文件名，拒绝路径穿越攻击。
const RENDER_FILENAME_RE =
  /^(job|clip)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp4$/i;

// Remotion 渲染进度（内存存储，仅用于非 Seedance 任务）
const remotionProgress = new Map<string, number>();

// ── Seedance 片段去重缓存 ─────────────────────────────────────────
// 相同内容（concise prompt + 参数）只生成一次，下次复用已下载的片段。
// key = sha256(model-agnostic content hash)；value = 本地可访问的片段 URL。
interface CachedClip {
  url: string;
  createdAt: number;
}
const seedanceClipCache = new Map<string, CachedClip>();
type ClipResult =
  | { ok: true; url: string; taskId: string; deduped: boolean }
  | { ok: false; reason: string };
const pendingClips = new Map<string, Promise<ClipResult>>();
const SEEDANCE_CLIP_TTL_MS = 60 * 60 * 1000;

/** 测试用：清空片段缓存 */
export function resetSeedanceClipCache(): void {
  seedanceClipCache.clear();
  pendingClips.clear();
}

function pruneClipCache() {
  const now = Date.now();
  for (const [key, value] of seedanceClipCache) {
    if (now - value.createdAt > SEEDANCE_CLIP_TTL_MS) {
      seedanceClipCache.delete(key);
    }
  }
}

// Seedance 轮询默认配置（可由 route options 覆盖以加速测试）
const DEFAULT_SEEDANCE_POLL_INTERVAL_MS = 4000;
const DEFAULT_SEEDANCE_POLL_TIMEOUT_MS = 6 * 60 * 1000;

const WorkflowGenerateRequestSchema = z.object({
  planId: z.string().min(1),
  mode: z.enum(["full-video", "scene-regeneration"]).default("full-video"),
  targetSceneId: z.string().min(1).optional(),
  scenePlans: z.array(SceneGenerationPlanSchema).min(1),
  versionVariant: VersionVariantSchema.default("balanced"),
});

function zodErrorResponse(message: string, path: string[]) {
  return {
    error: "Request validation failed",
    code: "ZOD_VALIDATION_ERROR",
    details: [{ path: path.join("."), message }],
  };
}

// ── Remotion fallback ────────────────────────────────────────────

/** 从 prompt 构建最简单的单场景时间线用于 Remotion fallback */
function buildFallbackTimeline(input: {
  sceneId: string;
  prompt: string;
  durationSeconds: number;
}) {
  return GeneratedTimelineSchema.parse({
    id: `fallback-timeline-${input.sceneId}`,
    title: "Remotion Fallback Render",
    totalDurationSeconds: input.durationSeconds,
    scenes: [
      {
        id: `fallback-scene-${input.sceneId}`,
        startSeconds: 0,
        durationSeconds: input.durationSeconds,
        title: toCaptionText(input.prompt, {
          maxLength: 16,
          fallback: "创作镜头",
        }),
        script: toCaptionText(input.prompt, {
          maxLength: 40,
          fallback: "创作镜头",
        }),
        visualDirection: cleanDisplayText(input.prompt, {
          fallback: "创作镜头",
        }),
        sourceSlotIds: ["fallback-slot"],
        materialAssetIds: [],
        packaging: ["标准包装"],
        gapHandledBy: "aigc" as const,
      },
    ],
    packagingSummary: ["标准包装"],
    validationNotes: ["由 Remotion 兜底渲染生成 — Seedance 暂不可用"],
  });
}

/** Remotion 渲染回退 */
async function renderWithRemotion(
  jobId: string,
  input: { sceneId: string; prompt: string; durationSeconds: number },
  signal?: AbortSignal,
): Promise<string> {
  await mkdir(RENDER_DIR, { recursive: true });

  const timeline = buildFallbackTimeline(input);
  const outputPath = join(RENDER_DIR, `${jobId}.mp4`);

  const result = await renderQueue.run(
    () =>
      renderTimeline({
        signal,
        timeline,
        outputPath,
        fps: 24,
        onProgress: (percent: number) => {
          remotionProgress.set(jobId, percent);
        },
      }),
    signal,
  );

  remotionProgress.set(jobId, 100);
  await registerMediaOwner(
    result.outputPath,
    getVideoJob(jobId)?.ownerId ?? "demo",
  );
  return result.outputPath;
}

function stringParam(
  params: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = params[key];
  return typeof value === "string" && value.trim().length > 0
    ? value
    : undefined;
}

function numericParam(
  params: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = params[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function scenePlanTitle(plan: SceneGenerationPlan): string {
  return stringParam(plan.params, "title") ?? plan.displayLabel;
}

function scenePlanScript(plan: SceneGenerationPlan): string {
  return (
    stringParam(plan.params, "script") ??
    stringParam(plan.params, "copy") ??
    stringParam(plan.params, "prompt") ??
    plan.reason
  );
}

function scenePlanDuration(plan: SceneGenerationPlan): number {
  return Math.max(
    4,
    Math.min(12, numericParam(plan.params, "durationSeconds") ?? 4),
  );
}

// ── Multi-engine workflow execution ──────────────────────────────
// Each scene resolves to a media kind, then Remotion stitches everything
// (Seedance/reused clips + cards + motion graphics) into one MP4 with
// subtitle/packaging overlays.

export interface WorkflowExecContext {
  signal?: AbortSignal;
  ownerId: string;
  seedance: SeedanceProvider;
  downloadClip: (url: string, filepath: string) => Promise<void>;
  pollIntervalMs: number;
  pollTimeoutMs: number;
  durable?: boolean;
  notify?: (
    patch: Partial<
      Pick<import("@bod/shared").WorkflowJob, "status" | "artifacts">
    >,
    message: string,
  ) => Promise<unknown>;
}

interface SceneMedia {
  kind: RenderSceneInput["kind"];
  mediaUrl?: string;
  fallbackReason?: string;
  usedSeedance?: boolean;
  seedanceTaskId?: string;
}

function internalMediaBase(): string {
  const explicit =
    process.env.INTERNAL_MEDIA_BASE_URL || process.env.PUBLIC_BASE_URL;
  if (explicit && explicit.trim().length > 0) {
    return explicit.replace(/\/+$/, "");
  }
  return `http://127.0.0.1:${process.env.PORT ?? 8787}`;
}

/** Resolve a possibly-relative media path to an absolute URL the renderer can fetch. */
function toAbsoluteMediaUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${internalMediaBase()}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** A short, visual-only Seedance prompt (no subtitle text), capped for clip quality. */
function conciseSeedancePrompt(plan: SceneGenerationPlan): string {
  const explicit = stringParam(plan.params, "seedancePrompt");
  const source =
    explicit ??
    stringParam(plan.params, "visualDirection") ??
    scenePlanTitle(plan);
  const oneLine = source.replace(/\s+/g, " ").trim();
  return oneLine.length > 120 ? `${oneLine.slice(0, 117)}...` : oneLine;
}

function dedupeKeyFor(input: {
  prompt: string;
  duration: number;
  ratio: string;
  imageUrl?: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        prompt: input.prompt,
        duration: input.duration,
        ratio: input.ratio,
        imageUrl: input.imageUrl ?? null,
      }),
    )
    .digest("hex")
    .slice(0, 32);
}

/** Resolve a reusable uploaded asset (video or image) referenced by the scene plan. */
function resolveReusableMedia(
  plan: SceneGenerationPlan,
): { url: string; kind: "clip" | "image" } | null {
  const mediaUrl =
    stringParam(plan.params, "mediaUrl") ??
    stringParam(plan.params, "imageUrl");
  if (!mediaUrl) return null;
  const mediaType = stringParam(plan.params, "mediaType");
  const isVideo =
    mediaType === "video" || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(mediaUrl);
  return {
    url: toAbsoluteMediaUrl(mediaUrl),
    kind: isVideo ? "clip" : "image",
  };
}

async function pollSeedanceToCompletion(
  ctx: WorkflowExecContext,
  taskId: string,
): Promise<import("../providers/types").SeedanceTaskStatus> {
  const deadline = Date.now() + ctx.pollTimeoutMs;
  for (;;) {
    ctx.signal?.throwIfAborted();
    const status = await ctx.seedance.pollTask(taskId);
    if (status.status === "succeeded" || status.status === "failed") {
      return status;
    }
    if (Date.now() >= deadline) {
      return {
        ...status,
        status: "failed",
        error: "Seedance generation timed out",
      };
    }
    await abortableDelay(ctx.pollIntervalMs, ctx.signal);
  }
}

/** Generate (or reuse a cached) Seedance clip and download it locally. */
async function acquireSeedanceClip(
  ctx: WorkflowExecContext,
  plan: SceneGenerationPlan,
): Promise<
  | { ok: true; url: string; taskId: string; deduped: boolean }
  | { ok: false; reason: string }
> {
  const ratio = stringParam(plan.params, "ratio") ?? "16:9";
  const duration = scenePlanDuration(plan);
  const imageUrl = stringParam(plan.params, "imageUrl");
  const absoluteImage = imageUrl ? toAbsoluteMediaUrl(imageUrl) : undefined;
  const prompt = conciseSeedancePrompt(plan);
  const key = `${ctx.ownerId}:${ctx.seedance.cacheIdentity ?? ctx.seedance.name}:${dedupeKeyFor({ prompt, duration, ratio, imageUrl: absoluteImage })}`;

  pruneClipCache();
  const cached = ctx.durable ? undefined : seedanceClipCache.get(key);
  if (cached) {
    return { ok: true, url: cached.url, taskId: "cached", deduped: true };
  }
  const pending = ctx.durable ? undefined : pendingClips.get(key);
  if (pending) {
    const result = await pending;
    return result.ok ? { ...result, deduped: true } : result;
  }
  const generation = (async (): Promise<ClipResult> => {
    try {
      const created = await ctx.seedance.createTask({
        sceneId: plan.sceneId,
        prompt,
        durationSeconds: duration,
        ratio,
        imageUrl: absoluteImage?.startsWith("http") ? absoluteImage : undefined,
      });

      let status = created;
      if (status.status !== "succeeded" && status.status !== "failed") {
        status = await pollSeedanceToCompletion(ctx, created.taskId);
      }

      if (status.status !== "succeeded" || !status.resultUrl) {
        return {
          ok: false,
          reason: seedanceFallbackReason(
            status.error ?? "Seedance did not return a video",
          ),
        };
      }

      await mkdir(RENDER_DIR, { recursive: true });
      const filename = `clip-${randomUUID()}.mp4`;
      const filepath = join(RENDER_DIR, filename);
      await ctx.downloadClip(toAbsoluteMediaUrl(status.resultUrl), filepath);
      await registerMediaOwner(filepath, ctx.ownerId);
      const url = mediaCapability(
        `${internalMediaBase()}/api/renders/${filename}`,
        ctx.ownerId,
      );
      if (!ctx.durable)
        seedanceClipCache.set(key, { url, createdAt: Date.now() });
      return { ok: true, url, taskId: created.taskId, deduped: false };
    } catch (error) {
      if (ctx.durable || error instanceof VideoQuotaError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, reason: seedanceFallbackReason(message) };
    }
  })();
  if (!ctx.durable) pendingClips.set(key, generation);
  try {
    return await generation;
  } finally {
    if (!ctx.durable) pendingClips.delete(key);
  }
}

async function resolveSceneMedia(
  ctx: WorkflowExecContext,
  plan: SceneGenerationPlan,
): Promise<SceneMedia> {
  if (plan.route === "seedance-video") {
    const clip = await acquireSeedanceClip(ctx, plan);
    if (clip.ok) {
      return {
        kind: "clip",
        mediaUrl: clip.url,
        usedSeedance: !clip.deduped,
        seedanceTaskId: clip.deduped ? undefined : clip.taskId,
      };
    }
    return { kind: "card", fallbackReason: clip.reason };
  }

  if (plan.route === "material-reuse" || plan.route === "crop-zoom") {
    const media = resolveReusableMedia(plan);
    if (media) return { kind: media.kind, mediaUrl: media.url };
    return {
      kind: "card",
      fallbackReason: `${plan.displayLabel} 缺少可用素材，已改用字幕卡片`,
    };
  }

  if (plan.route === "hyperframes-html") return { kind: "motion" };
  if (plan.route === "dynamic-card") return { kind: "title" };
  return { kind: "card" };
}

function accentForRoute(route: GenerationRoute): string | undefined {
  if (
    route === "seedance-video" ||
    route === "material-reuse" ||
    route === "crop-zoom"
  ) {
    return "#38bdf8";
  }
  if (route === "hyperframes-html") return "#22d3ee";
  if (route === "dynamic-card") return "#f59e0b";
  return "#2563eb";
}

function buildRenderScene(
  plan: SceneGenerationPlan,
  media: SceneMedia,
): RenderSceneInput {
  // Keep on-screen text short, single-language Chinese, and free of the
  // production metadata (视觉方向/包装) the prompt builders append. At most one
  // packaging chip so the lower-third stays clean instead of cluttered.
  const packaging = dedupeDisplayTexts(
    plan.packagingAtoms.length > 0
      ? plan.packagingAtoms.map((atom) => atom.label)
      : [plan.displayLabel],
  ).slice(0, 1);
  return {
    id: plan.sceneId,
    kind: media.kind,
    mediaUrl: media.mediaUrl,
    title: toCaptionText(scenePlanTitle(plan), { maxLength: 16 }),
    subtitle: toCaptionText(scenePlanScript(plan), { maxLength: 40 }),
    packaging,
    durationSeconds: scenePlanDuration(plan),
    accent: accentForRoute(plan.route),
  };
}

/** Background worker: resolve media per scene, stitch with Remotion, persist. */
export async function processWorkflowJob(input: {
  jobId: string;
  scenePlans: SceneGenerationPlan[];
  ctx: WorkflowExecContext;
}): Promise<void> {
  const { jobId, scenePlans, ctx } = input;
  const artifactJobId = ctx.durable ? `job-${randomUUID()}` : jobId;
  const fallbackReasons: string[] = [];
  const metadataArtifacts: WorkflowArtifact[] = [];
  let usedRealSeedance = false;
  const notify = async (
    patch: Partial<
      Pick<import("@bod/shared").WorkflowJob, "status" | "artifacts">
    >,
    message: string,
  ) => {
    if (ctx.notify) {
      await ctx.notify(patch, message);
      return;
    }
    updateWorkflowJob(jobId, patch);
    appendWorkflowJobEvent(jobId, {
      status: patch.status?.status ?? "rendering",
      progress: patch.status?.progress ?? 0,
      message,
    });
  };
  let progressWrites = Promise.resolve();
  let progressError: unknown;

  try {
    const renderScenes: RenderSceneInput[] = [];
    for (let i = 0; i < scenePlans.length; i += 1) {
      const plan = scenePlans[i];
      const media = await resolveSceneMedia(ctx, plan);
      if (media.fallbackReason) {
        traceFallback(media.fallbackReason);
        fallbackReasons.push(media.fallbackReason);
        incrementMetric("fallbacks");
      }
      if (media.usedSeedance) {
        usedRealSeedance = true;
        if (media.seedanceTaskId) {
          metadataArtifacts.push({
            id: `${jobId}-${plan.sceneId}-seedance-task`,
            type: "metadata",
            url: `/api/video/workflows/${jobId}`,
            label: `Seedance task: ${media.seedanceTaskId}`,
            mimeType: "application/json",
          });
        }
      }
      renderScenes.push(buildRenderScene(plan, media));

      const progress = Math.round(10 + ((i + 1) / scenePlans.length) * 55);
      await notify(
        {
          status: {
            status: "rendering",
            progress,
            updatedAt: new Date().toISOString(),
          },
        },
        `场景 ${i + 1}/${scenePlans.length} 已就绪`,
      );
    }

    await mkdir(RENDER_DIR, { recursive: true });
    const outputPath = join(RENDER_DIR, `${artifactJobId}.mp4`);
    await renderQueue.run(
      () =>
        measureOperation("render", () =>
          renderFilm({
            signal: ctx.signal,
            scenes: renderScenes,
            outputPath,
            fps: 30,
            onProgress: (percent: number) => {
              const progress = Math.min(99, 70 + Math.round(percent * 0.29));
              remotionProgress.set(jobId, progress);
              if (ctx.notify) {
                progressWrites = progressWrites
                  .then(async () => {
                    await notify(
                      {
                        status: {
                          status: "rendering",
                          progress,
                          updatedAt: new Date().toISOString(),
                        },
                      },
                      "合成最终视频",
                    );
                  })
                  .catch((error: unknown) => {
                    progressError = error;
                  });
              } else
                appendWorkflowJobEvent(jobId, {
                  status: "rendering",
                  progress,
                  message: "合成最终视频",
                });
            },
          }),
        ),
      ctx.signal,
    );
    await progressWrites;
    if (progressError) throw progressError;
    ctx.signal?.throwIfAborted();
    remotionProgress.set(jobId, 100);

    await registerMediaOwner(outputPath, ctx.ownerId);
    const persisted = await persistGeneratedVideo({
      jobId: artifactJobId,
      sourcePath: outputPath,
      ownerId: ctx.ownerId,
    });
    const artifacts: WorkflowArtifact[] = [
      {
        id: `${jobId}-preview`,
        type: "preview",
        url: persisted.url,
        label: "Preview MP4",
        mimeType: "video/mp4",
      },
      {
        id: `${jobId}-download`,
        type: "download",
        url: persisted.url,
        label: "Download MP4",
        mimeType: "video/mp4",
      },
      ...metadataArtifacts,
    ];

    const status =
      fallbackReasons.length > 0
        ? {
            status: "fallback" as const,
            progress: 100,
            failureReason: fallbackReasons.join("; "),
            fallbackLabel: usedRealSeedance
              ? "部分场景使用字幕卡兜底"
              : "字幕卡兜底",
            updatedAt: new Date().toISOString(),
          }
        : {
            status: "succeeded" as const,
            progress: 100,
            updatedAt: new Date().toISOString(),
          };

    await notify(
      { status, artifacts },
      status.status === "fallback" ? status.failureReason : "视频合成完成",
    );
  } catch (error) {
    if (ctx.durable) throw error;
    const failureReason =
      error instanceof Error ? error.message : "Workflow render failed";
    updateWorkflowJob(jobId, {
      status: {
        status: "failed",
        progress: 0,
        failureReason,
        updatedAt: new Date().toISOString(),
      },
    });
    appendWorkflowJobEvent(jobId, {
      status: "failed",
      progress: 0,
      message: failureReason,
    });
  }
}

export async function defaultDownloadClip(
  url: string,
  filepath: string,
): Promise<void> {
  const controller = new AbortController();
  const caller = providerRequestContext.getStore()?.signal;
  const signal = caller
    ? AbortSignal.any([caller, controller.signal])
    : controller.signal;
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const response = await fetch(url, { signal, redirect: "follow" });
    if (!response.ok) {
      throw new Error(`Clip download failed: ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    await writeFile(filepath, buffer);
  } finally {
    clearTimeout(timeout);
  }
}

// ── 安全 Seedance 调用 ───────────────────────────────────────────

/**
 * 尝试调用 Seedance createTask。
 * 如果 Seedance 不可用（API key 未配置、连接失败等），返回 null。
 */
async function safeSeedanceCreate(
  seedance: SeedanceProvider,
  input: {
    sceneId: string;
    prompt: string;
    durationSeconds: number;
    ratio: string;
    imageUrl?: string;
  },
): Promise<
  | { ok: true; taskId: string; initialStatus: string; resultUrl?: string }
  | { ok: false; failureReason: string }
> {
  try {
    const result = await seedance.createTask({
      sceneId: input.sceneId,
      prompt: input.prompt,
      durationSeconds: input.durationSeconds,
      ratio: input.ratio,
      imageUrl: input.imageUrl,
    });
    return {
      ok: true,
      taskId: result.taskId,
      initialStatus: result.status,
      resultUrl: result.resultUrl,
    };
  } catch (error) {
    if (error instanceof CapacityError || error instanceof VideoQuotaError) throw error;
    providerRequestContext.getStore()?.signal.throwIfAborted();
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `Seedance createTask failed, falling back to Remotion: ${message}`,
    );
    return {
      ok: false,
      failureReason: seedanceFallbackReason(message),
    };
  }
}

function seedanceFallbackReason(message: string): string {
  if (
    /SEEDANCE_API_KEY|ARK API Key|api key|required|configured|config/i.test(
      message,
    )
  ) {
    return "AI video generation is not configured; rendered Remotion fallback";
  }
  return "AI video generation unavailable; rendered Remotion fallback";
}

// ── 路由注册 ─────────────────────────────────────────────────────

export interface VideoRoutesOptions {
  seedance?: SeedanceProvider;
  resolveSeedance?: () => SeedanceProvider;
  /** Injectable clip downloader (tests provide a stub to avoid real network). */
  downloadClip?: (url: string, filepath: string) => Promise<void>;
  seedancePollIntervalMs?: number;
  seedancePollTimeoutMs?: number;
}

function getSeedanceProvider(options: VideoRoutesOptions): SeedanceProvider {
  if (options.seedance) return options.seedance;
  if (options.resolveSeedance) return options.resolveSeedance();
  throw new Error("Video routes require seedance or resolveSeedance");
}

function buildExecContext(options: VideoRoutesOptions): WorkflowExecContext {
  return {
    ownerId: "demo",
    seedance: getSeedanceProvider(options),
    downloadClip: options.downloadClip ?? defaultDownloadClip,
    pollIntervalMs:
      options.seedancePollIntervalMs ?? DEFAULT_SEEDANCE_POLL_INTERVAL_MS,
    pollTimeoutMs:
      options.seedancePollTimeoutMs ?? DEFAULT_SEEDANCE_POLL_TIMEOUT_MS,
  };
}

export async function videoRoutes(
  app: FastifyInstance,
  options: VideoRoutesOptions,
) {
  const workflowQueue = createWorkflowQueue();
  const durable = durableMode()
    ? await openDurableQueue((error) =>
        app.log.error({ err: error }, "Durable workflow queue error"),
      )
    : undefined;
  const legacyQueue = new BoundedQueue(4, 16);
  const lifecycle = new AbortController();
  const legacyReservations = new Map<string, () => void>();
  const pendingPolls = new Map<
    string,
    Promise<import("../providers/types").SeedanceTaskStatus>
  >();
  const pollTask = (taskId: string, ownerId: string) => {
    const pending = pendingPolls.get(taskId);
    if (pending) return pending;
    const polling = providerRequestContext.run(
      { signal: lifecycle.signal, ownerId },
      () => getSeedanceProvider(options).pollTask(taskId),
    );
    pendingPolls.set(taskId, polling);
    void polling
      .finally(() => {
        pendingPolls.delete(taskId);
      })
      .catch(() => undefined);
    return polling;
  };
  const pollTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const activeStreams = new Set<() => void>();
  let closed = false;
  app.addHook("preClose", async () => {
    closed = true;
    lifecycle.abort(new Error("Server shutting down"));
    workflowQueue.close();
    legacyQueue.close();
    for (const release of legacyReservations.values()) release();
    legacyReservations.clear();
    for (const timer of pollTimers.values()) clearTimeout(timer);
    pollTimers.clear();
    for (const end of activeStreams) end();
    await durable?.close();
  });
  const startPolling = (jobId: string) => {
    const deadline =
      Date.now() +
      (options.seedancePollTimeoutMs ?? DEFAULT_SEEDANCE_POLL_TIMEOUT_MS);
    const poll = async () => {
      pollTimers.delete(jobId);
      const job = getVideoJob(jobId);
      if (
        closed ||
        !job?.seedanceTaskId ||
        ["succeeded", "failed", "fallback"].includes(job.status)
      ) {
        legacyReservations.get(jobId)?.();
        legacyReservations.delete(jobId);
        return;
      }
      if (Date.now() >= deadline) {
        updateVideoJob(jobId, {
          status: "failed",
          error: "Seedance generation timed out",
        });
        legacyReservations.get(jobId)?.();
        legacyReservations.delete(jobId);
        return;
      }
      try {
        const status = await pollTask(job.seedanceTaskId, job.ownerId);
        if (!closed) syncSeedanceStatus(job, status);
      } catch {
        incrementMetric("retries");
      }
      if (
        !closed &&
        !["succeeded", "failed", "fallback"].includes(job.status)
      ) {
        const timer = setTimeout(() => {
          void poll();
        }, options.seedancePollIntervalMs ?? DEFAULT_SEEDANCE_POLL_INTERVAL_MS);
        timer.unref();
        pollTimers.set(jobId, timer);
      } else {
        legacyReservations.get(jobId)?.();
        legacyReservations.delete(jobId);
      }
    };
    const timer = setTimeout(() => {
      void poll();
    }, 10);
    timer.unref();
    pollTimers.set(jobId, timer);
  };

  app.post(
    "/api/video/workflows",
    { schema: { body: videoBodySchema } },
    async (request, reply) => {
      const parsed = WorkflowGenerateRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "Request validation failed",
          code: "ZOD_VALIDATION_ERROR",
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        });
      }

      const input = parsed.data;
      const selectedScenePlans =
        input.mode === "scene-regeneration"
          ? input.scenePlans.filter(
              (plan) => plan.sceneId === input.targetSceneId,
            )
          : input.scenePlans;

      if (
        input.mode === "scene-regeneration" &&
        selectedScenePlans.length === 0
      ) {
        return reply
          .status(400)
          .send(
            zodErrorResponse("targetSceneId must reference one of scenePlans", [
              "targetSceneId",
            ]),
          );
      }

      if (durable) {
        const key = request.headers["idempotency-key"];
        if (
          key !== undefined &&
          (typeof key !== "string" || !/^[\w-]{1,128}$/.test(key))
        )
          return reply
            .code(400)
            .send({ error: "Invalid idempotency key", code: "BAD_REQUEST" });
        const job = await durable.repository.submit(
          { ...input, scenePlans: selectedScenePlans },
          requestOwner(request),
          key as string | undefined,
        );
        linkRun(job.jobId);
        void durable.queue
          .dispatch()
          .catch((error: unknown) =>
            request.log.error({ err: error }, "Outbox publication deferred"),
          );
        return reply.code(202).send(job);
      }
      if (!workflowQueue.hasCapacity()) throw new CapacityError();
      const job = createWorkflowJob({
        ownerId: requestOwner(request),
        planId: input.planId,
        mode: input.mode,
        targetSceneId: input.targetSceneId,
        scenePlans: selectedScenePlans,
        versionVariant: input.versionVariant,
      });
      request.log.info(
        { jobId: job.jobId, planId: job.planId, requestId: request.id },
        "Workflow admitted",
      );

      linkRun(job.jobId);
      // Mark as rendering and start background processing. Seedance generation can
      // take minutes, so we return the job immediately and let the front end poll
      // GET /api/video/workflows/:id (and SSE events) until terminal.
      const ctx = buildExecContext(options);
      ctx.ownerId = requestOwner(request);
      ctx.signal = lifecycle.signal;
      void workflowQueue
        .run(async () => {
          updateWorkflowJob(job.jobId, {
            status: {
              status: "rendering",
              progress: 5,
              updatedAt: new Date().toISOString(),
            },
          });
          appendWorkflowJobEvent(job.jobId, {
            status: "rendering",
            progress: 5,
            message: "工作流已开始",
          });
          await providerRequestContext.run(
            { signal: lifecycle.signal, ownerId: ctx.ownerId },
            () =>
              traceRun("workflow", job.jobId, () => measureOperation("workflow", () =>
                processWorkflowJob({
                  jobId: job.jobId,
                  scenePlans: selectedScenePlans,
                  ctx,
                }),
              )),
          );
        })
        .catch((error: unknown) => {
          updateWorkflowJob(job.jobId, {
            status: {
              status: "failed",
              progress: 0,
              failureReason:
                error instanceof Error ? error.message : "Queue closed",
              updatedAt: new Date().toISOString(),
            },
          });
          appendWorkflowJobEvent(job.jobId, {
            status: "failed",
            progress: 0,
            message: "工作流停止",
          });
        });

      return WorkflowJobSchema.parse(getWorkflowJob(job.jobId) ?? job);
    },
  );

  app.get("/api/video/workflows/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const job = durable
      ? await durable.repository.get(id, requestOwner(request))
      : getWorkflowJob(id, requestOwner(request));
    if (!job) {
      return reply.status(404).send({
        error: `Workflow job ${id} not found`,
        code: "NOT_FOUND",
      });
    }
    return WorkflowJobSchema.parse(job);
  });

  app.get("/api/video/workflows/:id/events", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (durable)
      return serveDurableEvents(
        durable.repository,
        id,
        requestOwner(request),
        request,
        reply,
        activeStreams,
      );
    const job = getWorkflowJob(id, requestOwner(request));
    if (!job) {
      return reply.status(404).send({
        error: `Workflow job ${id} not found`,
        code: "NOT_FOUND",
      });
    }

    const stream = beginSse(reply);
    activeStreams.add(stream.end);
    let pending = Promise.resolve();
    const send = (
      event: import("../services/videoJobStore").WorkflowJobEvent,
    ) => {
      pending = pending
        .then(async () => {
          await stream.send(event);
          if (["succeeded", "failed", "fallback"].includes(event.status))
            stream.end();
        })
        .catch(() => {
          stream.end();
        });
    };
    const unsubscribe = subscribeWorkflowJob(id, send);
    stream.signal.addEventListener(
      "abort",
      () => {
        unsubscribe();
        activeStreams.delete(stream.end);
      },
      { once: true },
    );
    reply.raw.once("finish", () => {
      unsubscribe();
      activeStreams.delete(stream.end);
    });
    for (const event of listWorkflowJobEvents(id)) send(event);
  });

  app.get("/api/generated-videos/:filename", async (request, reply) => {
    const { filename } = request.params as { filename: string };

    if (!isGeneratedVideoFilename(filename)) {
      return reply.status(400).send({
        error: "Invalid generated video filename",
        code: "BAD_REQUEST",
      });
    }

    const filepath = join(generatedVideoDir(), filename);
    if (
      !(await canAccessMedia(
        filepath,
        requestOwner(request),
        (request.query as { access?: string }).access,
      ))
    )
      return reply
        .code(404)
        .send({ error: "Generated video not found", code: "NOT_FOUND" });

    try {
      const fileStat = await stat(filepath);
      if (!fileStat.isFile()) {
        return reply.status(404).send({
          error: "Generated video not found",
          code: "NOT_FOUND",
        });
      }

      reply.type("video/mp4");
      reply.header("cache-control", "private, no-store");
      return reply.send(createReadStream(filepath));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return reply.status(404).send({
          error: "Generated video not found",
          code: "NOT_FOUND",
        });
      }
      throw err;
    }
  });

  // ── POST /api/video/generate ───────────────────────────────────

  app.post(
    "/api/video/generate",
    { schema: { body: videoBodySchema } },
    async (request, reply) => {
      const parsed = VideoGenerateRequestSchema.safeParse(request.body);

      if (!parsed.success) {
        return reply.status(400).send({
          error: "Request validation failed",
          code: "ZOD_VALIDATION_ERROR",
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        });
      }

      const input = parsed.data;
      if (!legacyQueue.hasCapacity() || !renderQueue.hasCapacity())
        throw new CapacityError();
      const caller = providerRequestContext.getStore()?.signal;
      const submissionSignal = caller
        ? AbortSignal.any([caller, lifecycle.signal])
        : lifecycle.signal;
      const release = await legacyQueue.acquire(submissionSignal);

      // 尝试 Seedance
      const imageUrl = input.imageUrl
        ? resolveAbsoluteMediaUrl(input.imageUrl)
        : undefined;

      let seedanceResult: Awaited<ReturnType<typeof safeSeedanceCreate>>;
      try {
        seedanceResult = await providerRequestContext.run(
          { signal: submissionSignal, ownerId: requestOwner(request) },
          () =>
            safeSeedanceCreate(getSeedanceProvider(options), {
              sceneId: input.sceneId,
              prompt: input.prompt,
              durationSeconds: input.durationSeconds,
              ratio: input.ratio,
              imageUrl: imageUrl?.startsWith("http") ? imageUrl : undefined,
            }),
        );
      } catch (error) {
        release();
        throw error;
      }
      const job = createVideoJob(input, requestOwner(request));
      request.log.info(
        { jobId: job.jobId, requestId: request.id },
        "Video task submitted",
      );
      legacyReservations.set(job.jobId, release);

      if (seedanceResult.ok) {
        // Seedance 任务创建成功，记录 taskId 并使用 API 返回的实际状态
        const initialStatus =
          seedanceResult.initialStatus === "failed"
            ? ("failed" as const)
            : seedanceResult.initialStatus === "succeeded" &&
                seedanceResult.resultUrl
              ? ("succeeded" as const)
              : ("queued" as const);
        updateVideoJob(job.jobId, {
          status: initialStatus,
          seedanceTaskId: seedanceResult.taskId,
          resultUrl: seedanceResult.resultUrl,
          error:
            initialStatus === "failed"
              ? "Seedance task creation returned failed status"
              : undefined,
        });
        if (initialStatus === "queued") startPolling(job.jobId);
      } else {
        // Seedance 不可用，使用 Remotion fallback
        try {
          updateVideoJob(job.jobId, { status: "running" });

          const outputPath = await renderWithRemotion(
            job.jobId,
            {
              sceneId: input.sceneId,
              prompt: input.prompt,
              durationSeconds: input.durationSeconds,
            },
            submissionSignal,
          );

          updateVideoJob(job.jobId, {
            status: "fallback",
            resultUrl: outputPath,
            fallbackUsed: true,
          });
        } catch (error) {
          updateVideoJob(job.jobId, {
            status: "failed",
            error:
              error instanceof Error
                ? error.message
                : "Remotion fallback failed",
            fallbackUsed: true,
          });
        }
      }

      const updated = getVideoJob(job.jobId);
      if (
        updated &&
        ["succeeded", "failed", "fallback"].includes(updated.status)
      ) {
        release();
        legacyReservations.delete(job.jobId);
      }
      if (!updated) {
        return reply.status(500).send({
          error: "Job created but could not be retrieved",
          code: "INTERNAL_ERROR",
        });
      }

      return VideoGenerateResponseSchema.parse({
        jobId: updated.jobId,
        status: updated.status,
        createdAt: updated.createdAt,
      });
    },
  );

  // ── GET /api/video/jobs ──────────────────────────────────────

  app.get("/api/video/jobs", async (request) => {
    const { status } = request.query as { status?: string };
    const allJobs = listVideoJobs(requestOwner(request));

    let filtered = allJobs;
    if (status) {
      filtered = allJobs.filter((j) => j.status === status);
    }

    // 按创建时间倒序（最新的在前）
    filtered.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      jobs: filtered.map((job) => ({
        jobId: job.jobId,
        status: job.status,
        sceneId: job.input.sceneId,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        fallbackUsed: job.fallbackUsed,
      })),
      total: filtered.length,
    };
  });

  // ── GET /api/video/jobs/:id ────────────────────────────────────

  app.get("/api/video/jobs/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const job = getVideoJob(id, requestOwner(request));

    if (!job) {
      return reply.status(404).send({
        error: `Job ${id} not found`,
        code: "NOT_FOUND",
      });
    }

    // 如果有 Seedance taskId 且状态不是终态，轮询最新状态
    if (
      job.seedanceTaskId &&
      job.status !== "succeeded" &&
      job.status !== "failed" &&
      job.status !== "fallback"
    ) {
      try {
        const seedanceStatus = await pollTask(job.seedanceTaskId, job.ownerId);
        const response = syncSeedanceStatus(job, seedanceStatus);
        return VideoJobStatusResponseSchema.parse(response);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        request.log.warn(
          { jobId: job.jobId, err: message },
          "Seedance pollTask failed, returning stale job state",
        );
        // 轮询失败时返回当前已知状态
      }
    }

    // 为非 Seedance 任务（fallback）计算 progress
    const fallbackProgress: Record<string, number> = {
      queued: 0,
      running: 50,
      succeeded: 100,
      fallback: 100,
      failed: 0,
    };

    // Remotion 渲染中的任务使用实际进度
    const progress =
      job.fallbackUsed && job.status === "running"
        ? (remotionProgress.get(job.jobId) ?? fallbackProgress[job.status])
        : fallbackProgress[job.status];

    return VideoJobStatusResponseSchema.parse({
      jobId: job.jobId,
      status: job.status,
      input: job.input,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      progress,
      resultUrl: job.resultUrl,
      error: job.error,
      fallbackUsed: job.fallbackUsed,
    });
  });

  // ── GET /api/renders/:filename ───────────────────────────────
  // 公开渲染文件访问路由，带路径穿越保护（与 media.ts 模式一致）

  app.get("/api/renders/:filename", async (request, reply) => {
    const { filename } = request.params as { filename: string };

    // 仅允许 job-{uuid}.mp4 格式，拒绝路径穿越
    if (!RENDER_FILENAME_RE.test(filename)) {
      return reply.status(400).send({
        error: "Invalid render filename",
        code: "BAD_REQUEST",
      });
    }

    const filepath = join(RENDER_DIR, filename);
    if (
      !(await canAccessMedia(
        filepath,
        requestOwner(request),
        (request.query as { access?: string }).access,
      ))
    )
      return reply
        .code(404)
        .send({ error: "Render not found", code: "NOT_FOUND" });

    try {
      const fileStat = await stat(filepath);
      if (!fileStat.isFile()) {
        return reply.status(404).send({
          error: "Render not found",
          code: "NOT_FOUND",
        });
      }

      reply.type("video/mp4");
      reply.header("cache-control", "private, no-store");
      return reply.send(createReadStream(filepath));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return reply.status(404).send({
          error: "Render not found",
          code: "NOT_FOUND",
        });
      }
      throw err;
    }
  });

  // ── POST /api/video/render ──────────────────────────────────
  // 独立 Remotion 渲染端点（不依赖 Seedance）

  app.post(
    "/api/video/render",
    { schema: { body: videoBodySchema } },
    async (request, reply) => {
      const parsed = VideoGenerateRequestSchema.safeParse(request.body);

      if (!parsed.success) {
        return reply.status(400).send({
          error: "Request validation failed",
          code: "ZOD_VALIDATION_ERROR",
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        });
      }

      const input = parsed.data;
      if (!renderQueue.hasCapacity()) throw new CapacityError();
      const job = createVideoJob(input, requestOwner(request));

      try {
        updateVideoJob(job.jobId, { status: "running", fallbackUsed: true });

        const outputPath = await renderWithRemotion(
          job.jobId,
          {
            sceneId: input.sceneId,
            prompt: input.prompt,
            durationSeconds: input.durationSeconds,
          },
          lifecycle.signal,
        );

        updateVideoJob(job.jobId, {
          status: "fallback",
          resultUrl: outputPath,
          fallbackUsed: true,
        });
      } catch (error) {
        updateVideoJob(job.jobId, {
          status: "failed",
          error:
            error instanceof Error ? error.message : "Remotion render failed",
          fallbackUsed: true,
        });
      }

      const updated = getVideoJob(job.jobId);
      if (!updated) {
        return reply.status(500).send({
          error: "Job created but could not be retrieved",
          code: "INTERNAL_ERROR",
        });
      }

      return VideoGenerateResponseSchema.parse({
        jobId: updated.jobId,
        status: updated.status,
        createdAt: updated.createdAt,
      });
    },
  );

  // ── GET /api/video/jobs/:id/download ───────────────────────────

  app.get("/api/video/jobs/:id/download", async (request, reply) => {
    const { id } = request.params as { id: string };
    let job = getVideoJob(id, requestOwner(request));

    if (!job) {
      return reply.status(404).send({
        error: `Job ${id} not found`,
        code: "NOT_FOUND",
      });
    }

    // 如果有 Seedance taskId 且状态不是终态，先轮询最新状态
    if (
      job.seedanceTaskId &&
      job.status !== "succeeded" &&
      job.status !== "failed" &&
      job.status !== "fallback"
    ) {
      try {
        const seedanceStatus = await pollTask(job.seedanceTaskId, job.ownerId);
        syncSeedanceStatus(job, seedanceStatus);
        // 重新读取更新后的 job
        const refreshed = getVideoJob(id);
        if (refreshed) job = refreshed;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        request.log.warn(
          { jobId: id, err: message },
          "Seedance pollTask failed in download handler",
        );
      }
    }

    if (job.status !== "succeeded" && job.status !== "fallback") {
      return reply.status(400).send({
        error: `Job ${id} is not ready for download. Current status: ${job.status}`,
        code: "JOB_NOT_READY",
      });
    }

    if (!job.resultUrl) {
      return reply.status(500).send({
        error: `Job ${id} has no result URL`,
        code: "INTERNAL_ERROR",
      });
    }

    // 如果是 fallback 渲染的本地文件，直接发送
    if (job.fallbackUsed) {
      try {
        await stat(job.resultUrl);
        const stream = createReadStream(job.resultUrl);
        return reply.type("video/mp4").send(stream);
      } catch {
        return reply.status(404).send({
          error: "Video file not found on disk",
          code: "NOT_FOUND",
        });
      }
    }

    // Seedance 结果：代理下载，避免 CORS 问题
    const resultUrl = job.resultUrl;

    // 如果是外部 URL，fetch 后 pipe 到响应
    if (resultUrl.startsWith("http://") || resultUrl.startsWith("https://")) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 60_000);

        const upstream = await fetch(resultUrl, {
          signal: controller.signal,
          redirect: "follow",
        });

        clearTimeout(timeout);

        if (!upstream.ok) {
          return reply.status(502).send({
            error: `Upstream Seedance download failed: ${upstream.status}`,
            code: "UPSTREAM_ERROR",
          });
        }

        const contentType = upstream.headers.get("content-type") ?? "video/mp4";
        const contentLength = upstream.headers.get("content-length");

        void reply.header("content-type", contentType);
        if (contentLength) {
          void reply.header("content-length", contentLength);
        }

        if (upstream.body) {
          return reply.send(upstream.body);
        }

        // 如果 body 为 null（极罕见），回退返回 URL
        return { downloadUrl: resultUrl };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        request.log.warn(
          { jobId: id, err: message },
          "Seedance download proxy failed",
        );
        return reply.status(502).send({
          error: "Failed to proxy Seedance download",
          code: "UPSTREAM_ERROR",
          downloadUrl: resultUrl,
        });
      }
    }

    // 本地/相对路径：直接返回 URL 供前端访问
    return { downloadUrl: resultUrl };
  });
}
