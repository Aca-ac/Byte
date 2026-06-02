import { useEffect, useState } from "react";
import {
  Pencil,
  Mic,
  Image as ImageIcon,
  Boxes,
  GitMerge,
  RefreshCw,
  Check,
  SlidersHorizontal,
} from "lucide-react";
import type { TimelineScene, MaterialAsset } from "@bod/shared";
import type { Adjustments } from "../api/client";
import { useTranslation } from "../contexts/I18nContext";

interface InspectorShellProps {
  selectedScene: TimelineScene | null;
  materials: MaterialAsset[];
  onAdjust: (adjustments: Adjustments) => Promise<void>;
  isAdjusting: boolean;
  onUpdateScene?: (sceneId: string, patch: Partial<TimelineScene>) => void;
  onRegenerate?: (sceneId: string) => Promise<void>;
  regeneratingSceneId?: string | null;
}

const voiceTones = ["warm", "calm", "lively"] as const;

export function InspectorShell({
  selectedScene,
  materials,
  onAdjust,
  isAdjusting,
  onUpdateScene,
  onRegenerate,
  regeneratingSceneId,
}: InspectorShellProps) {
  const { t } = useTranslation();

  const [pacing, setPacing] = useState<"slow" | "balanced" | "fast">(
    "balanced",
  );
  const [packagingStyle, setPackagingStyle] = useState("标准");
  const [endingExpression, setEndingExpression] = useState("自然收尾");

  // Per-scene editable drafts
  const [subtitle, setSubtitle] = useState("");
  const [voiceover, setVoiceover] = useState("");
  const [visual, setVisual] = useState("");
  const [voiceTone, setVoiceTone] = useState<(typeof voiceTones)[number]>(
    "warm",
  );
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (selectedScene) {
      setSubtitle(selectedScene.script);
      setVoiceover(selectedScene.script);
      setVisual(selectedScene.visualDirection);
      setJustSaved(false);
    }
  }, [selectedScene?.id]);

  const gapLabels: Record<string, string> = {
    direct_asset: t("gap.direct"),
    reorder: t("gap.reorder"),
    copywriting: t("gap.copywriting"),
    packaging: t("gap.packaging"),
    aigc: t("gap.aigc"),
    reuse: t("gap.reuse"),
  };

  const voiceLabels: Record<string, string> = {
    warm: t("edit.voice.warm"),
    calm: t("edit.voice.calm"),
    lively: t("edit.voice.lively"),
  };

  const sceneMaterials = selectedScene
    ? materials.filter((m) => selectedScene.materialAssetIds.includes(m.id))
    : [];

  const isRegenerating =
    !!selectedScene && regeneratingSceneId === selectedScene.id;

  function handleSave() {
    if (selectedScene && onUpdateScene) {
      onUpdateScene(selectedScene.id, {
        script: subtitle,
        visualDirection: visual,
      });
      setJustSaved(true);
    }
  }

  return (
    <section className="panel inspector-panel" aria-labelledby="inspector-title">
      <div className="panel-heading">
        <Pencil size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">{t("panel.inspector.kicker")}</span>
          <h2 id="inspector-title">{t("panel.inspector.title")}</h2>
        </div>
      </div>

      <div className="inspector-body">
        {!selectedScene ? (
          <p className="inspector-empty">{t("inspector.empty")}</p>
        ) : (
          <>
            <div className="inspector-scene-head">
              <span className="inspector-scene-dur">
                {selectedScene.durationSeconds}s
              </span>
              <h3>{selectedScene.title}</h3>
            </div>

            <div className="inspector-block">
              <label className="inspector-block-title" htmlFor="edit-subtitle">
                <Pencil size={13} aria-hidden="true" />
                {t("edit.scene.subtitle")}
              </label>
              <textarea
                id="edit-subtitle"
                className="scene-edit-input"
                value={subtitle}
                onChange={(e) => {
                  setSubtitle(e.target.value);
                  setVoiceover(e.target.value);
                  setJustSaved(false);
                }}
              />
              <span className="inspector-hint">
                {t("edit.scene.subtitle.hint")}
              </span>
            </div>

            <div className="inspector-block">
              <label className="inspector-block-title" htmlFor="edit-voiceover">
                <Mic size={13} aria-hidden="true" />
                {t("edit.scene.voiceover")}
              </label>
              <textarea
                id="edit-voiceover"
                className="scene-edit-input"
                value={voiceover}
                onChange={(e) => {
                  setVoiceover(e.target.value);
                  setSubtitle(e.target.value);
                  setJustSaved(false);
                }}
              />
              <div className="voice-tone-row">
                <span className="voice-tone-label">
                  {t("edit.scene.voice.tone")}
                </span>
                <div className="segmented segmented--sm">
                  {voiceTones.map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      aria-pressed={voiceTone === tone}
                      onClick={() => setVoiceTone(tone)}
                    >
                      {voiceLabels[tone]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="inspector-block">
              <label className="inspector-block-title" htmlFor="edit-visual">
                <ImageIcon size={13} aria-hidden="true" />
                {t("edit.scene.visual")}
              </label>
              <textarea
                id="edit-visual"
                className="scene-edit-input"
                value={visual}
                onChange={(e) => {
                  setVisual(e.target.value);
                  setJustSaved(false);
                }}
              />
            </div>

            <div className="scene-actions">
              <button
                type="button"
                className="btn-secondary scene-regen"
                disabled={isRegenerating}
                onClick={() => onRegenerate?.(selectedScene.id)}
              >
                <RefreshCw
                  size={14}
                  className={isRegenerating ? "spin" : ""}
                  aria-hidden="true"
                />
                {isRegenerating
                  ? t("edit.scene.regenerating")
                  : t("edit.scene.regenerate")}
              </button>
              <button
                type="button"
                className="btn-primary scene-save"
                onClick={handleSave}
              >
                {justSaved ? (
                  <Check size={14} aria-hidden="true" />
                ) : null}
                {justSaved ? t("edit.scene.saved") : t("edit.scene.save")}
              </button>
            </div>

            <div className="inspector-block">
              <div className="inspector-block-title">
                <Boxes size={13} aria-hidden="true" />
                {t("inspector.section.material")}
              </div>
              {sceneMaterials.length > 0 ? (
                <div className="inspector-tags">
                  {sceneMaterials.map((m) => (
                    <span className="material-pill" key={m.id}>
                      <span className="material-pill-type">
                        {m.type.toUpperCase()}
                      </span>
                      {m.label}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="inspector-muted">—</p>
              )}
            </div>

            <div className="inspector-block">
              <div className="inspector-block-title">
                <GitMerge size={13} aria-hidden="true" />
                {t("inspector.section.gap")}
              </div>
              <span className="gap-chip">
                {selectedScene.gapHandledBy
                  ? gapLabels[selectedScene.gapHandledBy] ??
                    selectedScene.gapHandledBy
                  : t("gap.direct")}
              </span>
            </div>
          </>
        )}

        <div className="inspector-adjust">
          <div className="inspector-block-title">
            <SlidersHorizontal size={13} aria-hidden="true" />
            {t("inspector.adjust.title")}
          </div>
          <span className="inspector-hint">{t("edit.adjust.hint")}</span>

          <div className="adjust-group">
            <label className="adjust-label">{t("inspector.adjust.pacing")}</label>
            <div className="segmented">
              <button
                type="button"
                aria-pressed={pacing === "balanced"}
                onClick={() => setPacing("balanced")}
              >
                {t("inspector.pacing.balanced")}
              </button>
              <button
                type="button"
                aria-pressed={pacing === "fast"}
                onClick={() => setPacing("fast")}
              >
                {t("inspector.pacing.fast")}
              </button>
            </div>
          </div>

          <div className="adjust-group">
            <label className="adjust-label">
              {t("inspector.adjust.packaging")}
            </label>
            <div className="segmented">
              <button
                type="button"
                aria-pressed={packagingStyle === "标准"}
                onClick={() => setPackagingStyle("标准")}
              >
                {t("inspector.packaging.standard")}
              </button>
              <button
                type="button"
                aria-pressed={packagingStyle === "强节奏"}
                onClick={() => setPackagingStyle("强节奏")}
              >
                {t("inspector.packaging.strong")}
              </button>
            </div>
          </div>

          <div className="adjust-group">
            <label className="adjust-label">
              {t("inspector.adjust.ending")}
            </label>
            <div className="segmented">
              <button
                type="button"
                aria-pressed={endingExpression === "自然收尾"}
                onClick={() => setEndingExpression("自然收尾")}
              >
                {t("inspector.ending.natural")}
              </button>
              <button
                type="button"
                aria-pressed={endingExpression === "行动号召"}
                onClick={() => setEndingExpression("行动号召")}
              >
                {t("inspector.ending.cta")}
              </button>
            </div>
          </div>

          <button
            type="button"
            className="btn-primary adjust-apply"
            disabled={isAdjusting}
            onClick={() =>
              onAdjust({ pacing, packagingStyle, endingExpression })
            }
          >
            {isAdjusting
              ? t("inspector.adjust.applying")
              : t("inspector.adjust.apply")}
          </button>
        </div>
      </div>
    </section>
  );
}
