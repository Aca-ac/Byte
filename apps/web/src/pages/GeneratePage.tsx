import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Play, Loader2, CheckCircle2, AlertTriangle,
  Download, ArrowRight, RefreshCw, ArrowLeft, Film,
} from "lucide-react";
import type {
  MaterialAsset,
  ProjectVideoJobSummary,
  TimelineScene,
  VideoJobStatusResponse,
  VideoJobStatusEnum,
} from "@bod/shared";
import {
  createVideoJob,
  fetchVideoJob,
  videoJobDownloadUrl,
} from "../api/client";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";

type GenerationStatus = "idle" | "generating" | "done" | "failed";

const TERMINAL_STATUSES: VideoJobStatusEnum[] = [
  "succeeded",
  "failed",
  "fallback",
];

function isTerminalStatus(status: VideoJobStatusEnum): boolean {
  return TERMINAL_STATUSES.includes(status);
}

function isDownloadableStatus(status: VideoJobStatusEnum): boolean {
  return status === "succeeded" || status === "fallback";
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function buildJobSummary(
  job: VideoJobStatusResponse,
  downloadUrl?: string,
): ProjectVideoJobSummary {
  return {
    jobId: job.jobId,
    status: job.status,
    previewUrl: job.resultUrl,
    downloadUrl,
    fallbackUsed: job.fallbackUsed,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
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
  const { activeTimeline, displayMaterials } = useWorkspace();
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

  async function pollJob(jobId: string): Promise<VideoJobStatusResponse> {
    let current = await fetchVideoJob(jobId);
    setProgress(current.progress ?? 0);

    while (!isTerminalStatus(current.status)) {
      await delay(2_000);
      current = await fetchVideoJob(jobId);
      setProgress(current.progress ?? 0);
    }

    return current;
  }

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

      const createdJobs: ProjectVideoJobSummary[] = [];
      for (const scene of activeTimeline.scenes) {
        const imageUrl = resolveSceneImageUrl(scene, displayMaterials);
        const created = await createVideoJob({
          sceneId: scene.id,
          prompt: buildPrompt(scene),
          durationSeconds: Math.min(
            12,
            Math.max(4, Math.round(scene.durationSeconds)),
          ),
          ratio: "16:9",
          ...(imageUrl ? { imageUrl } : {}),
        });
        createdJobs.push({
          jobId: created.jobId,
          status: created.status,
          createdAt: created.createdAt,
          updatedAt: created.createdAt,
        });
        setVideoJobs([...createdJobs]);
      }

      const completedJobs: ProjectVideoJobSummary[] = [];
      for (const created of createdJobs) {
        const completed = await pollJob(created.jobId);
        const downloadUrl = isDownloadableStatus(completed.status)
          ? videoJobDownloadUrl(completed.jobId)
          : undefined;
        completedJobs.push(buildJobSummary(completed, downloadUrl));
        setVideoJobs([...completedJobs]);
      }

      finalJobs = completedJobs;
      updateProject(projectId, { videoJobs: finalJobs });

      const failedJob = finalJobs.find((job) => job.status === "failed");
      if (failedJob) {
        const failedStatus = await fetchVideoJob(failedJob.jobId);
        throw new Error(failedStatus.error ?? t("generate.error.unknown"));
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
    activeTimeline.scenes,
    displayMaterials,
    projectId,
    sanitizeProviderDisplayText,
    t,
    updateProject,
    updateProjectStatus,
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
                  href={job.downloadUrl ?? videoJobDownloadUrl(job.jobId)}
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
