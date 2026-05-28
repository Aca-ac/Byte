import { GitBranch } from "lucide-react";
import type { GeneratedTimeline } from "@bod/shared";

interface MappingPanelProps {
  timeline: GeneratedTimeline;
}

export function MappingPanel({ timeline }: MappingPanelProps) {
  return (
    <section
      className="panel comparison-panel"
      aria-labelledby="mapping-title"
    >
      <div className="panel-heading">
        <GitBranch size={18} aria-hidden="true" />
        <h2 id="mapping-title">迁移映射</h2>
      </div>
      <div className="mapping-list">
        {timeline.scenes.map((scene) => (
          <div className="mapping-row" key={scene.id}>
            <span>{scene.sourceSlotIds.join(", ")}</span>
            <strong>{scene.title}</strong>
            <small>{scene.gapHandledBy ?? "direct_asset"}</small>
          </div>
        ))}
      </div>
    </section>
  );
}
