import { useNavigate } from "react-router-dom";
import { Target, Sparkles, ArrowRight, Users, Flag } from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import {
  useWorkspace,
  versionOptionLabelKeys,
  versionOptions,
} from "../contexts/WorkspaceContext";
import { MaterialPool } from "../components/MaterialPool";
import { GapPanel } from "../components/GapPanel";
import { MappingPanel } from "../components/MappingPanel";

export function ImitatePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    brief,
    displayStructure,
    displayMaterials,
    activeTimeline,
    gapScenes,
    versionLabel,
    setVersionLabel,
    selectedSceneId,
    setSelectedSceneId,
    updateBrief,
    handleGenerate,
    handleMaterialUpload,
    materialsState,
  } = useWorkspace();

  return (
    <div className="page page--imitate">
      <header className="page-hero">
        <span className="page-kicker">{t("imitate.hero.kicker")}</span>
        <h2 className="page-title">{t("imitate.hero.title")}</h2>
        <p className="page-desc">{t("imitate.hero.desc")}</p>
      </header>

      <div className="page-grid page-grid--imitate">
        <div className="page-col page-col--side">
          <section className="panel">
            <div className="panel-heading">
              <Target size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">新内容</span>
                <h2>{t("imitate.brief.title")}</h2>
              </div>
            </div>
            <div className="brief-body">
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-title">
                  {t("imitate.brief.title")}
                </label>
                <textarea
                  id="brief-title"
                  className="brief-input"
                  rows={2}
                  value={brief.title}
                  onChange={(e) => updateBrief({ title: e.target.value })}
                  aria-label={t("imitate.brief.title")}
                />
              </div>
              <div className="brief-field">
                <span className="brief-field-label">
                  <Users size={12} aria-hidden="true" />
                  {t("imitate.brief.audience")}
                </span>
                <textarea
                  id="brief-audience"
                  className="brief-input"
                  rows={2}
                  value={brief.audience}
                  onChange={(e) => updateBrief({ audience: e.target.value })}
                  aria-label={t("imitate.brief.audience")}
                />
              </div>
              <div className="brief-field">
                <span className="brief-field-label">
                  <Flag size={12} aria-hidden="true" />
                  {t("imitate.brief.goal")}
                </span>
                <textarea
                  id="brief-goal"
                  className="brief-input"
                  rows={2}
                  value={brief.goal}
                  onChange={(e) => updateBrief({ goal: e.target.value })}
                  aria-label={t("imitate.brief.goal")}
                />
              </div>
              <div className="brief-field">
                <span className="brief-field-label">
                  <Sparkles size={12} aria-hidden="true" />
                  {t("imitate.brief.keymessage")}
                </span>
                <textarea
                  id="brief-keymessage"
                  className="brief-input"
                  rows={2}
                  value={brief.keyMessage}
                  onChange={(e) => updateBrief({ keyMessage: e.target.value })}
                  aria-label={t("imitate.brief.keymessage")}
                />
              </div>
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-sourcetext">
                  {t("imitate.brief.sourcetext")}
                </label>
                <textarea
                  id="brief-sourcetext"
                  className="brief-input"
                  value={brief.sourceText}
                  onChange={(e) => updateBrief({ sourceText: e.target.value })}
                  aria-label={t("imitate.brief.sourcetext")}
                />
              </div>
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-constraints">
                  {t("imitate.brief.constraints")}
                </label>
                <textarea
                  id="brief-constraints"
                  className="brief-input"
                  value={brief.constraints.join("\n")}
                  onChange={(e) =>
                    updateBrief({
                      constraints: e.target.value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean),
                    })
                  }
                  aria-label={t("imitate.brief.constraints")}
                />
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <Sparkles size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">版本</span>
                <h2>{t("imitate.version.title")}</h2>
              </div>
            </div>
            <div className="version-list">
              {versionOptions.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`version-card ${
                    option === versionLabel ? "version-card--active" : ""
                  }`}
                  aria-pressed={option === versionLabel}
                  onClick={() => setVersionLabel(option)}
                >
                  {t(versionOptionLabelKeys[option])}
                </button>
              ))}
            </div>
            <div className="generate-row">
              <button
                type="button"
                className="btn-primary generate-btn"
                onClick={() => {
                  void handleGenerate();
                }}
              >
                <Sparkles size={16} />
                {t("rail.generate.btn")}
              </button>
              <p className="hint">{t("imitate.generate.hint")}</p>
              <p className="hint">
                {t("imitate.brief.current")}: {brief.title}
              </p>
            </div>
          </section>
        </div>

        <div className="page-col page-col--main">
          <GapPanel
            gapScenes={gapScenes}
            totalScenes={activeTimeline.scenes.length}
          />
          <MappingPanel
            timeline={activeTimeline}
            structure={displayStructure}
            selectedSceneId={selectedSceneId}
            onSelectScene={setSelectedSceneId}
          />
          <MaterialPool
            materials={displayMaterials}
            constraints={brief.constraints}
            onMaterialUpload={handleMaterialUpload}
            uploadErrors={materialsState.errors}
            uploadStatus={materialsState.status}
            uploadError={materialsState.uploadError}
          />
        </div>
      </div>

      <div className="page-footer-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigate("/parse")}
        >
          {t("common.prev")}
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => navigate("/edit")}
        >
          {t("common.next")}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
