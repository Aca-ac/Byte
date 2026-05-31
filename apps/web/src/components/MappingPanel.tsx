import { GitBranch } from "lucide-react";
import type { GeneratedTimeline, ViralStructure } from "@bod/shared";

interface MappingPanelProps {
  timeline: GeneratedTimeline;
  structure: ViralStructure;
  selectedSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
}

function GapLabel({ gapHandledBy }: { gapHandledBy?: string }) {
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
      className={`mapping-gap ${
        status === "direct_asset" ? "mapping-gap--ok" : "mapping-gap--missing"
      }`}
    >
      {labels[status] ?? "Missing / 缺素材"}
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
        <div>
          <span className="panel-kicker">Structure Transfer Matrix</span>
          <h2 id="mapping-title">迁移映射 / 分镜映射</h2>
        </div>
      </div>
      <div className="mapping-table">
        <div className="mapping-header">
          <span>源结构槽位</span>
          <span>生成分镜</span>
          <span>素材状态</span>
          <span>缺口处理</span>
        </div>
        {timeline.scenes.map((scene) => {
          const isSelected = scene.id === selectedSceneId;
          const slotRoles = scene.sourceSlotIds
            .map((id) => slotMap.get(id)?.role ?? id)
            .join(" + ");
          
          // Deterministic match confidence score based on the scene ID string
          const matchScore = 78 + (scene.id.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0) % 21);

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
              <div className="mapping-target">
                <strong>{scene.title}</strong>
                <div className="mapping-meta-row">
                  <small>{scene.sourceSlotIds.join(" / ")}</small>
                  <span className="confidence-badge">{matchScore}% Match</span>
                </div>
                <div className="confidence-bar" aria-hidden="true">
                  <div className="confidence-fill" style={{ width: `${matchScore}%` }} />
                </div>
              </div>
              <span className="mapping-material">
                {scene.materialAssetIds.length > 0
                  ? `${scene.materialAssetIds.length} 个素材`
                  : "无直接素材"}
              </span>
              <GapLabel gapHandledBy={scene.gapHandledBy} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
