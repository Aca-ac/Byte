import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  UploadCloud,
  ArrowRight,
  Clock,
  Film,
  Gauge,
  Type,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Info,
} from "lucide-react";
import { structureTemplates } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace, type SampleStatus } from "../contexts/WorkspaceContext";
import { StructurePanel } from "../components/StructurePanel";

const sampleStatusConfig: Record<
  SampleStatus,
  { icon: typeof CheckCircle2; className: string; labelKey: string }
> = {
  idle: { icon: Info, className: "sample-status--idle", labelKey: "status.idle" },
  uploading: { icon: Loader2, className: "sample-status--uploading", labelKey: "sample.status.uploading" },
  analyzing: { icon: Loader2, className: "sample-status--analyzing", labelKey: "sample.status.analyzing" },
  analyzed: { icon: CheckCircle2, className: "sample-status--analyzed", labelKey: "sample.status.analyzed" },
  failed: { icon: AlertTriangle, className: "sample-status--failed", labelKey: "sample.status.failed" },
  "fallback-demo": { icon: Info, className: "sample-status--fallback", labelKey: "sample.status.fallback" },
};

export function ParsePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const sampleInputRef = useRef<HTMLInputElement>(null);
  const {
    templateId,
    setTemplateId,
    displayStructure,
    sampleStatus,
    sampleError,
    handleSampleUpload,
  } = useWorkspace();

  const densityLabel: Record<string, string> = {
    low: t("density.low"),
    medium: t("density.medium"),
    high: t("density.high"),
  };

  function onSampleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      handleSampleUpload(file);
      e.target.value = "";
    }
  }

  const maxIntensity = Math.max(
    ...displayStructure.pacing.rhythmCurve.map((p) => p.intensity),
    1,
  );

  return (
    <div className="page page--parse">
      <header className="page-hero">
        <span className="page-kicker">{t("parse.hero.kicker")}</span>
        <h2 className="page-title">{t("parse.hero.title")}</h2>
        <p className="page-desc">{t("parse.hero.desc")}</p>
      </header>

      <div className="page-grid page-grid--parse">
        <div className="page-col page-col--side">
          <section className="panel">
            <div className="panel-heading">
              <UploadCloud size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">样例</span>
                <h2>{t("parse.upload.title")}</h2>
              </div>
            </div>
            <div className="upload-zone">
              <button
                type="button"
                className="btn-primary"
                onClick={() => sampleInputRef.current?.click()}
                disabled={sampleStatus === "uploading" || sampleStatus === "analyzing"}
              >
                <UploadCloud size={16} />
                {t("parse.upload.cta")}
              </button>
              <p className="hint">{t("parse.upload.hint")}</p>
              <input
                ref={sampleInputRef}
                id="sample-upload"
                data-testid="sample-upload-input"
                type="file"
                accept="video/*"
                className="hidden-input"
                onChange={onSampleChange}
              />
              {sampleStatus !== "idle" && (() => {
                const config = sampleStatusConfig[sampleStatus];
                const StatusIcon = config.icon;
                return (
                  <div className={`sample-status-badge ${config.className}`} data-testid="sample-status">
                    <StatusIcon size={14} aria-hidden="true" />
                    <span>{t(config.labelKey)}</span>
                  </div>
                );
              })()}
              {sampleError && (
                <div className="sample-error-detail" data-testid="sample-error">
                  <AlertTriangle size={12} aria-hidden="true" />
                  <span>{sampleError}</span>
                </div>
              )}
              <div className="upload-current">
                <span className="upload-current-label">
                  {t("parse.upload.current")}
                </span>
                <span className="upload-current-name">
                  {displayStructure.sourceVideoName}
                </span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <Film size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">模板</span>
                <h2>{t("parse.template.title")}</h2>
              </div>
            </div>
            <div className="template-list">
              {structureTemplates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className={`template-card ${
                    template.id === templateId ? "template-card--active" : ""
                  }`}
                  aria-pressed={template.id === templateId}
                  onClick={() => setTemplateId(template.id)}
                >
                  <strong>{template.name}</strong>
                  <span>{template.description}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="page-col page-col--main">
          <section className="panel">
            <div className="panel-heading">
              <Gauge size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">概览</span>
                <h2>{t("parse.basic.title")}</h2>
              </div>
            </div>
            <div className="stat-grid">
              <div className="stat-box">
                <Clock size={16} className="stat-icon" aria-hidden="true" />
                <span className="stat-val">
                  {displayStructure.durationSeconds}s
                </span>
                <span className="stat-lbl">{t("parse.basic.duration")}</span>
              </div>
              <div className="stat-box">
                <Film size={16} className="stat-icon" aria-hidden="true" />
                <span className="stat-val">
                  {displayStructure.slots.length}
                </span>
                <span className="stat-lbl">{t("parse.basic.shots")}</span>
              </div>
              <div className="stat-box">
                <Gauge size={16} className="stat-icon" aria-hidden="true" />
                <span className="stat-val">
                  {displayStructure.pacing.averageShotSeconds}s
                </span>
                <span className="stat-lbl">{t("parse.basic.avgshot")}</span>
              </div>
              <div className="stat-box">
                <Type size={16} className="stat-icon" aria-hidden="true" />
                <span className="stat-val">
                  {densityLabel[displayStructure.style.subtitleDensity]}
                </span>
                <span className="stat-lbl">{t("parse.basic.subtitle")}</span>
              </div>
            </div>
            <div className="tone-row">
              <span className="tone-label">{t("parse.basic.tone")}</span>
              <div className="tone-tags">
                {displayStructure.style.toneKeywords.map((kw) => (
                  <span className="tone-tag" key={kw}>
                    {kw}
                  </span>
                ))}
              </div>
            </div>
            <p className="sample-summary">{displayStructure.sampleSummary}</p>
          </section>

          <StructurePanel structure={displayStructure} />

          <section className="panel">
            <div className="panel-heading">
              <Gauge size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">节奏</span>
                <h2>{t("parse.rhythm.title")}</h2>
              </div>
            </div>
            <div className="rhythm-chart">
              {displayStructure.pacing.rhythmCurve.map((point, i) => (
                <div className="rhythm-col" key={i}>
                  <span className="rhythm-val">
                    {Math.round(point.intensity * 100)}
                  </span>
                  <div className="rhythm-bar-track">
                    <div
                      className="rhythm-bar"
                      style={{
                        height: `${(point.intensity / maxIntensity) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="rhythm-sec">{point.atSecond}s</span>
                  <span className="rhythm-note">{point.note}</span>
                </div>
              ))}
            </div>
            <div className="rhythm-caption">
              {displayStructure.pacing.averageShotSeconds}s 平均镜头 ·
              强度越高，节奏越快
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <Type size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">为什么有效</span>
                <h2>{t("parse.explain.title")}</h2>
              </div>
            </div>
            <ul className="explain-list">
              {displayStructure.explainabilityNotes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <div className="page-footer-actions">
        <button
          type="button"
          className="btn-primary"
          onClick={() => navigate("/imitate")}
        >
          {t("common.next")}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
