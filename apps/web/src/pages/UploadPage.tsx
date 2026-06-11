import { useRef, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  UploadCloud, ArrowRight, CheckCircle2, AlertTriangle,
  Film, Clock, HardDrive, Sparkles,
} from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";

export function UploadPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id: projectId } = useParams<{ id: string }>();
  const sampleInputRef = useRef<HTMLInputElement>(null);
  const hasAdvancedRef = useRef(false);
  const {
    sampleStatus,
    sampleError,
    sampleProgress,
    currentSampleName,
    handleSampleUpload,
    displayStructure,
    isAnalyzed,
    analysisSourceLabel,
  } = useWorkspace();
  const { updateProject, setActiveProjectId } = useProject();

  const [isDragOver, setIsDragOver] = useState(false);
  const [showContent, setShowContent] = useState(false);

  // Entrance animation
  useEffect(() => {
    const timer = setTimeout(() => setShowContent(true), 100);
    return () => clearTimeout(timer);
  }, []);

  // Ensure project is active
  useEffect(() => {
    if (projectId) setActiveProjectId(projectId);
  }, [projectId, setActiveProjectId]);

  useEffect(() => {
    if (sampleStatus === "uploading" || sampleStatus === "analyzing") {
      hasAdvancedRef.current = false;
    }
  }, [sampleStatus]);

  // Auto-advance when analysis completes
  useEffect(() => {
    if (
      isAnalyzed &&
      (sampleStatus === "analyzed" || sampleStatus === "fallback-demo") &&
      projectId &&
      !hasAdvancedRef.current
    ) {
      hasAdvancedRef.current = true;
      updateProject(projectId, {
        status: sampleStatus === "fallback-demo" ? "draft" : "analyzed",
        referenceVideo: {
          fileName: displayStructure.sourceVideoName,
          uploadedAt: new Date().toISOString(),
        },
        structure: displayStructure,
      });
      navigate(`/projects/${projectId}/analyze`);
    }
  }, [isAnalyzed, sampleStatus, projectId, updateProject, displayStructure, navigate]);

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      handleSampleUpload(file);
      e.target.value = "";
    }
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("video/")) {
      handleSampleUpload(file);
    }
  }

  const isBusy = sampleStatus === "uploading" || sampleStatus === "analyzing";
  const isSuccess = sampleStatus === "analyzed" || sampleStatus === "fallback-demo";
  const isFailed = sampleStatus === "failed";
  const progressValue = Math.max(0, Math.min(100, Math.round(sampleProgress)));
  const progressStageLabel =
    sampleStatus === "uploading"
      ? t("sample.status.uploading")
      : sampleStatus === "analyzing"
        ? t("sample.status.analyzing")
        : t("status.idle");
  const progressFileName = currentSampleName ?? t("upload.progress.file.empty");

  return (
    <div className={`page page--upload-premium ${showContent ? "is-visible" : ""}`}>
      <div className="upload-premium-layout">
        {/* Hero section */}
        <header className="upload-premium-hero">
          <div className="upload-step-badge">
            <span className="upload-step-num">01</span>
          </div>
          <h1 className="upload-headline">{t("upload.hero.title")}</h1>
        </header>

        {/* Upload zone — the hero element */}
        <div className="upload-premium-zone-wrapper">
          <div
            className={`upload-premium-zone ${isDragOver ? "is-dragover" : ""} ${isBusy ? "is-processing" : ""} ${isSuccess ? "is-success" : ""} ${isFailed ? "is-error" : ""}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => !isBusy && sampleInputRef.current?.click()}
            data-testid="upload-zone"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !isBusy) {
                e.preventDefault();
                sampleInputRef.current?.click();
              }
            }}
          >
            {/* Animated border */}
            <div className="upload-zone-border" />

            {/* Content states */}
            {sampleStatus === "idle" && (
              <div className="upload-zone-content upload-zone-content--idle">
                <div className="upload-zone-icon-wrap">
                  <UploadCloud size={48} strokeWidth={1.2} />
                  <div className="upload-zone-icon-glow" />
                </div>
                <span className="upload-zone-cta-text">
                  {t("upload.zone.title")}
                </span>
                <span className="upload-zone-hint">
                  {t("upload.zone.hint")}
                </span>
              </div>
            )}

            {isBusy && (
              <div className="upload-zone-content upload-zone-content--busy">
                <div className="upload-processing-ring">
                  <svg viewBox="0 0 100 100">
                    <circle className="ring-track" cx="50" cy="50" r="42" />
                    <circle className="ring-fill" cx="50" cy="50" r="42" />
                  </svg>
                  <span className="upload-processing-icon">
                    {sampleStatus === "uploading" ? (
                      <UploadCloud size={24} />
                    ) : (
                      <Sparkles size={24} />
                    )}
                  </span>
                </div>
                <span className="upload-processing-label">
                  {sampleStatus === "uploading"
                    ? t("sample.status.uploading")
                    : t("sample.status.analyzing")}
                </span>
                <div className="upload-progress-card" data-testid="upload-progress-card">
                  <div className="upload-progress-topline">
                    <span className="upload-progress-stage" data-testid="upload-progress-stage">
                      {progressStageLabel}
                    </span>
                    <strong className="upload-progress-percent">
                      {progressValue}%
                    </strong>
                  </div>
                  <div
                    className="upload-progress-track"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progressValue}
                    data-testid="upload-progress-bar"
                  >
                    <div
                      className="upload-progress-fill"
                      style={{ width: `${progressValue}%` }}
                    />
                  </div>
                  <div className="upload-progress-steps">
                    <span className={sampleStatus === "uploading" ? "is-active" : "is-done"}>
                      {t("upload.progress.step.upload")}
                    </span>
                    <span className={sampleStatus === "analyzing" ? "is-active" : ""}>
                      {t("upload.progress.step.analyze")}
                    </span>
                    <span>{t("upload.progress.step.finish")}</span>
                  </div>
                  <div className="upload-progress-file">
                    <span>{t("upload.progress.file")}</span>
                    <strong data-testid="upload-progress-file">{progressFileName}</strong>
                  </div>
                </div>
              </div>
            )}

            {isSuccess && (
              <div className="upload-zone-content upload-zone-content--success">
                <div className="upload-success-ring">
                  <CheckCircle2 size={40} />
                </div>
                <span className="upload-success-label">
                  {t("sample.status.analyzed")}
                </span>
              </div>
            )}

            {isFailed && (
              <div className="upload-zone-content upload-zone-content--error">
                <div className="upload-error-ring">
                  <AlertTriangle size={40} />
                </div>
                <span className="upload-error-label">
                  {t("sample.status.failed")}
                </span>
                {sampleError && (
                  <span className="upload-error-detail">{sampleError}</span>
                )}
              </div>
            )}

            <input
              ref={sampleInputRef}
              type="file"
              accept="video/*"
              className="hidden-input"
              onChange={onFileChange}
              data-testid="upload-input"
            />
          </div>
        </div>

        {/* Video info card — appears after success */}
        {isSuccess && (
          <div className="upload-result-card" data-testid="upload-result">
            <div className="upload-result-cover">
              <Film size={28} strokeWidth={1.2} />
            </div>
            <div className="upload-result-info">
              <h3 className="upload-result-name">
                {displayStructure.sourceVideoName}
              </h3>
              <div className="upload-result-meta">
                <span className="upload-result-tag">
                  <Clock size={12} />
                  {displayStructure.durationSeconds}s
                </span>
                <span className="upload-result-tag">
                  <HardDrive size={12} />
                  {displayStructure.slots.length} {t("panel.structure.slots")}
                </span>
                <span
                  className={`upload-result-tag ${
                    sampleStatus === "fallback-demo"
                      ? "upload-result-tag--warn"
                      : "upload-result-tag--accent"
                  }`}
                >
                  <Sparkles size={12} />
                  {sampleStatus === "fallback-demo"
                    ? t("sample.status.fallback")
                    : analysisSourceLabel ?? t("sample.status.analyzed")}
                </span>
              </div>
            </div>
            <button
              type="button"
              className="upload-result-action"
              onClick={() => navigate(`/projects/${projectId}/analyze`)}
              data-testid="upload-next"
            >
              {t("upload.view.analysis")}
              <ArrowRight size={16} />
            </button>
          </div>
        )}

        {/* Helper text */}
        <p className="upload-premium-hint">
          {t("upload.helper.analyze")}
        </p>

        {/* Back button */}
        <div className="upload-premium-footer">
          <button
            type="button"
            className="upload-back-btn"
            onClick={() => navigate("/projects")}
          >
            ← {t("common.back")}
          </button>
        </div>
      </div>
    </div>
  );
}
