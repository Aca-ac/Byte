import { Film, Clock, Play } from "lucide-react";
import type { TimelineScene, GeneratedTimeline } from "@bod/shared";
import { formatSeconds } from "../utils/helpers";

interface TimelinePanelProps {
  timeline: GeneratedTimeline;
  selectedSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
}

function GapBadge({ gapHandledBy }: { gapHandledBy?: string }) {
  const labels: Record<string, string> = {
    direct_asset: "Direct / 直接匹配",
    reorder: "Missing / 需补拍",
    copywriting: "Copywriting / 文案补充",
    packaging: "Packaging / 包装建议",
    aigc: "AIGC / AI 生成",
    reuse: "Reuse / 素材复用",
  };
  const status = gapHandledBy ?? "direct_asset";
  return (
    <span
      className={`gap-badge gap-badge--${status === "direct_asset" ? "ok" : "warning"}`}
      aria-label={status === "direct_asset" ? "素材状态" : "素材缺口"}
    >
      {labels[status] ?? "Missing / 缺素材"}
    </span>
  );
}

function SceneCard({
  scene,
  isSelected,
  onSelect,
  index,
  totalDuration,
}: {
  scene: TimelineScene;
  isSelected: boolean;
  onSelect: () => void;
  index: number;
  totalDuration: number;
}) {
  const endSeconds = scene.startSeconds + scene.durationSeconds;
  const progressPct = totalDuration > 0 ? (endSeconds / totalDuration) * 100 : 0;
  const gapStatus = scene.gapHandledBy ?? "direct_asset";

  // Deterministic waveform bar heights based on the scene title length
  const waveHeights = [20, 50, 35, 75, 90, 60, 45, 80, 55, 70, 30, 65, 40, 85, 25];

  return (
    <article
      className={`timeline-scene ${isSelected ? "timeline-scene--selected" : ""}`}
      key={scene.id}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      data-gap={gapStatus !== "direct_asset" ? "true" : undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="scene-progress" style={{ width: `${progressPct}%` }} aria-hidden="true" />
      
      {/* 35mm Film sprocket holes at the top */}
      <div className="scene-sprockets scene-sprockets--top" aria-hidden="true">
        <span /><span /><span /><span /><span /><span /><span /><span />
      </div>

      <div className="scene-header">
        <div>
          <span className="scene-index">SC{String(index + 1).padStart(2, "0")}</span>
          <div className="scene-time">
            <Clock size={10} aria-hidden="true" />
            {formatSeconds(scene.startSeconds)}-{formatSeconds(endSeconds)} · {formatSeconds(scene.durationSeconds)}
          </div>
        </div>
        <GapBadge gapHandledBy={scene.gapHandledBy} />
      </div>

      <div className="scene-thumb" aria-hidden="true">
        <span>{scene.sourceSlotIds[0]?.replace(/^slot-/, "") ?? "scene"}</span>
        
        {/* Play overlay icon on hover */}
        <div className="scene-play-overlay">
          <Play size={14} fill="currentColor" />
        </div>

        {/* Audio waveform visualization */}
        <div className="scene-waveform">
          {waveHeights.map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>

      <h3>{scene.title}</h3>
      <p className="scene-direction">{scene.visualDirection}</p>
      <p className="scene-script">{scene.script}</p>
      
      <div className="scene-meta">
        {scene.sourceSlotIds.length > 0 && (
          <span className="slot-badge">
            {scene.sourceSlotIds.join(", ")}
          </span>
        )}
        {scene.packaging.length > 0 && (
          <div className="scene-packaging" aria-label="包装标签">
            {scene.packaging.map((tag) => (
              <small key={tag}>{tag}</small>
            ))}
          </div>
        )}
      </div>

      {/* 35mm Film sprocket holes at the bottom */}
      <div className="scene-sprockets scene-sprockets--bottom" aria-hidden="true">
        <span /><span /><span /><span /><span /><span /><span /><span />
      </div>
    </article>
  );
}

export function TimelinePanel({
  timeline,
  selectedSceneId,
  onSelectScene,
}: TimelinePanelProps) {
  return (
    <section
      className="panel wide-panel"
      aria-labelledby="timeline-title"
    >
      <div className="panel-heading">
        <Film size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">Timeline Draft</span>
          <h2 id="timeline-title">时间线草案</h2>
        </div>
        <span className="panel-badge">{timeline.scenes.length} 个分镜 · {formatSeconds(timeline.totalDurationSeconds)}</span>
      </div>
      <div className="timeline-ruler" aria-hidden="true">
        <span>00:00</span>
        <span className="timeline-ruler-center">{formatSeconds(timeline.totalDurationSeconds / 2)}</span>
        <span>{formatSeconds(timeline.totalDurationSeconds)}</span>
      </div>
      <div className="timeline-track">
        {timeline.scenes.map((scene, index) => (
          <SceneCard
            key={scene.id}
            scene={scene}
            isSelected={scene.id === selectedSceneId}
            onSelect={() => onSelectScene(scene.id)}
            index={index}
            totalDuration={timeline.totalDurationSeconds}
          />
        ))}
      </div>
    </section>
  );
}
