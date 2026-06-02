import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import type { TimelineScene } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";

interface GapPanelProps {
  gapScenes: TimelineScene[];
  totalScenes?: number;
}

export function GapPanel({ gapScenes, totalScenes }: GapPanelProps) {
  const { t } = useTranslation();

  const gapLabels: Record<string, string> = {
    direct_asset: t("gap.direct"),
    reorder: t("gap.reorder"),
    copywriting: t("gap.copywriting"),
    packaging: t("gap.packaging"),
    aigc: t("gap.aigc"),
    reuse: t("gap.reuse"),
  };

  const coverage =
    totalScenes && totalScenes > 0
      ? Math.round(((totalScenes - gapScenes.length) / totalScenes) * 100)
      : 100;

  const severityClass = (strategy?: string) => {
    if (strategy === "aigc" || strategy === "reorder") return "gap-row--error";
    if (strategy === "packaging" || strategy === "reuse") return "gap-row--warn";
    return "gap-row--ok";
  };

  return (
    <section className="panel" aria-labelledby="gap-title">
      <div className="panel-heading">
        <AlertTriangle size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">{t("panel.gap.kicker")}</span>
          <h2 id="gap-title">{t("panel.gap.title")}</h2>
        </div>
        {gapScenes.length > 0 ? (
          <span className="panel-badge panel-badge--warn">
            {gapScenes.length} {t("panel.gap.issues")}
          </span>
        ) : (
          <span className="panel-badge">{t("panel.gap.healthy")}</span>
        )}
      </div>

      <div className="coverage-meter">
        <div className="coverage-meter-head">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>{coverage}%</span>
        </div>
        <div className="coverage-track">
          <div
            className="coverage-fill"
            style={{ width: `${coverage}%` }}
          />
        </div>
      </div>

      {gapScenes.length === 0 ? (
        <div className="gap-empty">
          <CheckCircle2 size={32} aria-hidden="true" />
          <span className="empty-note">{t("panel.gap.empty")}</span>
        </div>
      ) : (
        <div className="gap-list">
          {gapScenes.map((scene) => (
            <article
              className={`gap-row ${severityClass(scene.gapHandledBy)}`}
              key={scene.id}
            >
              <div className="gap-row-icon">
                <AlertTriangle size={16} aria-hidden="true" />
              </div>
              <div className="gap-row-content">
                <strong>{scene.title}</strong>
                <p>{scene.visualDirection}</p>
                <span>
                  {scene.gapHandledBy
                    ? gapLabels[scene.gapHandledBy] ?? scene.gapHandledBy
                    : ""}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
