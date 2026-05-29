import { Film } from "lucide-react";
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
}: {
  scene: TimelineScene;
  isSelected: boolean;
  onSelect: () => void;
  index: number;
}) {
  const endSeconds = scene.startSeconds + scene.durationSeconds;
  return (
    <article
      className={`timeline-scene ${isSelected ? "timeline-scene--selected" : ""}`}
      key={scene.id}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="scene-header">
        <div>
          <span className="scene-index">SC{String(index + 1).padStart(2, "0")}</span>
          <div className="scene-time">
            {formatSeconds(scene.startSeconds)}-{formatSeconds(endSeconds)} · {formatSeconds(scene.durationSeconds)}
          </div>
        </div>
        <GapBadge gapHandledBy={scene.gapHandledBy} />
      </div>
      <div className="scene-thumb" aria-hidden="true">
        <span>{scene.sourceSlotIds[0]?.replace(/^slot-/, "") ?? "scene"}</span>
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
        <span>{formatSeconds(timeline.totalDurationSeconds / 2)}</span>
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
          />
        ))}
      </div>
    </section>
  );
}
