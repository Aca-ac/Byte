import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Play, Loader2, CheckCircle2, AlertTriangle,
  Download, ArrowRight, RefreshCw, ArrowLeft, Film,
} from "lucide-react";
import type {
  ExecutablePlan,
  ExpectedGenerationOutput,
  FallbackGenerationRoute,
  GenerationRoute,
  JobStatusState,
  MaterialDiagnosis,
  MaterialAsset,
  ProjectVersion,
  ProjectVideoJobSummary,
  SceneGenerationPlan,
  StoryboardDraft,
  TimelineScene,
  VideoJobStatusEnum,
  WorkflowArtifact,
  WorkflowJob,
} from "@bod/shared";
import { SceneGenerationPlanSchema } from "@bod/shared";
import { createWorkflowJob } from "../api/client";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";

type GenerationStatus = "idle" | "generating" | "done" | "failed";

function isDownloadableStatus(status: VideoJobStatusEnum): boolean {
  return status === "succeeded" || status === "fallback";
}

function resolveSceneImageUrl(
  scene: TimelineScene,
  materials: MaterialAsset[],
): string | undefined {
  for (const assetId of scene.materialAssetIds) {
    const asset = materials.find((item) => item.id === assetId);
    if (asset?.type !== "image") continue;
    const candidate =
      asset.publicUrl ??
      (asset as MaterialAsset & { previewUrl?: string }).previewUrl;
    if (candidate) return candidate;
  }

  const fallbackImage = materials.find((item) => item.type === "image");
  return fallbackImage?.publicUrl;
}

