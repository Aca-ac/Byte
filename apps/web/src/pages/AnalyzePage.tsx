import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, Zap, Target, Type, TrendingUp, Flag,
  Clock, Layers3, Gauge, Sparkles, Film, BookMarked,
} from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";
import { MarkdownText } from "../components/MarkdownText";
import { mapViralStructureToAnalysisViewModel } from "../utils/mappers";

const HIGHLIGHT_ICONS = [Zap, Target, Type, TrendingUp, Flag];

export function AnalyzePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id: projectId } = useParams<{ id: string }>();
  const { displayStructure, analysisSourceLabel, usedDemoFallback } = useWorkspace();
  const { setActiveProjectId } = useProject();
  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShowContent(true), 80);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (projectId) setActiveProjectId(projectId);
  }, [projectId, setActiveProjectId]);

  const analysis = useMemo(
    () => mapViralStructureToAnalysisViewModel(displayStructure),
    [displayStructure],
  );

  const densityLabel: Record<string, string> = {
    low: t("density.low"),
    medium: t("density.medium"),
    high: t("density.high"),
  };

  const maxIntensity = Math.max(
    ...displayStructure.pacing.rhythmCurve.map((p) => p.intensity),
    1,
  );
  const supportingHighlights = analysis.highlights
    .filter((highlight) => !highlight.description.includes(displayStructure.sampleSummary))
    .slice(0, 4);
  const normalizeHighlightDescription = (description: string) =>
    description
      .replace(/^Video summary:\s*/i, "")
      .replace(/^视频摘要[:：]\s*/i, "")
      .trim();

  return (
    <div className={`page page--analyze page--premium ${showContent ? "is-visible" : ""}`}>
      <header className="premium-hero premium-hero--compact">
        <h2 className="page-title">{t("analyze.hero.title")}</h2>
        {analysisSourceLabel && (
          <span
            className={`analysis-source-badge ${
              usedDemoFallback ? "analysis-source-badge--fallback" : ""
            }`}
            data-testid="analysis-source-badge"
          >
            {analysisSourceLabel}
          </span>
        )}
      </header>

      <div className="analyze-layout">
        {/* A. 爆火原因概览 */}
        <section className="panel" data-testid="analysis-highlights">
          <div className="panel-heading">
            <Zap size={18} aria-hidden="true" />
            <div>
              <span className="panel-kicker">{t("analyze.highlights.kicker")}</span>
              <h2>{t("analyze.highlights.title")}</h2>
            </div>
          </div>
          <div className="panel-body panel-body--tight">
            <div className="analysis-overview-grid">
              <article className="analysis-summary-card" data-testid="analysis-summary-card">
                <div className="analysis-summary-card-head">
                  <div className="analysis-highlight-icon">
                    <Target size={18} />
                  </div>
                  <div>
                    <span className="analysis-highlight-title">视频解析摘要</span>
                    <p>来自真实视频理解的内容、节奏和画面流动</p>
                  </div>
                </div>
                <MarkdownText
                  text={displayStructure.sampleSummary}
                  className="markdown-text analysis-summary-markdown"
                />
              </article>

              <div className="analysis-highlight-stack">
                {supportingHighlights.map((h, i) => {
                  const Icon = HIGHLIGHT_ICONS[(i + 1) % HIGHLIGHT_ICONS.length];
                  return (
                    <div className="analysis-highlight-card" key={i}>
                      <div className="analysis-highlight-icon">
                        <Icon size={18} />
                      </div>
                      <div>
                        <span className="analysis-highlight-title">{h.title}</span>
                        <MarkdownText
                          text={normalizeHighlightDescription(h.description)}
                          className="markdown-text analysis-highlight-text"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* B. 可复用创作结构 */}
        <section className="panel" data-testid="analysis-structure">
          <div className="panel-heading">
            <Layers3 size={18} aria-hidden="true" />
            <div>
              <span className="panel-kicker">{t("analyze.structure.kicker")}</span>
              <h2>{t("analyze.structure.title")}</h2>
            </div>
            <span className="panel-badge">
              {analysis.reusableSlots.length} {t("panel.structure.slots")}
            </span>
          </div>
          <div className="panel-body panel-body--tight">
          <div className="analysis-structure-timeline">
            {analysis.reusableSlots.map((slot) => (
              <div className="analysis-slot-card" key={slot.id}>
                <div className="analysis-slot-index">{String(slot.index).padStart(2, "0")}</div>
                <div className="analysis-slot-content">
                  <div className="analysis-slot-header">
                    <h3>{slot.role}</h3>
                    <span className="analysis-slot-phase">{slot.phase}</span>
                  </div>
                  <p className="analysis-slot-beat">{slot.beat}</p>
                  <div className="analysis-slot-meta">
                    <span><Clock size={11} /> {slot.targetDuration}s</span>
                    <span><Film size={11} /> {slot.visualNeed}</span>
                  </div>
                  <div className="analysis-slot-tags">
                    {slot.packaging.map((tag) => (
                      <span className="analysis-tag" key={tag}>{tag}</span>
                    ))}
                  </div>
                  <p className="analysis-slot-transfer">{slot.transferHint}</p>
                </div>
              </div>
            ))}
          </div>
          </div>
        </section>

        {/* C. 节奏与包装 */}
        <section className="panel" data-testid="analysis-rhythm">
          <div className="panel-heading">
            <Gauge size={18} aria-hidden="true" />
            <div>
              <span className="panel-kicker">{t("analyze.rhythm.kicker")}</span>
              <h2>{t("analyze.rhythm.title")}</h2>
            </div>
          </div>

          <div className="panel-body panel-body--flush">
          {/* Rhythm bar chart */}
          <div className="rhythm-chart">
            {displayStructure.pacing.rhythmCurve.map((point, i) => (
              <div className="rhythm-col" key={i}>
                <span className="rhythm-val">{Math.round(point.intensity * 100)}</span>
                <div className="rhythm-bar-track">
                  <div
                    className="rhythm-bar"
                    style={{ height: `${(point.intensity / maxIntensity) * 100}%` }}
                  />
                </div>
                <span className="rhythm-sec">{point.atSecond}s</span>
                <span className="rhythm-note">{point.note}</span>
              </div>
            ))}
          </div>

          {/* Stats */}
          <div className="analysis-rhythm-stats">
            <div className="analysis-stat">
              <span className="analysis-stat-label">{t("parse.basic.duration")}</span>
              <span className="analysis-stat-value">{displayStructure.durationSeconds}s</span>
            </div>
            <div className="analysis-stat">
              <span className="analysis-stat-label">{t("parse.basic.avgshot")}</span>
              <span className="analysis-stat-value">{analysis.rhythmInsight.averageShotSeconds}s</span>
            </div>
            <div className="analysis-stat">
              <span className="analysis-stat-label">{t("parse.basic.subtitle")}</span>
              <span className="analysis-stat-value">
                {densityLabel[analysis.rhythmInsight.subtitleDensity]}
              </span>
            </div>
          </div>

          {/* Tone keywords */}
          <div className="analysis-tone-row">
            <span className="analysis-tone-label">{t("parse.basic.tone")}</span>
            <div className="analysis-tone-tags">
              {analysis.rhythmInsight.toneKeywords.map((kw) => (
                <span className="tone-tag" key={kw}>{kw}</span>
              ))}
            </div>
          </div>

          {/* Packaging elements */}
          {analysis.rhythmInsight.packagingElements.length > 0 && (
            <div className="analysis-packaging-row">
              <span className="analysis-tone-label">{t("analyze.rhythm.packaging")}</span>
              <div className="analysis-tone-tags">
                {analysis.rhythmInsight.packagingElements.map((el) => (
                  <span className="tone-tag" key={el}>{el}</span>
                ))}
              </div>
            </div>
          )}
          </div>
        </section>

        {/* D. 迁移建议 */}
        <section className="panel" data-testid="analysis-migration">
          <div className="panel-heading">
            <BookMarked size={18} aria-hidden="true" />
            <div>
              <span className="panel-kicker">{t("analyze.migration.kicker")}</span>
              <h2>{t("analyze.migration.title")}</h2>
            </div>
          </div>
          <div className="panel-body">
          <div className="analysis-migration-content">
            <div className="analysis-migration-item">
              <h4>{t("analyze.migration.suitable")}</h4>
              <p>{analysis.migrationSuggestion.suitableContent}</p>
            </div>
            <div className="analysis-migration-item">
              <h4>{t("analyze.migration.materials")}</h4>
              <ul>
                {analysis.migrationSuggestion.requiredMaterials.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
            {analysis.migrationSuggestion.aiAssistAreas.length > 0 && (
              <div className="analysis-migration-item">
                <h4>{t("analyze.migration.aiAssist")}</h4>
                <ul>
                  {analysis.migrationSuggestion.aiAssistAreas.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="page-footer-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigate(`/projects/${projectId}/upload`)}
        >
          {t("common.prev")}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            const key = "bod-structure-templates";
            const existing = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown[];
            const next = [
              {
                id: displayStructure.id,
                title: displayStructure.title,
                savedAt: new Date().toISOString(),
                structure: displayStructure,
              },
              ...existing,
            ].slice(0, 20);
            localStorage.setItem(key, JSON.stringify(next));
          }}
        >
          <Sparkles size={14} />
          {t("analyze.save.template")}
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => navigate(`/projects/${projectId}/brief`)}
          data-testid="analyze-next"
        >
          {t("analyze.use.structure")}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
