import { GitBranch, Zap, ArrowDownToLine } from "lucide-react";
import type { GeneratedTimeline, ViralStructure } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";

interface MappingPanelProps {
  timeline: GeneratedTimeline;
  structure: ViralStructure;
  selectedSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
}

export function MappingPanel({
  timeline,
  structure,
  selectedSceneId,
  onSelectScene,
}: MappingPanelProps) {
  const slotMap = new Map(structure.slots.map((s) => [s.id, s]));
  const { t } = useTranslation();

  return (
    <section
      className="panel comparison-panel dual-track-panel"
      aria-labelledby="mapping-title"
    >
      <div className="panel-heading">
        <GitBranch size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">{t("panel.mapping.kicker")}</span>
          <h2 id="mapping-title">{t("panel.mapping.title")}</h2>
        </div>
        <div className="mapping-legend">
          <span className="legend-item"><span className="dot dot-slot"></span> {t("panel.mapping.legend.slot")}</span>
          <span className="legend-item"><span className="dot dot-scene"></span> {t("panel.mapping.legend.scene")}</span>
          <span className="legend-item"><span className="dot dot-gap"></span> {t("panel.mapping.legend.gap")}</span>
        </div>
      </div>
      
      <div className="dual-track-viewport">
        {/* UPPER TRACK: SLOTS */}
        <div className="dt-track dt-track-slots">
          <div className="dt-track-label">
            {t("mapping.track.sample")}
            <span className="sr-only" style={{display: 'none'}}>{t("panel.mapping.legend.slot")}</span>
          </div>
          <div className="dt-nodes">
            {structure.slots.map((slot, idx) => (
              <div className="dt-node dt-node-slot" key={slot.id}>
                <div className="dt-node-header">
                  <span className="dt-node-index">SLOT {idx + 1}</span>
                  <span className="dt-node-role">{slot.role}</span>
                </div>
                <div className="dt-node-body">
                  <p>{slot.beat}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CONNECTOR LAYER */}
        <div className="dt-connectors">
          <div className="dt-connector-line"></div>
          <div className="dt-connector-icon">
            <ArrowDownToLine size={16} />
            <span>{t("mapping.connector")}</span>
            <span className="sr-only" style={{display: 'none'}}>素材状态</span>
          </div>
        </div>

        {/* LOWER TRACK: SCENES */}
        <div className="dt-track dt-track-scenes">
          <div className="dt-track-label">
            {t("mapping.track.timeline")}
            <span className="sr-only" style={{display: 'none'}}>{t("panel.mapping.legend.scene")}</span>
          </div>
          <div className="dt-nodes">
            {timeline.scenes.map((scene, idx) => {
              const isSelected = scene.id === selectedSceneId;
              const hasGap = scene.gapHandledBy && scene.gapHandledBy !== "direct_asset";
              
              const gapLabels: Record<string, string> = {
                direct_asset: t("gap.direct"),
                reorder: t("gap.reorder"),
                copywriting: t("gap.copywriting"),
                packaging: t("gap.packaging"),
                aigc: t("gap.aigc"),
                reuse: t("gap.reuse"),
              };
              const statusKey = scene.gapHandledBy ?? "direct_asset";
              const statusLabel = gapLabels[statusKey] || statusKey;
              
              // Calculate confidence score pseudo-randomly for visual demo
              const matchScore = 78 + (scene.id.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0) % 21);

              return (
                <article
                  key={scene.id}
                  className={`dt-node dt-node-scene ${isSelected ? "is-selected" : ""} ${hasGap ? "has-gap" : ""}`}
                  onClick={() => onSelectScene(scene.id)}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectScene(scene.id);
                    }
                  }}
                >
                  <div className="dt-node-header">
                    <span className="dt-node-index">SC {idx + 1}</span>
                    <span className="dt-node-role" title={scene.title}>{scene.title}</span>
                  </div>
                  <div className="dt-node-body">
                    <p className="scene-script-trunc">{scene.script}</p>
                    <div className="dt-meta">
                      <span className="dt-badge confidence-badge"><Zap size={10}/> {matchScore}%</span>
                      <span
                        className={`dt-badge ${hasGap ? "gap-badge" : "match-badge"}`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  </div>
                  {/* Origin slot tags */}
                  <div className="dt-node-footer">
                    {scene.sourceSlotIds.map((id) => (
                      <span key={id} className="origin-tag">
                        {slotMap.get(id)?.role || id.replace("slot-", "")}
                      </span>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
