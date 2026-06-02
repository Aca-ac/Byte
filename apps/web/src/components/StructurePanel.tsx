import { Layers3, Clock, Sparkles } from "lucide-react";
import type { ViralStructure } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";

interface StructurePanelProps {
  structure: ViralStructure;
}

const phaseLabels: Record<string, string> = {
  hook: "开场",
  setup: "铺垫",
  development: "展开",
  proof: "证明",
  transition: "过渡",
  cta: "结尾",
};

export function StructurePanel({ structure }: StructurePanelProps) {
  const { t } = useTranslation();
  return (
    <section className="panel" aria-labelledby="structure-title">
      <div className="panel-heading">
        <Layers3 size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">{t("panel.structure.kicker")}</span>
          <h2 id="structure-title">{t("panel.structure.title")}</h2>
        </div>
        <span className="panel-badge">
          {structure.slots.length} {t("panel.structure.slots")}
        </span>
      </div>

      <div className="slot-list">
        {structure.slots.map((slot, idx) => (
          <article className="slot-row" key={slot.id}>
            <div className="slot-index">{String(idx + 1).padStart(2, "0")}</div>
            <div className="slot-content">
              <div className="slot-head">
                <h3>{slot.role}</h3>
                <span className="slot-phase">
                  {phaseLabels[slot.phase] ?? slot.phase}
                </span>
              </div>
              <p>{slot.beat}</p>
              <div className="slot-meta">
                <span className="slot-duration">
                  <Clock size={11} aria-hidden="true" />
                  {slot.targetDurationSeconds}s
                </span>
                <span className="slot-visual">{slot.visualNeed}</span>
                <span className="slot-confidence">
                  <Sparkles size={11} aria-hidden="true" />
                  {Math.round(slot.confidence * 100)}%
                </span>
              </div>
              {slot.packaging.length > 0 && (
                <div className="slot-tags">
                  {slot.packaging.map((tag) => (
                    <span className="slot-tag" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
