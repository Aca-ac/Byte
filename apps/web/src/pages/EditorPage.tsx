import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Film, Music, Type, Pencil, RefreshCw, Trash2,
  Check, Package, Clapperboard,
} from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";
import { TimelinePanel } from "../components/TimelinePanel";

export function EditorPage() {
  const { t } = useTranslation();
  const { id: projectId } = useParams<{ id: string }>();
  const {
    activeTimeline, displayMaterials,
    selectedScene, selectedSceneId, setSelectedSceneId,
    updateScene, regenerateScene, regeneratingSceneId,
  } = useWorkspace();
  const { setActiveProjectId } = useProject();

  useEffect(() => {
    if (projectId) setActiveProjectId(projectId);
  }, [projectId, setActiveProjectId]);

  // Editable fields
  const [editSubtitle, setEditSubtitle] = useState("");
  const [editVisual, setEditVisual] = useState("");
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (selectedScene) {
      setEditSubtitle(selectedScene.script);
      setEditVisual(selectedScene.visualDirection);
      setJustSaved(false);
    }
  }, [selectedScene?.id]);

  function handleSave() {
    if (selectedScene) {
      updateScene(selectedScene.id, {
        script: editSubtitle,
        visualDirection: editVisual,
      });
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2000);
    }
  }

  function handleDelete() {
    // In a real implementation, this would remove the scene from the timeline
    // For now, just show a placeholder
  }

  const sceneMaterials = selectedScene
    ? displayMaterials.filter((m) => selectedScene.materialAssetIds.includes(m.id))
    : [];

  return (
    <div className="page page--editor">
      <header className="premium-hero premium-hero--compact">
        <h2 className="page-title">{t("editor.hero.title")}</h2>
      </header>

      <div className="editor-layout">
        {/* Timeline tracks */}
        <div className="editor-tracks">
          <TimelinePanel
            timeline={activeTimeline}
            selectedSceneId={selectedSceneId}
            onSelectScene={setSelectedSceneId}
          />

          {/* Track layers info */}
          <div className="editor-track-layers">
            <div className="editor-track-layer">
              <Film size={14} />
              <span>{t("editor.track.video")}</span>
              <span className="editor-track-count">
                {activeTimeline.scenes.length} {t("editor.track.clips")}
              </span>
            </div>
            <div className="editor-track-layer">
              <Type size={14} />
              <span>{t("editor.track.packaging")}</span>
              <span className="editor-track-count">
                {activeTimeline.packagingSummary.length} {t("editor.track.elements")}
              </span>
            </div>
            <div className="editor-track-layer">
              <Music size={14} />
              <span>{t("editor.track.audio")}</span>
              <span className="editor-track-count">
                {activeTimeline.scenes.length} {t("editor.track.tracks")}
              </span>
            </div>
          </div>

          {/* Scene list */}
          <section className="panel">
            <div className="panel-heading">
              <Clapperboard size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("editor.scenelist.kicker")}</span>
                <h2>{t("editor.scenelist.title")}</h2>
              </div>
              <span className="panel-badge">
                {activeTimeline.scenes.length} {t("timeline.scenes")}
              </span>
            </div>
            <div className="scene-list">
              {activeTimeline.scenes.map((scene, idx) => {
                const hasGap = scene.gapHandledBy && scene.gapHandledBy !== "direct_asset";
                const isActive = scene.id === selectedScene?.id;
                return (
                  <button
                    type="button"
                    key={scene.id}
                    className={`scene-row ${isActive ? "scene-row--active" : ""}`}
                    onClick={() => setSelectedSceneId(scene.id)}
                    data-testid="editor-scene-row"
                  >
                    <span className="scene-row-index">{String(idx + 1).padStart(2, "0")}</span>
                    <span className="scene-row-main">
                      <span className="scene-row-title">{scene.title}</span>
                      <span className="scene-row-script">{scene.script}</span>
                    </span>
                    <span className="scene-row-meta">
                      <span className="scene-row-dur">{scene.durationSeconds}s</span>
                      <span className={`scene-row-tag ${hasGap ? "scene-row-tag--gap" : "scene-row-tag--ok"}`}>
                        {hasGap ? t("editor.scene.hasGap") : t("editor.scene.ok")}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right: Scene editor */}
        <aside className="editor-inspector" data-testid="editor-inspector">
          {selectedScene ? (
            <section className="panel inspector-panel">
              <div className="panel-heading">
                <Pencil size={18} aria-hidden="true" />
                <div>
                  <span className="panel-kicker">{t("editor.inspector.kicker")}</span>
                  <h2>{t("editor.inspector.title")}</h2>
                </div>
              </div>
              <div className="inspector-body">
                <div className="inspector-scene-head">
                  <h3>{selectedScene.title}</h3>
                  <span className="inspector-scene-dur">{selectedScene.durationSeconds}s</span>
                </div>

                <div className="inspector-block">
                  <label className="inspector-block-title" htmlFor="editor-subtitle">
                    <Pencil size={13} />
                    {t("editor.inspector.subtitle")}
                  </label>
                  <textarea
                    id="editor-subtitle"
                    className="scene-edit-input"
                    value={editSubtitle}
                    onChange={(e) => { setEditSubtitle(e.target.value); setJustSaved(false); }}
                  />
                </div>

                <div className="inspector-block">
                  <label className="inspector-block-title" htmlFor="editor-visual">
                    <Film size={13} />
                    {t("editor.inspector.visual")}
                  </label>
                  <textarea
                    id="editor-visual"
                    className="scene-edit-input"
                    value={editVisual}
                    onChange={(e) => { setEditVisual(e.target.value); setJustSaved(false); }}
                  />
                </div>

                <div className="inspector-block">
                  <span className="inspector-block-title">
                    <Package size={13} />
                    {t("editor.inspector.packaging")}
                  </span>
                  <div className="editor-packaging-tags">
                    {selectedScene.packaging.map((tag) => (
                      <span className="packaging-tag" key={tag}>{tag}</span>
                    ))}
                  </div>
                </div>

                <div className="inspector-block">
                  <span className="inspector-block-title">
                    {t("editor.inspector.material")}
                  </span>
                  {sceneMaterials.length > 0 ? (
                    <div className="inspector-tags">
                      {sceneMaterials.map((m) => (
                        <span className="material-pill" key={m.id}>
                          <span className="material-pill-type">{m.type.toUpperCase()}</span>
                          {m.label}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="inspector-muted">-</p>
                  )}
                </div>

                {/* Actions */}
                <div className="scene-actions">
                  <button
                    type="button"
                    className="btn-secondary scene-regen"
                    disabled={!!regeneratingSceneId}
                    onClick={() => regenerateScene(selectedScene.id)}
                  >
                    <RefreshCw
                      size={14}
                      className={regeneratingSceneId === selectedScene.id ? "spin" : ""}
                    />
                    {t("editor.scene.redo")}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleDelete}
                  >
                    <Trash2 size={14} />
                    {t("editor.scene.delete")}
                  </button>
                  <button
                    type="button"
                    className="btn-primary scene-save"
                    onClick={handleSave}
                  >
                    {justSaved ? <Check size={14} /> : null}
                    {justSaved ? t("edit.scene.saved") : t("edit.scene.save")}
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section className="panel inspector-panel">
              <p className="inspector-empty">{t("inspector.empty")}</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