function buildPrompt(scene: TimelineScene): string {
  return [
    scene.title,
    scene.script,
    scene.visualDirection,
    scene.packaging.length > 0
      ? `Packaging notes: ${scene.packaging.join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const ROUTE_LABELS: Record<GenerationRoute, string> = {
  "material-reuse": "复用素材",
  "crop-zoom": "裁切/放大",
  "subtitle-packaging": "字幕包装",
  "dynamic-card": "动态卡片",
  "seedance-video": "AI 生成镜头",
  "remotion-composite": "成片拼接",
  "hyperframes-html": "图文动效",
  hybrid: "混合路线",
};

const ROUTE_OUTPUTS: Record<GenerationRoute, ExpectedGenerationOutput> = {
  "material-reuse": "reused-asset",
  "crop-zoom": "edited-clip",
  "subtitle-packaging": "subtitle-track",
  "dynamic-card": "motion-card",
  "seedance-video": "generated-video",
  "remotion-composite": "rendered-composite",
  "hyperframes-html": "html-render",
  hybrid: "hybrid-artifact",
};

function clampSceneDuration(seconds: number): number {
  return Math.min(12, Math.max(4, Math.round(seconds)));
}

function routeFromScene(scene: TimelineScene): GenerationRoute {
  switch (scene.gapHandledBy) {
    case "direct_asset":
    case "reuse":
      return "material-reuse";
    case "reorder":
      return "crop-zoom";
    case "packaging":
      return "subtitle-packaging";
    case "copywriting":
      return "dynamic-card";
    case "aigc":
      return "seedance-video";
    default:
      return "remotion-composite";
  }
}

function fallbackRouteFor(route: GenerationRoute): FallbackGenerationRoute {
  return route === "seedance-video" || route === "hybrid"
    ? "remotion-composite"
    : route;
}

function buildScenePlan(
  scene: TimelineScene,
  materials: MaterialAsset[],
): SceneGenerationPlan {
  const route = routeFromScene(scene);
  const imageUrl = resolveSceneImageUrl(scene, materials);
  return {
    sceneId: scene.id,
    route,
    reason: scene.gapHandledBy
      ? `根据当前素材状态选择「${ROUTE_LABELS[route]}」`
      : "按创作方案使用默认成片拼接路线",
    inputAssets: scene.materialAssetIds,
    params: {
      title: scene.title,
      script: scene.script,
      prompt: buildPrompt(scene),
      durationSeconds: clampSceneDuration(scene.durationSeconds),
      visualDirection: scene.visualDirection,
      packaging: scene.packaging,
      ...(imageUrl ? { imageUrl } : {}),
    },
    expectedOutput: ROUTE_OUTPUTS[route],
    fallbackRoute: fallbackRouteFor(route),
    displayLabel: ROUTE_LABELS[route],
    packagingAtoms: [],
    knowledgeCaseIds: [],
  };
}

function normalizeExecutableScenePlan(
  route: ExecutablePlan["generationRoutes"][number],
  timeline: TimelineScene[],
): SceneGenerationPlan | null {
  const parsed = SceneGenerationPlanSchema.safeParse(route);
  if (!parsed.success) return null;
  const scene = timeline.find((item) => item.id === parsed.data.sceneId);
  const durationSeconds =
    typeof parsed.data.params.durationSeconds === "number"
      ? clampSceneDuration(parsed.data.params.durationSeconds)
      : scene
        ? clampSceneDuration(scene.durationSeconds)
        : 4;
  return {
    ...parsed.data,
    params: {
      ...parsed.data.params,
      durationSeconds,
      title:
        typeof parsed.data.params.title === "string"
          ? parsed.data.params.title
          : scene?.title,
      script:
        typeof parsed.data.params.script === "string"
          ? parsed.data.params.script
          : scene?.script,
      visualDirection:
        typeof parsed.data.params.visualDirection === "string"
          ? parsed.data.params.visualDirection
          : scene?.visualDirection,
    },
  };
}

function resolveWorkflowScenePlans(input: {
  executablePlan: ExecutablePlan | null;
  activeTimeline: { id: string; scenes: TimelineScene[] };
  displayMaterials: MaterialAsset[];
}): { planId: string; scenePlans: SceneGenerationPlan[] } {
  const executableRoutes =
    input.executablePlan?.generationRoutes
      .map((route) =>
        normalizeExecutableScenePlan(route, input.executablePlan?.timeline.scenes ?? input.activeTimeline.scenes),
      )
      .filter((route): route is SceneGenerationPlan => route !== null) ?? [];

  if (input.executablePlan && executableRoutes.length > 0) {
    return {
      planId: input.executablePlan.id,
      scenePlans: executableRoutes,
    };
  }

  return {
    planId: input.activeTimeline.id,
    scenePlans: input.activeTimeline.scenes.map((scene) =>
      buildScenePlan(scene, input.displayMaterials),
    ),
  };
}

function workflowStatusToProjectStatus(status: JobStatusState): VideoJobStatusEnum {
  if (status === "rendering") return "running";
  return status;
}

function artifactUrl(
  artifacts: WorkflowArtifact[],
  type: WorkflowArtifact["type"],
): string | undefined {
  return artifacts.find((artifact) => artifact.type === type)?.url;
}

function buildWorkflowSummary(job: WorkflowJob): ProjectVideoJobSummary {
  const status = workflowStatusToProjectStatus(job.status.status);
  return {
    jobId: job.jobId,
    status,
    previewUrl: artifactUrl(job.artifacts, "preview"),
    downloadUrl: artifactUrl(job.artifacts, "download"),
    fallbackUsed: job.status.status === "fallback",
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function mergeVideoJobs(
  summary: ProjectVideoJobSummary,
  existing: ProjectVideoJobSummary[],
): ProjectVideoJobSummary[] {
  return [
    summary,
    ...existing.filter((job) => job.jobId !== summary.jobId),
  ];
}

function buildProjectVersion(input: {
  summary: ProjectVideoJobSummary;
  existingVersions: ProjectVersion[];
  storyboard: StoryboardDraft | null;
  diagnosis: MaterialDiagnosis | null;
  executablePlan: ExecutablePlan | null;
}): ProjectVersion {
  const label = `视频版本 ${input.existingVersions.length + 1}`;
  return {
    id: `version-${input.summary.jobId}`,
    label,
    storyboard: input.storyboard,
    diagnosis: input.diagnosis,
    executablePlan: input.executablePlan,
    videoJobs: [input.summary],
    createdAt: input.summary.createdAt,
    updatedAt: input.summary.updatedAt,
  };
}

export function GeneratePage() {
  const { t } = useTranslation();
  const sanitizeProviderDisplayText = useCallback(
    (value: string) =>
      value
        .replace(/\bSeedance\b/gi, t("generate.badge.real"))
        .replace(/\bseedance\b/gi, t("generate.badge.real"))
        .replace(/\bRemotion\b/gi, t("generate.badge.fallback"))
        .replace(/\bremotion\b/gi, t("generate.badge.fallback")),
    [t],
  );
  const navigate = useNavigate();
  const { id: projectId } = useParams<{ id: string }>();
  const {
    activeTimeline,
    displayMaterials,
    executablePlan,
    storyboardDraft,
    materialDiagnosis,
  } = useWorkspace();
  const {
    setActiveProjectId,
    updateProject,
    updateProjectStatus,
    activeProject,
  } = useProject();

  const [genStatus, setGenStatus] = useState<GenerationStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [videoJobs, setVideoJobs] = useState<ProjectVideoJobSummary[]>(
    () => activeProject?.videoJobs ?? [],
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (projectId) setActiveProjectId(projectId);
  }, [projectId, setActiveProjectId]);

  useEffect(() => {
    setVideoJobs(activeProject?.videoJobs ?? []);
  }, [activeProject?.id]);

  const readyJobs = useMemo(
    () => videoJobs.filter((job) => isDownloadableStatus(job.status)),
    [videoJobs],
  );
  const workflowPlan = useMemo(
    () =>
      resolveWorkflowScenePlans({
        executablePlan,
        activeTimeline,
        displayMaterials,
      }),
    [activeTimeline, displayMaterials, executablePlan],
  );

  const handleStartGenerate = useCallback(async () => {
    if (!projectId) return;

    setGenStatus("generating");
    setProgress(0);
    setError(null);
    updateProjectStatus(projectId, "generating");

    let finalJobs: ProjectVideoJobSummary[] = [];

    try {
      if (activeTimeline.scenes.length === 0) {
        throw new Error(t("generate.error.noScenes"));
      }

      const job = await createWorkflowJob({
        planId: workflowPlan.planId,
        mode: "full-video",
        scenePlans: workflowPlan.scenePlans,
        versionVariant: "balanced",
      });
      setProgress(job.status.progress);

      const summary = buildWorkflowSummary(job);
      const existingJobs = activeProject?.videoJobs ?? videoJobs;
      const existingVersions = activeProject?.versions ?? [];
      finalJobs = mergeVideoJobs(summary, existingJobs);
      const versions = [
        buildProjectVersion({
          summary,
          existingVersions,
          storyboard: storyboardDraft,
          diagnosis: materialDiagnosis,
          executablePlan,
        }),
        ...existingVersions.filter((version) => version.id !== `version-${summary.jobId}`),
      ];
      setVideoJobs(finalJobs);
      updateProject(projectId, { videoJobs: finalJobs, versions });

      if (job.status.status === "failed") {
        throw new Error(job.status.failureReason ?? t("generate.error.unknown"));
      }

      setProgress(100);
      setGenStatus("done");
      updateProjectStatus(projectId, "exported");
    } catch (err) {
      if (finalJobs.length > 0) {
        updateProject(projectId, { videoJobs: finalJobs });
      }
      setGenStatus("failed");
      setError(
        sanitizeProviderDisplayText(
          err instanceof Error ? err.message : t("generate.error.unknown"),
        ),
      );
      updateProjectStatus(projectId, "failed");
    }
  }, [
    activeProject?.versions,
    activeProject?.videoJobs,
    activeTimeline.scenes,
    executablePlan,
    materialDiagnosis,
    projectId,
    sanitizeProviderDisplayText,
    storyboardDraft,
    t,
    updateProject,
    updateProjectStatus,
    videoJobs,
    workflowPlan,
  ]);

  const handleRetry = useCallback(() => {
    setGenStatus("idle");
    setProgress(0);
    setError(null);
  }, []);

  return (
    <div className="page page--generate">
      <header className="premium-hero premium-hero--compact">
        <h2 className="page-title">{t("generate.hero.title")}</h2>
      </header>

      <div className="generate-layout" data-testid="generate-page">
        {genStatus === "idle" && (
          <section className="generate-start-panel">
            <div className="generate-start-icon">
              <Play size={48} strokeWidth={1.5} />
            </div>
            <h3>{t("generate.start.title")}</h3>
            <p>{t("generate.start.desc")}</p>

            <div className="generate-summary">
              <div className="generate-summary-item">
                <span className="generate-summary-label">{t("generate.summary.scenes")}</span>
                <span className="generate-summary-value">{activeTimeline.scenes.length}</span>
              </div>
              <div className="generate-summary-item">
                <span className="generate-summary-label">{t("generate.summary.duration")}</span>
                <span className="generate-summary-value">{activeTimeline.totalDurationSeconds}s</span>
              </div>
            </div>

            <div className="generate-route-summary" data-testid="generate-route-summary">
              {workflowPlan.scenePlans.map((plan) => (
                <span key={plan.sceneId} className="generate-route-chip">
                  {plan.displayLabel}
                </span>
              ))}
            </div>

            <button
              type="button"
              className="btn-primary generate-start-btn"
              onClick={handleStartGenerate}
              data-testid="generate-start"
            >
              <Play size={16} />
              {t("generate.start.cta")}
            </button>
          </section>
        )}

        {genStatus === "generating" && (
          <section className="generate-progress-panel" data-testid="generate-progress">
            <div className="generate-progress-icon">
              <Loader2 size={48} className="spin-icon" />
            </div>
            <h3>{t("generate.progress.title")}</h3>
            <p className="generate-progress-status">
              {t("generate.progress.status").replace("{progress}", String(progress))}
            </p>
            <div className="generate-progress-bar">
              <div
                className="generate-progress-fill"
                style={{ width: `${Math.max(8, progress)}%` }}
              />
            </div>
            <div className="generate-progress-steps">
              <div className="generate-step generate-step--done">
                <CheckCircle2 size={14} />
                {t("generate.step.analyze")}
              </div>
              <div className="generate-step generate-step--active">
                <Loader2 size={14} className="spin-icon" />
                {t("generate.step.render")}
              </div>
              <div className="generate-step">
                <Film size={14} />
                {t("generate.step.compose")}
              </div>
            </div>
          </section>
        )}

        {genStatus === "done" && (
          <section className="generate-success-panel" data-testid="generate-success">
            <div className="generate-success-icon">
              <CheckCircle2 size={48} />
            </div>
            <h3>{t("generate.success.title")}</h3>
            <p>{t("generate.success.desc")}</p>

            <div className="generate-preview" data-testid="generate-preview">
              {readyJobs[0]?.previewUrl || readyJobs[0]?.downloadUrl ? (
                <video
                  className="generate-preview-video"
                  controls
                  src={readyJobs[0].previewUrl ?? readyJobs[0].downloadUrl}
                />
              ) : (
                <div className="generate-preview-placeholder">
                  <Film size={32} />
                  <span>{t("generate.preview.placeholder")}</span>
                </div>
              )}
            </div>

            <div className="generate-provider-badges">
              {readyJobs.map((job) => (
                <span
                  key={job.jobId}
                  className={`generate-provider-badge ${
                    job.fallbackUsed ? "generate-provider-badge--fallback" : ""
                  }`}
                >
                  {job.fallbackUsed
                    ? t("generate.badge.fallback")
                    : t("generate.badge.real")}
                  {job.status === "failed" ? ` · ${t("generate.badge.failed")}` : ""}
                </span>
              ))}
            </div>

            <div className="generate-success-actions">
              {readyJobs.map((job) => (
                <a
                  key={job.jobId}
                  className="btn-secondary"
                  href={job.downloadUrl ?? job.previewUrl ?? "#"}
                  download
                >
                  <Download size={14} />
                  {t("generate.download")}
                </a>
              ))}
              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate(`/projects/${projectId}/editor`)}
                data-testid="generate-to-editor"
              >
                {t("generate.toEditor")}
                <ArrowRight size={16} />
              </button>
            </div>
          </section>
        )}

        {genStatus === "failed" && (
          <section className="generate-error-panel" data-testid="generate-error">
            <div className="generate-error-icon">
              <AlertTriangle size={48} />
            </div>
            <h3>{t("generate.error.title")}</h3>
            <p className="generate-error-message">{error}</p>

            <div className="generate-error-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => navigate(`/projects/${projectId}/plan`)}
              >
                <ArrowLeft size={14} />
                {t("generate.error.backToPlan")}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleRetry}
                data-testid="generate-retry"
              >
                <RefreshCw size={14} />
                {t("generate.error.retry")}
              </button>
            </div>
          </section>
        )}
      </div>

      <div className="page-footer-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigate(`/projects/${projectId}/plan`)}
        >
          {t("common.prev")}
        </button>
      </div>
    </div>
  );
}
