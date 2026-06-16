import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, Target, Users, Flag, Sparkles, FileText,
  Film, Image, Type, AlertTriangle, Music2,
} from "lucide-react";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";
import { MaterialPool } from "../components/MaterialPool";
import { completeBrief } from "../api/client";
import { cleanDisplayText, type ContentBrief } from "@bod/shared";

interface MaterialRecommendation {
  purpose: string;
  suggestion: string;
  icon: typeof Film;
  covered: boolean;
  matchedAssets: string[];
}

export function BriefPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id: projectId } = useParams<{ id: string }>();
  const [isCompletingBrief, setIsCompletingBrief] = useState(false);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const {
    brief, updateBrief, displayStructure, displayMaterials,
    handleMaterialUpload, materialsState, handleGenerate,
    usedDemoMaterials, usedDemoStructure,
  } = useWorkspace();
  const { setActiveProjectId, updateProject, updateProjectStatus, activeProject } = useProject();

  useEffect(() => {
    if (projectId) setActiveProjectId(projectId);
  }, [projectId, setActiveProjectId]);

  const recommendations: MaterialRecommendation[] = useMemo(() => {
    // Only match against real uploaded materials. Matching against demo
    // fixtures would present example assets as the user's own "matched" assets.
    const realMaterials = usedDemoMaterials ? [] : displayMaterials;
    return displayStructure.slots.map((slot) => {
      const needs = slot.requiredAssetTypes;
      const matches = realMaterials.filter((material) =>
        material.usableForSlotIds.includes(slot.id) ||
        needs.includes(material.type) ||
        material.tags.some((tag) =>
          `${slot.role} ${slot.beat} ${slot.visualNeed}`
            .toLowerCase()
            .includes(tag.toLowerCase()),
        ),
      );
      const iconMap: Record<string, typeof Film> = {
        video: Film, image: Image, text: Type, audio: Music2,
      };
      return {
        purpose: cleanDisplayText(slot.role, { fallback: "素材片段" }),
        suggestion: cleanDisplayText(slot.visualNeed, { fallback: slot.beat }),
        icon: iconMap[needs[0]] ?? Film,
        covered: matches.length > 0,
        matchedAssets: matches.slice(0, 3).map((material) => material.label),
      };
    });
  }, [displayStructure, displayMaterials, usedDemoMaterials]);

  async function handleSubmit() {
    if (!projectId) return;
    setIsGeneratingPlan(true);
    setGenerationError(null);
    try {
      const result = await handleGenerate();
      updateProject(projectId, {
        brief,
        materials: displayMaterials,
        timeline: result.timeline,
        storyboard: result.storyboardDraft,
        materialDiagnosis: result.materialDiagnosis,
        executablePlan: result.executablePlan,
        knowledgeMatches: result.storyboardDraft?.knowledgeMatches ?? [],
      });
      updateProjectStatus(projectId, result.usedDemoFallback ? "brief" : "plan-ready");
      navigate(`/projects/${projectId}/plan`);
    } catch (error) {
      setGenerationError(
        error instanceof Error ? error.message : "创作方案生成失败",
      );
    } finally {
      setIsGeneratingPlan(false);
    }
  }

  async function handleCompleteBrief() {
    setIsCompletingBrief(true);
    setCompletionError(null);
    try {
      const result = await completeBrief({
        structure: displayStructure,
        brief,
        materials: displayMaterials,
      });
      const patch: Partial<ContentBrief> = {};
      for (const field of ["audience", "goal", "keyMessage", "sourceText"] as const) {
        if (!brief[field].trim() && result.brief[field].trim()) {
          patch[field] = result.brief[field];
        }
      }
      if (Object.keys(patch).length > 0) {
        updateBrief(patch);
      }
    } catch (error) {
      setCompletionError(error instanceof Error ? error.message : "AI 补全失败");
    } finally {
      setIsCompletingBrief(false);
    }
  }

  return (
    <div className="page page--brief">
      <header className="premium-hero premium-hero--compact">
        <h2 className="page-title">
          {t("brief.hero.title")}
          {activeProject?.name && (
            <span className="page-title-badge">{activeProject.name}</span>
          )}
        </h2>
      </header>

      <div className="brief-layout">
        <div className="brief-form-section">
          <section className="panel">
            <div className="panel-heading">
              <Target size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("brief.form.kicker")}</span>
                <h2>{t("brief.form.title")}</h2>
              </div>
              <button
                type="button"
                className="btn-secondary btn--sm"
                onClick={handleCompleteBrief}
                disabled={isCompletingBrief || !brief.title.trim()}
                data-testid="brief-ai-complete"
              >
                <Sparkles size={13} />
                {isCompletingBrief ? "补全中" : "AI 补全"}
              </button>
            </div>
            <div className="brief-body">
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-title">
                  <Sparkles size={12} />
                  {t("brief.field.title")}
                </label>
                <textarea id="brief-title" className="brief-input" rows={2}
                  value={brief.title}
                  onChange={(e) => updateBrief({ title: e.target.value })}
                  placeholder={t("brief.field.title.placeholder")} />
              </div>
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-audience">
                  <Users size={12} />
                  {t("brief.field.audience")}
                </label>
                <textarea id="brief-audience" className="brief-input" rows={2}
                  value={brief.audience}
                  onChange={(e) => updateBrief({ audience: e.target.value })}
                  placeholder={t("brief.field.audience.placeholder")} />
              </div>
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-goal">
                  <Flag size={12} />
                  {t("brief.field.goal")}
                </label>
                <textarea id="brief-goal" className="brief-input" rows={2}
                  value={brief.goal}
                  onChange={(e) => updateBrief({ goal: e.target.value })}
                  placeholder={t("brief.field.goal.placeholder")} />
              </div>
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-keymessage">
                  <Target size={12} />
                  {t("brief.field.keyMessage")}
                </label>
                <textarea id="brief-keymessage" className="brief-input" rows={2}
                  value={brief.keyMessage}
                  onChange={(e) => updateBrief({ keyMessage: e.target.value })}
                  placeholder={t("brief.field.keyMessage.placeholder")} />
              </div>
              <div className="brief-field">
                <label className="brief-field-label" htmlFor="brief-cta">
                  <FileText size={12} />
                  {t("brief.field.cta")}
                </label>
                <textarea id="brief-cta" className="brief-input" rows={2}
                  value={brief.sourceText}
                  onChange={(e) => updateBrief({ sourceText: e.target.value })}
                  placeholder={t("brief.field.cta.placeholder")} />
              </div>
              {completionError && (
                <p className="form-error" role="alert">
                  {completionError}
                </p>
              )}
            </div>
          </section>

          <MaterialPool
            materials={displayMaterials}
            constraints={brief.constraints}
            onMaterialUpload={handleMaterialUpload}
            uploadErrors={materialsState.errors}
            uploadStatus={materialsState.status}
            uploadError={materialsState.uploadError}
          />
        </div>

        <aside className="brief-checklist-section">
          <section className="panel">
            <div className="panel-heading">
              <FileText size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("brief.checklist.kicker")}</span>
                <h2>{t("brief.checklist.title")}</h2>
              </div>
            </div>
            <div className="panel-body panel-body--tight">
            {(usedDemoMaterials || usedDemoStructure) && (
              <p className="brief-checklist-demo-note" data-testid="brief-demo-note">
                <AlertTriangle size={13} />
                {usedDemoStructure ? t("brief.checklist.demoStructure") : t("brief.checklist.demo")}
              </p>
            )}
            <div className="brief-checklist">
              {recommendations.map((rec, i) => (
                <div
                  className={`brief-checklist-item ${rec.covered ? "brief-checklist-item--covered" : "brief-checklist-item--missing"}`}
                  key={i}
                >
                  <div className="brief-checklist-icon">
                    {rec.covered ? <Sparkles size={14} /> : <AlertTriangle size={14} />}
                  </div>
                  <div className="brief-checklist-content">
                    <strong>{rec.purpose}</strong>
                    <p>{rec.suggestion}</p>
                    {rec.matchedAssets.length > 0 && (
                      <p className="brief-checklist-assets">
                        已匹配：{rec.matchedAssets.join("、")}
                      </p>
                    )}
                  </div>
                  <span className="brief-checklist-status">
                    {rec.covered ? t("brief.checklist.covered") : t("brief.checklist.needed")}
                  </span>
                </div>
              ))}
            </div>
            </div>
          </section>
        </aside>
      </div>

      <div className="page-footer-actions">
        <button type="button" className="btn-secondary"
          onClick={() => navigate(`/projects/${projectId}/analyze`)}>
          {t("common.prev")}
        </button>
        <button type="button" className="btn-primary"
          onClick={handleSubmit} disabled={isGeneratingPlan} data-testid="brief-next">
          {isGeneratingPlan ? "生成中" : t("brief.submit")}
          <ArrowRight size={16} />
        </button>
      </div>
      {generationError && (
        <p className="form-error" role="alert">
          {generationError}
        </p>
      )}
    </div>
  );
}
