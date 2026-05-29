import { AlertTriangle } from "lucide-react";
import type { TimelineScene } from "@bod/shared";

interface GapPanelProps {
  gapScenes: TimelineScene[];
}

export function GapPanel({ gapScenes }: GapPanelProps) {
  return (
    <section className="panel" aria-labelledby="gap-title">
      <div className="panel-heading">
        <AlertTriangle size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">Gap Report</span>
          <h2 id="gap-title">素材缺口</h2>
        </div>
      </div>
      <div className="gap-list">
        {gapScenes.map((scene) => (
          <article className="gap-row" key={scene.id}>
            <strong>{scene.title}</strong>
            <p>{scene.visualDirection}</p>
            <span>{scene.gapHandledBy}</span>
          </article>
        ))}
        {gapScenes.length === 0 ? (
          <p className="empty-note">当前素材已覆盖主要槽位。</p>
        ) : null}
      </div>
    </section>
  );
}
