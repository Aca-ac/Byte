import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, Film, Pencil, Clock, Sparkles,
  GitBranch, RefreshCw, Check, Package,
} from "lucide-react";
import {
  findStructureExperienceCases,
  cleanDisplayText,
  type CreativeQuestion,
  type CreativeAnswer,
  type ContentBrief,
  type TimelineScene,
} from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useProject } from "../contexts/ProjectContext";
import { mapTimelineToCreationPlanViewModel } from "../utils/mappers";
import { MaterialThumb } from "../components/MaterialThumb";
import { TimelinePanel } from "../components/TimelinePanel";
import { StructureMappingDrawer } from "../components/StructureMappingDrawer";
import { CreativeQuestionModal } from "../components/CreativeQuestionModal";
import { useCreativeQuestions } from "../hooks/useCreativeQuestions";
import { fetchCreativeQuestions } from "../api/client";

// ── Fallback demo questions (when backend doesn't support yet) ──
function getFallbackQuestions(title: string): CreativeQuestion[] {
  return [
    {
      id: "q-style",
      question: "你希望这个视频的整体风格偏向哪种？",
      options: [
        { label: "轻松亲切，像朋友推荐", value: "friendly" },
        { label: "专业可信，像品牌官方", value: "professional" },
        { label: "高能节奏，像热门种草", value: "energetic" },
        { label: "情感共鸣，像故事叙述", value: "emotional" },
      ],
      allowCustom: true,
      reason: "风格会影响节奏、字幕和包装方式的选择",
    },
    {
      id: "q-focus",
      question: `在「${title || "你的内容"}」中，你最想突出的是什么？`,
      options: [
        { label: "核心卖点和功能", value: "feature" },
        { label: "使用效果和对比", value: "result" },
        { label: "用户真实体验", value: "experience" },
        { label: "价格和优惠信息", value: "price" },
      ],
      allowCustom: true,
      reason: "这决定了分镜的重心和素材的使用方式",
    },
    {
      id: "q-ending",
      question: "你希望观众看完后做什么？",
      options: [
        { label: "立即下单购买", value: "buy" },
        { label: "收藏/关注，后续了解", value: "save" },
        { label: "评论互动", value: "comment" },
        { label: "分享给朋友", value: "share" },
      ],
      allowCustom: true,
      reason: "结尾的行动引导会据此调整",
    },
  ];
}

function shouldAskFallbackQuestions(
  brief: Pick<ContentBrief, "audience" | "goal" | "keyMessage">,
  materialCount: number,
) {
  return (
    !brief.audience.trim() ||
    !brief.goal.trim() ||
    !brief.keyMessage.trim() ||
    materialCount === 0
  );
}

function answerDisplayValue(
  questions: CreativeQuestion[],
  answer: CreativeAnswer,
) {
  const question = questions.find((item) => item.id === answer.questionId);
  return (
    question?.options.find((option) => option.value === answer.value)?.label ??
    answer.value
  );
}

function buildBriefPatchFromAnswers(
  questions: CreativeQuestion[],
  answers: CreativeAnswer[],
  currentBrief: ContentBrief,
): Partial<ContentBrief> {
  const patch: Partial<ContentBrief> = {};
  let constraints = currentBrief.constraints.filter(
    (item) => !item.startsWith("风格偏好："),
  );

  for (const answer of answers) {
    const value = answerDisplayValue(questions, answer).trim();
    if (!value) continue;

    switch (answer.questionId) {
      case "q-audience":
        patch.audience = value;
        break;
      case "q-goal":
      case "q-ending":
        patch.goal = value;
        break;
      case "q-proof":
      case "q-focus":
        patch.keyMessage = value;
        break;
      case "q-style":
        constraints = [...constraints, `风格偏好：${value}`];
        patch.constraints = constraints;
        break;
    }
  }

  return patch;
}

type EditableSceneRoute = NonNullable<TimelineScene["gapHandledBy"]>;

