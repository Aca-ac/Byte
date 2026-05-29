import { Layers3 } from "lucide-react";
import type { ViralStructure } from "@bod/shared";
import { formatSeconds } from "../utils/helpers";

interface StructurePanelProps {
  structure: ViralStructure;
}

export function StructurePanel({ structure }: StructurePanelProps) {
  return (
    <section
      className="panel structure-panel"
      aria-labelledby="structure-title"
    >
      <div className="panel-heading">
        <Layers3 size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">Sample Structure</span>
          <h2 id="structure-title">样例结构</h2>
        </div>
      </div>
      <div className="slot-list">
        {structure.slots.map((slot, index) => (
          <article className="slot-row" key={slot.id}>
            <span className="slot-index">
              {String(index + 1).padStart(2, "0")}
            </span>
            <div>
              <h3>{slot.role}</h3>
              <p>{slot.beat}</p>
              <small>
                {formatSeconds(slot.targetDurationSeconds)} ·{" "}
                {slot.visualNeed}
              </small>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
