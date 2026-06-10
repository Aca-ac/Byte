import { useMemo } from "react";
import { X, GitBranch, ArrowRight } from "lucide-react";
import type { ViralStructure, GeneratedTimeline } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";
import { mapMappingToStructureMappingViewModel } from "../utils/mappers";

interface StructureMappingDrawerProps {
  structure: ViralStructure;
  timeline: GeneratedTimeline;
  isOpen: boolean;
  onClose: () => void;
}

export function StructureMappingDrawer({
  structure,
  timeline,
  isOpen,
  onClose,
}: StructureMappingDrawerProps) {
  const { t } = useTranslation();

  const mapping = useMemo(
    () => mapMappingToStructureMappingViewModel(structure, timeline),
    [structure, timeline],
  );

  if (!isOpen) return null;

  return (
    <div className="drawer-overlay" onClick={onClose} data-testid="mapping-drawer">
      <div
        className="drawer drawer--mapping"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t("mapping.drawer.title")}
      >
        {/* Header */}
        <div className="drawer-header">
          <div className="drawer-title-row">
            <GitBranch size={18} />
            <h2>{t("mapping.drawer.title")}</h2>
          </div>
          <button
            type="button"
            className="drawer-close"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            <X size={18} />
          </button>
        </div>

        {/* Mapping content */}
        <div className="drawer-body">
          <div className="mapping-dual-panel">
            {/* Left: Reference slots */}
            <div className="mapping-panel-left">
              <h3 className="mapping-panel-title">{t("mapping.drawer.reference")}</h3>
              {mapping.entries.map((entry) => (
                <div
                  className={`mapping-slot-card mapping-slot-card--${entry.matchType}`}
                  key={entry.slotId}
                >
                  <span className="mapping-slot-role">{entry.slotRole}</span>
                  <p className="mapping-slot-beat">{entry.slotBeat}</p>
                </div>
              ))}
            </div>

            {/* Center: Connection labels */}
            <div className="mapping-connections">
              {mapping.entries.map((entry) => (
                <div
                  className={`mapping-connection mapping-connection--${entry.matchType}`}
                  key={entry.slotId}
                >
                  <ArrowRight size={14} />
                  <span className="mapping-connection-label">
                    {entry.matchType === "direct"
                      ? t("mapping.connection.direct")
                      : entry.matchType === "gap"
                        ? t("mapping.connection.gap")
                        : t("mapping.connection.partial")}
                  </span>
                </div>
              ))}
            </div>

            {/* Right: New scenes */}
            <div className="mapping-panel-right">
              <h3 className="mapping-panel-title">{t("mapping.drawer.newVideo")}</h3>
              {mapping.entries.map((entry) => (
                <div
                  className={`mapping-scene-card ${entry.sceneId ? "" : "mapping-scene-card--unmapped"}`}
                  key={entry.slotId}
                >
                  {entry.sceneTitle ? (
                    <>
                      <span className="mapping-scene-title">{entry.sceneTitle}</span>
                      <p className="mapping-scene-note">{entry.transferNote}</p>
                    </>
                  ) : (
                    <span className="mapping-scene-empty">{t("mapping.scene.unmapped")}</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Unmapped scenes */}
          {mapping.unmappedScenes.length > 0 && (
            <div className="mapping-unmapped">
              <h3>{t("mapping.unmapped.title")}</h3>
              {mapping.unmappedScenes.map((scene) => (
                <div className="mapping-unmapped-item" key={scene.id}>
                  <span>{scene.title}</span>
                  <span className="mapping-unmapped-reason">
                    {scene.gapHandledBy === "aigc"
                      ? t("mapping.unmapped.aiGenerated")
                      : t("mapping.unmapped.custom")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
