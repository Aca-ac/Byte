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
    handleGenerate,
    handleMaterialUpload,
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
              <h3 className="brief-title">{brief.title}</h3>
              <div className="brief-field">
                <span className="brief-field-label">
                  <Users size={12} aria-hidden="true" />
                  {t("imitate.brief.audience")}
                </span>
                <p>{brief.audience}</p>
              </div>
              <div className="brief-field">
                <span className="brief-field-label">
                  <Flag size={12} aria-hidden="true" />
                  {t("imitate.brief.goal")}
                </span>
                <p>{brief.goal}</p>
              </div>
              <div className="brief-field">
                <span className="brief-field-label">
                  <Sparkles size={12} aria-hidden="true" />
                  {t("imitate.brief.keymessage")}
                </span>
                <p>{brief.keyMessage}</p>
              </div>
              <textarea
                id="brief-input"
                className="brief-input"
                defaultValue={`${brief.title}\n${brief.keyMessage}`}
                aria-label={t("imitate.brief.title")}
              />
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
                onClick={handleGenerate}
              >
                <Sparkles size={16} />
                {t("rail.generate.btn")}
              </button>
              <p className="hint">{t("imitate.generate.hint")}</p>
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