const PLAN_ROUTE_OPTIONS: { value: EditableSceneRoute; label: string }[] = [
  { value: "direct_asset", label: "复用素材" },
  { value: "reuse", label: "素材复用" },
  { value: "reorder", label: "裁切/放大" },
  { value: "packaging", label: "字幕包装" },
  { value: "copywriting", label: "动态卡片" },
  { value: "aigc", label: "AI 生成镜头" },
];

function editableRouteFromScene(scene: TimelineScene | null): EditableSceneRoute {
  return scene?.gapHandledBy ?? "direct_asset";
}

export function PlanPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id: projectId } = useParams<{ id: string }>();
  const {
    activeTimeline, displayStructure, displayMaterials, brief, usedDemoFallback,
    storyboardDraft, materialDiagnosis, executablePlan, creativeRun,
    selectedScene, selectedSceneId, setSelectedSceneId,
    updateBrief, handleGenerate: regeneratePlanFromAnswers,
    updateScene, regenerateScene, regeneratingSceneId,
  } = useWorkspace();
  const { activeProject, setActiveProjectId, updateProject, updateProjectStatus } = useProject();
  const [showContent, setShowContent] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const cq = useCreativeQuestions();

  useEffect(() => {
    const timer = setTimeout(() => setShowContent(true), 80);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (projectId) setActiveProjectId(projectId);
  }, [projectId, setActiveProjectId]);

  // Ask targeted creative questions only when the staged API says the brief needs them.
  useEffect(() => {
    if (!cq.hasAnswered && !cq.isShowingQuestions && showContent) {
      let cancelled = false;
      const timer = setTimeout(() => {
        const title = activeProject?.name ?? brief.title ?? "";
        void fetchCreativeQuestions({ brief, materials: displayMaterials })
          .then((result) => {
            if (!cancelled && result.questions.length > 0) {
              cq.showQuestions(result.questions);
            }
          })
          .catch(() => {
            if (
              !cancelled &&
              shouldAskFallbackQuestions(brief, displayMaterials.length)
            ) {
              cq.showQuestions(getFallbackQuestions(title));
            }
          });
      }, 250);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
  }, [
    activeProject?.name,
    brief,
    cq.hasAnswered,
    cq.isShowingQuestions,
    cq.showQuestions,
    displayMaterials,
    showContent,
  ]);

  const plan = useMemo(
    () => mapTimelineToCreationPlanViewModel(activeTimeline, displayStructure),
    [activeTimeline, displayStructure],
  );

  const experienceMatches = useMemo(() => {
    const materialTypes = [...new Set(displayMaterials.map((m) => m.type))];
    return findStructureExperienceCases({
      templateId: displayStructure.templateId,
      contentTags: [
        brief.title,
        brief.goal,
        brief.keyMessage,
        brief.sourceText,
        ...displayMaterials.flatMap((m) => [
          m.label,
          m.description,
          ...m.tags,
        ]),
      ],
      goal: brief.goal,
      materialTypes,
      limit: 3,
    });
  }, [brief, displayMaterials, displayStructure.templateId]);

  // Editable fields for selected scene
  const [editSubtitle, setEditSubtitle] = useState("");
  const [editVisual, setEditVisual] = useState("");
  const [editPurpose, setEditPurpose] = useState("");
  const [editRoute, setEditRoute] =
    useState<EditableSceneRoute>("direct_asset");
  const [justSaved, setJustSaved] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);

  useEffect(() => {
    if (selectedScene) {
      setEditSubtitle(selectedScene.script);
      setEditVisual(selectedScene.visualDirection);
      setEditPurpose(selectedScene.title);
      setEditRoute(editableRouteFromScene(selectedScene));
      setJustSaved(false);
    }
  }, [selectedScene?.id]);

  function handleSave() {
    if (selectedScene) {
      updateScene(selectedScene.id, {
        script: editSubtitle,
        visualDirection: editVisual,
        title: editPurpose,
        gapHandledBy: editRoute,
      });
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2000);
    }
  }

  async function handleGenerate() {
    if (!projectId) return;
    setIsAdvancing(true);
    setPlanError(null);
    try {
      const generated =
        storyboardDraft && materialDiagnosis && executablePlan
          ? {
              timeline: activeTimeline,
              storyboardDraft,
              materialDiagnosis,
              executablePlan,
              creativeRun,
            }
          : await regeneratePlanFromAnswers();

      updateProject(projectId, {
        timeline: generated.timeline,
        storyboard: generated.storyboardDraft,
        materialDiagnosis: generated.materialDiagnosis,
        executablePlan: generated.executablePlan,
        creativeRun: generated.creativeRun,
        knowledgeMatches: generated.storyboardDraft?.knowledgeMatches ?? [],
      });
      updateProjectStatus(projectId, "plan-ready");
      navigate(`/projects/${projectId}/diagnosis`);
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : "创作方案生成失败");
    } finally {
      setIsAdvancing(false);
    }
  }

  function handleQuestionsComplete(answers: CreativeAnswer[]) {
    const patch = buildBriefPatchFromAnswers(cq.questions, answers, brief);
    if (Object.keys(patch).length > 0) {
      updateBrief(patch);
      void regeneratePlanFromAnswers(patch);
    }
    cq.completeQuestions(answers);
  }

  const sceneMaterials = selectedScene
    ? displayMaterials.filter((m) => selectedScene.materialAssetIds.includes(m.id))
    : [];

  return (
    <div className={`page page--plan page--premium ${showContent ? "is-visible" : ""}`}>
      <header className="premium-hero premium-hero--compact">
        <h2 className="page-title">{t("plan.hero.title")}</h2>
        {usedDemoFallback && (
          <span className="analysis-source-badge analysis-source-badge--fallback">
            当前方案含示例兜底数据
          </span>
        )}
        {creativeRun?.fallbackUsed && (
          <span
            className="analysis-source-badge analysis-source-badge--fallback"
            data-testid="creative-run-provenance"
          >
            AI fallback: {creativeRun.fallbackReason ?? "deterministic artifacts used"}
          </span>
        )}
      </header>

      {/* Creative Questions Modal */}
      {cq.isShowingQuestions && (
        <CreativeQuestionModal
          questions={cq.questions}
          onComplete={handleQuestionsComplete}
          onSkip={cq.skipQuestions}
        />
      )}

      <div className="plan-layout">
        {/* Left: Material pool + structure summary */}
        <aside className="plan-sidebar">
          <section className="panel">
            <div className="panel-heading">
              <Package size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("plan.materials.kicker")}</span>
                <h2>{t("plan.materials.title")}</h2>
              </div>
              <span className="panel-badge">{displayMaterials.length}</span>
            </div>
            <div className="plan-material-list">
              {displayMaterials.map((m) => (
                <div className="plan-material-item" key={m.id}>
                  <MaterialThumb asset={m} size={34} />
                  <span className="plan-material-label" title={m.label}>{m.label}</span>
                </div>
              ))}
              {displayMaterials.length === 0 && (
                <p className="plan-empty-hint">{t("plan.materials.empty")}</p>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <GitBranch size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("plan.structure.kicker")}</span>
                <h2>{t("plan.structure.title")}</h2>
              </div>
            </div>
            <div className="plan-structure-summary">
              {displayStructure.slots.map((slot, i) => (
                <div className="plan-structure-item" key={slot.id}>
                  <span className="plan-structure-index">{String(i + 1).padStart(2, "0")}</span>
                  <span className="plan-structure-role">
                    {cleanDisplayText(slot.role, { fallback: "片段" })}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section
            className="panel structure-experience-panel"
            data-testid="structure-experience-panel"
          >
            <div className="panel-heading">
              <Sparkles size={18} aria-hidden="true" />
              <div>
                <span className="panel-kicker">{t("plan.experience.kicker")}</span>
                <h2>{t("plan.experience.title")}</h2>
              </div>
            </div>
            <p className="plan-experience-note">{t("plan.experience.note")}</p>
            <div className="plan-experience-list">
              {experienceMatches.length === 0 && (
                <p className="plan-empty-hint">暂无高度匹配的创作经验，可参考左侧结构自由发挥。</p>
              )}
              {experienceMatches.map((match) => (
                <article className="plan-experience-card" key={match.case.id}>
                  <h3>{match.case.title}</h3>
                  <p>{match.case.hookType}</p>
                  <div className="plan-experience-meta">
                    {match.case.packaging.map((pkg) => (
                      <span key={pkg}>{pkg}</span>
                    ))}
                  </div>
                  <p className="plan-experience-pacing">{match.case.pacing}</p>
                  <div className="plan-experience-tip">
                    <strong>{t("plan.experience.gap")}</strong>
                    <span>{match.case.commonGaps.join("、")}</span>
                  </div>
                  <div className="plan-experience-tip">
                    <strong>{t("plan.experience.suggestion")}</strong>
                    <span>{match.case.suggestions.join("、")}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </aside>

        {/* Center: Scene cards + Timeline */}
        <div className="plan-center">
          <div className="plan-scene-list" data-testid="plan-scenes">
            {plan.scenes.map((scene) => {
              const isActive = selectedSceneId === scene.id;
              const isRegenerating = regeneratingSceneId === scene.id;
              return (
                <article
                  key={scene.id}
                  className={`plan-scene-card ${isActive ? "plan-scene-card--active" : ""}`}
                  onClick={() => setSelectedSceneId(scene.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedSceneId(scene.id);
                    }
                  }}
                  data-testid="plan-scene-card"
                >
                  <div className="plan-scene-header">
                    <span className="plan-scene-index">{String(scene.index).padStart(2, "0")}</span>
                    <span className="plan-scene-time">{scene.timeRange}</span>
                    <span className="plan-scene-route">{scene.generationRoute}</span>
                  </div>
                  <div className="plan-scene-body">
                    <h3 className="plan-scene-purpose">{scene.purpose}</h3>
                    <p className="plan-scene-visual">{scene.visualDescription}</p>
                    {scene.subtitle && (
                      <p className="plan-scene-subtitle">{scene.subtitle}</p>
                    )}
                  </div>
                  <div className="plan-scene-footer">
                    <span className="plan-scene-material">{scene.material}</span>
                    <span className="plan-scene-ref">{scene.referenceSource}</span>
                  </div>
                  {isRegenerating && (
                    <div className="plan-scene-regenerating">
                      <RefreshCw size={14} className="spin-icon" />
                      {t("plan.scene.regenerating")}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>

        {/* Right: Scene inspector */}
        <aside className="plan-inspector" data-testid="plan-inspector">
          {selectedScene ? (
            <section className="panel inspector-panel">
              <div className="panel-heading">
                <Pencil size={18} aria-hidden="true" />
                <div>
                  <span className="panel-kicker">{t("plan.inspector.kicker")}</span>
                  <h2>{t("plan.inspector.title")}</h2>
                </div>
              </div>
              <div className="inspector-body">
                <div className="inspector-scene-head">
                  <span className="inspector-scene-dur">
                    <Clock size={11} />
                    {selectedScene.durationSeconds}s
                  </span>
                  <h3>{selectedScene.title}</h3>
                </div>

                <div className="inspector-block">
                  <label className="inspector-block-title" htmlFor="plan-purpose">
                    {t("plan.inspector.purpose")}
                  </label>
                  <textarea
                    id="plan-purpose"
                    className="scene-edit-input"
                    rows={2}
                    value={editPurpose}
                    onChange={(e) => { setEditPurpose(e.target.value); setJustSaved(false); }}
                  />
                </div>

                <div className="inspector-block">
                  <label className="inspector-block-title" htmlFor="plan-subtitle">
                    <Pencil size={13} />
                    {t("plan.inspector.subtitle")}
                  </label>
                  <textarea
                    id="plan-subtitle"
                    className="scene-edit-input"
                    value={editSubtitle}
                    onChange={(e) => { setEditSubtitle(e.target.value); setJustSaved(false); }}
                  />
                </div>

                <div className="inspector-block">
                  <label className="inspector-block-title" htmlFor="plan-visual">
                    <Film size={13} />
                    {t("plan.inspector.visual")}
                  </label>
                  <textarea
                    id="plan-visual"
                    className="scene-edit-input"
                    value={editVisual}
                    onChange={(e) => { setEditVisual(e.target.value); setJustSaved(false); }}
                  />
                </div>

                <div className="inspector-block">
                  <label className="inspector-block-title" htmlFor="plan-route">
                    {t("plan.inspector.route")}
                  </label>
                  <select
                    id="plan-route"
                    className="plan-route-select"
                    data-testid="plan-route-select"
                    value={editRoute}
                    onChange={(e) => {
                      setEditRoute(e.target.value as EditableSceneRoute);
                      setJustSaved(false);
                    }}
                  >
                    {PLAN_ROUTE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <span className="plan-route-badge">
                    <Sparkles size={12} />
                    {plan.scenes.find((s) => s.id === selectedScene.id)?.generationRoute ?? "-"}
                  </span>
                </div>

                <div className="inspector-block">
                  <span className="inspector-block-title">
                    {t("plan.inspector.material")}
                  </span>
                  {sceneMaterials.length > 0 ? (
                    <div className="inspector-tags">
                      {sceneMaterials.map((m) => (
                        <span className="material-pill" key={m.id}>
                          <MaterialThumb asset={m} size={22} />
                          <span className="material-pill-label" title={m.label}>{m.label}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="inspector-muted">-</p>
                  )}
                </div>

                <div className="scene-actions">
                  <button
                    type="button"
                    className="btn-secondary scene-regen"
                    disabled={!!regeneratingSceneId}
                    onClick={() => regenerateScene(selectedScene.id)}
                  >
                    <RefreshCw size={14} className={regeneratingSceneId === selectedScene.id ? "spin" : ""} />
                    {t("plan.scene.redo")}
                  </button>
                  <button
                    type="button"
                    className="btn-primary scene-save"
                    onClick={handleSave}
                    data-testid="plan-save-scene"
                  >
                    {justSaved ? <Check size={14} /> : null}
                    {justSaved ? t("edit.scene.saved") : t("edit.scene.save")}
                  </button>
                </div>

                {/* View mapping button */}
                <button
                  type="button"
                  className="btn-secondary plan-mapping-btn"
                  onClick={() => setMappingOpen(true)}
                >
                  <GitBranch size={14} />
                  {t("plan.view.mapping")}
                </button>
              </div>
            </section>
          ) : (
            <section className="panel inspector-panel">
              <p className="inspector-empty">{t("inspector.empty")}</p>
            </section>
          )}
        </aside>
      </div>

      {/* Full-width timeline below the 3-column layout */}
      <div className="plan-timeline-full">
        <TimelinePanel
          timeline={activeTimeline}
          selectedSceneId={selectedSceneId}
          onSelectScene={setSelectedSceneId}
        />
      </div>

      {/* Footer */}
      <StructureMappingDrawer
        structure={displayStructure}
        timeline={activeTimeline}
        isOpen={mappingOpen}
        onClose={() => setMappingOpen(false)}
      />

      <div className="page-footer-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigate(`/projects/${projectId}/brief`)}
        >
          {t("common.prev")}
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={handleGenerate}
          disabled={isAdvancing}
          data-testid="plan-generate"
        >
          {isAdvancing ? "生成中" : t("plan.generate")}
          <ArrowRight size={16} />
        </button>
      </div>
      {planError && (
        <p className="form-error" role="alert">
          {planError}
        </p>
      )}
    </div>
  );
}
