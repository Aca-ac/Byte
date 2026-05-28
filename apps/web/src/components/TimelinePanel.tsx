import { Film } from "lucide-react";
import type { GeneratedTimeline } from "@bod/shared";
import { formatSeconds } from "../utils/helpers";

interface TimelinePanelProps {
  timeline: GeneratedTimeline;
}

export function TimelinePanel({ timeline }: TimelinePanelProps) {
  return (
    <section
      className="panel wide-panel"
      aria-labelledby="timeline-title"
    >
      <div className="panel-heading">
        <Film size={18} aria-hidden="true" />
        <h2 id="timeline-title">时间线草案</h2>
      </div>
      <div className="timeline-track">
        {timeline.scenes.map((scene) => (
          <article className="timeline-scene" key={scene.id}>
            <div className="scene-time">
              {formatSeconds(scene.startSeconds)} /{" "}
              {formatSeconds(scene.durationSeconds)}
            </div>
            <h3>{scene.title}</h3>
            <p>{scene.script}</p>
            <small>{scene.packaging.join(" / ")}</small>
          </article>
        ))}
      </div>
    </section>
  );
}
