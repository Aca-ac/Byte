import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, AlertTriangle, CheckCircle2, Upload,
  Sparkles, Layers3, RefreshCw, SkipForward,
  ShieldCheck,
} from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";
import {
  mapGapReportToMaterialDiagnosisViewModel,
  mapMaterialDiagnosisToViewModel,
  type DiagnosisStatus,
} from "../utils/mappers";

const STATUS_CONFIG: Record<
  DiagnosisStatus,
  { icon: typeof CheckCircle2; className: string; labelKey: string }
> = {
  covered: { icon: CheckCircle2, className: "diagnosis-status--covered", labelKey: "diagnosis.status.covered" },
  weak: { icon: AlertTriangle, className: "diagnosis-status--weak", labelKey: "diagnosis.status.weak" },
  missing: { icon: AlertTriangle, className: "diagnosis-status--missing", labelKey: "diagnosis.status.missing" },
  "ai-assist": { icon: Sparkles, className: "diagnosis-status--ai", labelKey: "diagnosis.status.aiAssist" },
  packaging: { icon: Layers3, className: "diagnosis-status--packaging", labelKey: "diagnosis.status.packaging" },
};

export function DiagnosisPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id: projectId } = useParams<{ id: string }>();
  const { activeTimeline, materialDiagnosis, displayMaterials } = useWorkspace();
  const { setActiveProjectId, updateProject, updateProjectStatus } = useProject();
  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShowContent(true), 80);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (projectId) setActiveProjectId(projectId);
  }, [projectId, setActiveProjectId]);

  const diagnosis = useMemo(
    () =>
      materialDiagnosis
        ? mapMaterialDiagnosisToViewModel(
            materialDiagnosis,
            activeTimeline,
            displayMaterials,
          )
        : mapGapReportToMaterialDiagnosisViewModel(activeTimeline),
    [activeTimeline, displayMaterials, materialDiagnosis],
  );

  function handleProceed() {
    if (!projectId) return;
    updateProject(projectId, {
      gapReport: {
        coveredCount: diagnosis.coveredCount,
        totalCount: diagnosis.totalCount,
        weakCount: diagnosis.items.filter((i) => i.status === "weak").length,
        missingCount: diagnosis.items.filter((i) => i.status === "missing").length,
      },
    });
    updateProjectStatus(projectId, "diagnosis");
    navigate(`/projects/${projectId}/generate`);
  }

  return (
    <div className={`page page--diagnosis page--premium ${showContent ? "is-visible" : ""}`}>
      <header className="premium-hero premium-hero--compact">
        <h2 className="page-title">{t("diagnosis.hero.title")}</h2>
      </header>

      <div className="page-content-stack">
      {/* Coverage summary */}
      <section className="panel diagnosis-summary" data-testid="diagnosis-summary">
        <div className="panel-heading">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <span className="panel-kicker">{t("diagnosis.summary.kicker")}</span>
            <h2>{t("diagnosis.summary.title")}</h2>
          </div>
        </div>
        <div className="panel-body">
        <div className="diagnosis-summary-content">
          <div className="diagnosis-coverage">
            <div className="diagnosis-coverage-ring">
              <span className="diagnosis-coverage-value">{diagnosis.coveragePercent}%</span>
            </div>
            <span className="diagnosis-coverage-label">{t("diagnosis.coverage")}</span>
          </div>
          <div className="diagnosis-summary-stats">
            <div className="diagnosis-stat">
              <CheckCircle2 size={14} />
              <span>{diagnosis.coveredCount} {t("diagnosis.stat.covered")}</span>
            </div>
            <div className="diagnosis-stat">
              <AlertTriangle size={14} />
              <span>{diagnosis.items.filter((i) => i.status === "weak").length} {t("diagnosis.stat.weak")}</span>
            </div>
            <div className="diagnosis-stat">
              <AlertTriangle size={14} />
              <span>{diagnosis.items.filter((i) => i.status === "missing").length} {t("diagnosis.stat.missing")}</span>
            </div>
          </div>
        </div>
        </div>
      </section>

      {/* Diagnosis cards */}
      <div className="diagnosis-grid" data-testid="diagnosis-grid">
        {diagnosis.items.map((item) => {
          const config = STATUS_CONFIG[item.status];
          const StatusIcon = config.icon;
          return (
            <article
              className={`diagnosis-card ${config.className}`}
              key={item.sceneId}
              data-testid="diagnosis-card"
            >
              <div className="diagnosis-card-header">
                <StatusIcon size={16} />
                <h3>{item.sceneTitle}</h3>
                <span className="diagnosis-card-status">{t(config.labelKey)}</span>
              </div>

              <p className="diagnosis-card-purpose">{item.scenePurpose}</p>
              <p className="diagnosis-card-impact">{item.impact}</p>

              {item.materialLabels.length > 0 && (
                <div className="diagnosis-card-materials">
                  {item.materialLabels.map((label) => (
                    <span key={label} className="diagnosis-card-material">
                      {label}
                    </span>
                  ))}
                </div>
              )}

              {item.suggestions.length > 0 && (
                <div className="diagnosis-card-suggestions">
                  <h4>{t("diagnosis.suggestions")}</h4>
                  <ul>
                    {item.suggestions.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="diagnosis-card-actions">
                {item.status === "missing" && (
                  <>
                    <button type="button" className="btn-secondary btn--sm">
                      <Upload size={13} />
                      {t("diagnosis.action.upload")}
                    </button>
                    <button type="button" className="btn-secondary btn--sm">
                      <Sparkles size={13} />
                      {t("diagnosis.action.aiGenerate")}
                    </button>
                  </>
                )}
                {item.status === "weak" && (
                  <>
                    <button type="button" className="btn-secondary btn--sm">
                      <Upload size={13} />
                      {t("diagnosis.action.upload")}
                    </button>
                    <button type="button" className="btn-secondary btn--sm">
                      <Layers3 size={13} />
                      {t("diagnosis.action.packaging")}
                    </button>
                  </>
                )}
                {item.status === "packaging" && (
                  <button type="button" className="btn-secondary btn--sm">
                    <Layers3 size={13} />
                    {t("diagnosis.action.packaging")}
                  </button>
                )}
                <button type="button" className="btn-secondary btn--sm">
                  <RefreshCw size={13} />
                  {t("diagnosis.action.reorder")}
                </button>
                <button type="button" className="btn-secondary btn--sm">
                  <SkipForward size={13} />
                  {t("diagnosis.action.ignore")}
                </button>
              </div>
            </article>
          );
        })}
      </div>
      </div>

      {/* Footer */}
      <div className="page-footer-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigate(`/projects/${projectId}/plan`)}
        >
          {t("common.prev")}
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={handleProceed}
          data-testid="diagnosis-next"
        >
          {t("diagnosis.proceed")}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
