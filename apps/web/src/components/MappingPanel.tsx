import { GitBranch } from "lucide-react";
import type { GeneratedTimeline, ViralStructure } from "@bod/shared";

interface MappingPanelProps {
  timeline: GeneratedTimeline;
  structure: ViralStructure;
  selectedSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
}

function GapLabel({ gapHandledBy }: { gapHandledBy?: string }) {
  if (!gapHandledBy || gapHandledBy === "direct_asset") {
    return <span className="mapping-gap mapping-gap--ok">直接匹配</span>;
  }
  const labels: Record<string, string> = {
    reorder: "需补拍",
    copywriting: "文案补充",
    packaging: "包装建议",
    aigc: "AI 生成",
    reuse: "素材复用",
  };
  return (
    <span className="mapping-gap mapping-gap--missing">
      {labels[gapHandledBy] ?? "缺素材"}
    </span>
  );
}

export function MappingPanel({
  timeline,
  structure,
  selectedSceneId,
  onSelectScene,
}: MappingPanelProps) {
  const slotMap = new Map(structure.slots.map((s) => [s.id, s]));

  return (
    <section
      className="panel comparison-panel"
      aria-labelledby="mapping-title"
    >
      <div className="panel-heading">
        <GitBranch size={18} aria-hidden="true" />
        <h2 id="mapping-title">迁移映射</h2>
      </div>
      <div className="mapping-table">
        <div className="mapping-header">
          <span>源结构槽位</span>
          <span>生成分镜</span>
          <span>素材状态</span>
        </div>
        {timeline.scenes.map((scene) => {
          const isSelected = scene.id === selectedSceneId;
          const slotRoles = scene.sourceSlotIds
            .map((id) => slotMap.get(id)?.role ?? id)
            .join(" + ");
          return (
            <div
              className={`mapping-row ${isSelected ? "mapping-row--selected" : ""}`}
              key={scene.id}
              onClick={() => onSelectScene(scene.id)}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectScene(scene.id);
                }
              }}
            >
              <span className="mapping-source">{slotRoles}</span>
              <strong className="mapping-target">{scene.title}</strong>
              <GapLabel gapHandledBy={scene.gapHandledBy} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
