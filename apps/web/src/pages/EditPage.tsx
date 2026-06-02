import { useNavigate } from "react-router-dom";
import { Package, CheckCircle2, ListVideo } from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { TimelinePanel } from "../components/TimelinePanel";
import { InspectorShell } from "../components/InspectorShell";

export function EditPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    activeTimeline,
    displayMaterials,
    selectedScene,
    selectedSceneId,
    setSelectedSceneId,
    handleAdjust,
    isAdjusting,
    updateScene,
    regenerateScene,
    regeneratingSceneId,
  } = useWorkspace();

  const gapLabels: Record<string, string> = {
    direct_asset: t("gap.direct"),
    reorder: t("gap.reorder"),
    copywriting: t("gap.copywriting"),
    packaging: t("gap.packaging"),
    aigc: t("gap.aigc"),
    reuse: t("gap.reuse"),
  };

  return (
    <div className="page page--edit">
      <header className="page-hero">
        <span className="page-kicker">{t("edit.hero.kicker")}</span>
        <h2 className="page-title">{t("edit.hero.title")}</h2>
        <p className="page-desc">{t("edit.hero.desc")}</p>
      </header>

      <div className="page-grid page-grid--edit">
        <div className="page-col page-col--main">
          <TimelinePanel
            timeline={activeTimeline}
            selectedSceneId={selectedSceneId}
            onSelectScene={setSelectedSceneId}
          />

          <section className="panel">
            <div className="panel-heading">
              <Package size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("edit.packaging.kicker")}</span>
                <h2>{t("edit.packaging.title")}</h2>
              </div>
            </div>
            <div className="packaging-tags">
              {activeTimeline.packagingSummary.map((tag) => (
                <span className="packaging-tag" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
            <ul className="validation-list">
              {activeTimeline.validationNotes.map((note, i) => (
                <li key={i}>
                  <CheckCircle2 size={13} aria-hidden="true" />
                  {note}
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <ListVideo size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("edit.scenelist.kicker")}</span>
                <h2>{t("edit.scenelist.title")}</h2>
              </div>
              <span className="panel-badge">
                {activeTimeline.scenes.length} {t("timeline.scenes")}
              </span>
            </div>
            <div className="scene-list">
              {activeTimeline.scenes.map((scene, idx) => {
                const hasGap =
                  scene.gapHandledBy && scene.gapHandledBy !== "direct_asset";
                const isActive = scene.id === selectedScene?.id;
                return (
                  <button
                    type="button"
                    key={scene.id}
                    className={`scene-row ${isActive ? "scene-row--active" : ""}`}
                    onClick={() => setSelectedSceneId(scene.id)}
                  >
                    <span className="scene-row-index">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="scene-row-main">
                      <span className="scene-row-title">{scene.title}</span>
                      <span className="scene-row-script">{scene.script}</span>
                    </span>
                    <span className="scene-row-meta">
                      <span className="scene-row-dur">
                        {scene.durationSeconds}s
                      </span>
                      <span
                        className={`scene-row-tag ${
                          hasGap ? "scene-row-tag--gap" : "scene-row-tag--ok"
                        }`}
                      >
                        {scene.gapHandledBy
                          ? gapLabels[scene.gapHandledBy] ?? scene.gapHandledBy
                          : t("gap.direct")}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="page-col page-col--inspector">
          <InspectorShell
            selectedScene={selectedScene}
            materials={displayMaterials}
            onAdjust={handleAdjust}
            isAdjusting={isAdjusting}
            onUpdateScene={updateScene}
            onRegenerate={regenerateScene}
            regeneratingSceneId={regeneratingSceneId}
          />
        </aside>
      </div>

      <div className="page-footer-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigate("/imitate")}
        >
          {t("common.prev")}
        </button>
      </div>
    </div>
  );
}
