import { useState } from "react";
import { Eye, SlidersHorizontal } from "lucide-react";
import type { MaterialAsset, TimelineScene, ViralStructure } from "@bod/shared";
import { formatSeconds } from "../utils/helpers";
import type { Adjustments } from "../api/client";

interface InspectorShellProps {
  selectedScene: TimelineScene | null;
  structure: ViralStructure;
  materials: MaterialAsset[];
  onAdjust?: (adjustments: Adjustments) => void;
  isAdjusting?: boolean;
}

const packagingOptions = ["标准", "强节奏", "情绪渲染", "悬念驱动"] as const;
const endingOptions = ["自然收尾", "行动号召", "悬念留白", "情绪升华"] as const;

export function InspectorShell({
  selectedScene,
  structure,
  materials,
  onAdjust,
  isAdjusting,
}: InspectorShellProps) {
  const [pacing, setPacing] = useState<"slow" | "balanced" | "fast">("balanced");
  const [packagingStyle, setPackagingStyle] = useState<string>("标准");
  const [endingExpression, setEndingExpression] = useState<string>("自然收尾");

  if (!selectedScene) {
    return (
      <section className="panel inspector-panel" aria-labelledby="inspector-title">
        <div className="panel-heading">
          <Eye size={18} aria-hidden="true" />
          <div>
            <span className="panel-kicker">Inspector</span>
            <h2 id="inspector-title">属性检查器 / 场景检查器</h2>
          </div>
        </div>
        <p className="empty-note">选择一个分镜查看详情。</p>
      </section>
    );
  }

  const slotMap = new Map(structure.slots.map((s) => [s.id, s]));
  const sourceSlots = selectedScene.sourceSlotIds
    .map((id) => slotMap.get(id))
    .filter(Boolean);
  const materialMap = new Map(materials.map((asset) => [asset.id, asset]));
  const sceneAssets = selectedScene.materialAssetIds.map((id) => ({
    id,
    asset: materialMap.get(id),
  }));

  const gapLabels: Record<string, string> = {
    direct_asset: "Direct / 直接匹配",
    reorder: "Missing / 需补拍",
    copywriting: "Copywriting / 文案补充",
    packaging: "Packaging / 包装建议",
    aigc: "AIGC / AI 生成",
    reuse: "Reuse / 素材复用",
  };
  const gapStatus = selectedScene.gapHandledBy ?? "direct_asset";

  function handleAdjust() {
    onAdjust?.({
      pacing,
      packagingStyle,
      endingExpression,
    });
  }

  return (
    <section className="panel inspector-panel" aria-labelledby="inspector-title">
      <div className="panel-heading">
        <Eye size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">Inspector</span>
          <h2 id="inspector-title">属性检查器 / 场景检查器</h2>
        </div>
      </div>

      <div className="inspector-content">
        <div className="inspector-scene-id">
          <span>{selectedScene.id}</span>
          <strong>
            {formatSeconds(selectedScene.startSeconds)}-{formatSeconds(selectedScene.startSeconds + selectedScene.durationSeconds)}
          </strong>
        </div>

        {/* High-Fidelity Video Preview Player */}
        <div className="inspector-preview-player" aria-label="分镜画面预览">
          <div className="preview-canvas">
            <div className="preview-watermark">Scene Preview</div>
            <p className="preview-text-overlay">{selectedScene.visualDirection}</p>
            <div className="preview-timecode">
              {formatSeconds(selectedScene.startSeconds)} / {formatSeconds(selectedScene.startSeconds + selectedScene.durationSeconds)}
            </div>
          </div>
          <div className="preview-controls" aria-hidden="true">
            <button type="button" className="preview-play-btn" aria-label="播放预览" />
            <div className="preview-timeline-track">
              <div className="preview-timeline-fill" />
              <div className="preview-timeline-thumb" />
            </div>
            <div className="preview-volume-icon" />
          </div>
        </div>

        {/* Audio Spectrometer Pacing Meter */}
        <div className="inspector-spectrometer" aria-hidden="true">
          <span className="spectrometer-label">Audio Spectrum / 声音脉冲</span>
          <div className="spectrometer-bars">
            <span style={{ height: "40%" }} />
            <span style={{ height: "70%" }} />
            <span style={{ height: "90%" }} />
            <span style={{ height: "55%" }} />
            <span style={{ height: "25%" }} />
            <span style={{ height: "65%" }} />
            <span style={{ height: "80%" }} />
            <span style={{ height: "35%" }} />
            <span style={{ height: "45%" }} />
            <span style={{ height: "75%" }} />
            <span style={{ height: "60%" }} />
            <span style={{ height: "50%" }} />
          </div>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">分镜</span>
          <strong>{selectedScene.title}</strong>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">时间</span>
          <span>
            {formatSeconds(selectedScene.startSeconds)} 开始，持续 {formatSeconds(selectedScene.durationSeconds)}
          </span>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">脚本</span>
          <p>{selectedScene.script}</p>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">视觉方向</span>
          <p>{selectedScene.visualDirection}</p>
        </div>

        {sourceSlots.length > 0 && (
          <div className="inspector-field">
            <span className="inspector-label">对应源槽位</span>
            <div className="inspector-slots">
              {sourceSlots.map((slot) => (
                <span key={slot!.id} className="inspector-slot-tag">
                  {slot!.role}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="inspector-field">
          <span className="inspector-label">缺口处理</span>
          <span className={gapStatus !== "direct_asset" ? "inspector-gap" : "inspector-ok"}>
            {gapLabels[gapStatus] ?? "Missing / 缺素材"}
          </span>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">素材资产</span>
          <div className="inspector-assets">
            {sceneAssets.length > 0 ? (
              sceneAssets.map(({ id, asset }) => (
                <span key={id} className="inspector-asset">
                  <strong>{asset?.label ?? id}</strong>
                  <small>{asset?.type.toUpperCase() ?? "ASSET"}</small>
                </span>
              ))
            ) : (
              <span className="empty-note">当前分镜无直接素材绑定。</span>
            )}
          </div>
        </div>

        {selectedScene.packaging.length > 0 && (
          <div className="inspector-field">
            <span className="inspector-label">包装标签</span>
            <div className="inspector-tags">
              {selectedScene.packaging.map((tag) => (
                <span key={tag} className="inspector-tag">{tag}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      {onAdjust && (
        <div className="adjust-controls">
          <div className="adjust-heading">
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>调整参数</span>
          </div>

          {/* Tactile AI Transfer Coefficient Range Slider */}
          <div className="adjust-field">
            <div className="slider-label-row">
              <span className="inspector-label">AI 迁移系数 (Fidelity)</span>
              <span className="slider-value">85%</span>
            </div>
            <div className="tactile-slider-track" aria-hidden="true">
              <div className="tactile-slider-fill" style={{ width: "85%" }} />
              <div className="tactile-slider-thumb" style={{ left: "85%" }} />
            </div>
          </div>

          <div className="adjust-field">
            <span className="inspector-label">节奏</span>
            <div className="adjust-options">
              {(["slow", "balanced", "fast"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className="adjust-chip"
                  aria-pressed={pacing === v}
                  onClick={() => setPacing(v)}
                >
                  {v === "slow" ? "慢节奏" : v === "fast" ? "快节奏" : "平衡"}
                </button>
              ))}
            </div>
          </div>

          <div className="adjust-field">
            <span className="inspector-label">包装风格</span>
            <div className="adjust-options">
              {packagingOptions.map((v) => (
                <button
                  key={v}
                  type="button"
                  className="adjust-chip"
                  aria-pressed={packagingStyle === v}
                  onClick={() => setPackagingStyle(v)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="adjust-field">
            <span className="inspector-label">结尾表达</span>
            <div className="adjust-options">
              {endingOptions.map((v) => (
                <button
                  key={v}
                  type="button"
                  className="adjust-chip"
                  aria-pressed={endingExpression === v}
                  onClick={() => setEndingExpression(v)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <button
            className="adjust-action"
            type="button"
            onClick={handleAdjust}
            disabled={isAdjusting}
          >
            {isAdjusting ? "调整中..." : "应用调整"}
          </button>
        </div>
      )}
    </section>
  );
}
