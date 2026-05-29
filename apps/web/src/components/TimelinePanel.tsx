import { Film } from "lucide-react";
import type { TimelineScene, GeneratedTimeline } from "@bod/shared";
import { formatSeconds } from "../utils/helpers";

interface TimelinePanelProps {
  timeline: GeneratedTimeline;
  selectedSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
}

function GapBadge({ gapHandledBy }: { gapHandledBy?: string }) {
  if (!gapHandledBy || gapHandledBy === "direct_asset") return null;
  const labels: Record<string, string> = {
    reorder: "需补拍",
    copywriting: "文案补充",
    packaging: "包装建议",
    aigc: "AI 生成",
    reuse: "素材复用",
  };
  return (
    <span className="gap-badge" aria-label="素材缺口">
      {labels[gapHandledBy] ?? "缺素材"}
    </span>
  );
}

function SceneCard({
  scene,
  isSelected,
  onSelect,
}: {
  scene: TimelineScene;
  isSelected: boolean;
  onSelect: () => void;
}) {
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
        <div className="scene-time">
          {formatSeconds(scene.startSeconds)} / {formatSeconds(scene.durationSeconds)}
        </div>
        <GapBadge gapHandledBy={scene.gapHandledBy} />
      </div>
      <h3>{scene.title}</h3>
      <p className="scene-script">{scene.script}</p>
      <div className="scene-meta">
        {scene.sourceSlotIds.length > 0 && (
          <span className="slot-badge">
            {scene.sourceSlotIds.join(", ")}
          </span>
        )}
        {scene.packaging.length > 0 && (
          <small className="scene-packaging">{scene.packaging.join(" / ")}</small>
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
        <h2 id="timeline-title">时间线草案</h2>
        <span className="panel-badge">{timeline.scenes.length} 个分镜</span>
      </div>
      <div className="timeline-track">
        {timeline.scenes.map((scene) => (
          <SceneCard
            key={scene.id}
            scene={scene}
            isSelected={scene.id === selectedSceneId}
            onSelect={() => onSelectScene(scene.id)}
          />
        ))}
      </div>
    </section>
  );
}
