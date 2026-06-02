import { Layers3, ArrowDown, Sparkles } from "lucide-react";
import type { ViralStructure, TimelineScene } from "@bod/shared";
import { formatSeconds } from "../utils/helpers";

interface StructurePanelProps {
  structure: ViralStructure;
  selectedScene?: TimelineScene | null;
}

export function StructurePanel({ structure, selectedScene }: StructurePanelProps) {
  const activeSlotIds = selectedScene?.sourceSlotIds ?? [];
  const totalSlotDuration = structure.slots.reduce((acc, s) => acc + s.targetDurationSeconds, 0);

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
        <span className="panel-badge">{structure.slots.length} slots</span>
      </div>
      <div className="slot-list">
        {structure.slots.map((slot, index) => {
          const isActive = activeSlotIds.includes(slot.id);
          const slotPct = totalSlotDuration > 0 ? (slot.targetDurationSeconds / totalSlotDuration) * 100 : 0;

          return (
            <div key={slot.id} className="slot-connector-wrap">
              {index > 0 && (
                <div className="slot-connector" aria-hidden="true">
                  <ArrowDown size={11} />
                </div>
              )}
              <article 
                className={`slot-row ${isActive ? "slot-row--active" : ""}`}
                data-active={isActive ? "true" : undefined}
              >
                <div className="slot-node-glow" aria-hidden="true" />
                <span className="slot-index">
                  {String(index + 1).padStart(2, "0")}
                  {isActive && <Sparkles size={8} className="slot-sparkle-icon" />}
                </span>
                <div className="slot-content">
                  <h3>{slot.role}</h3>
                  <p>{slot.beat}</p>
                  
                  {/* Visual Duration Gauge */}
                  <div className="slot-duration-gauge" aria-hidden="true">
                    <div className="slot-duration-fill" style={{ width: `${slotPct}%` }} />
                  </div>

                  <div className="slot-meta">
                    <span className="slot-duration">{formatSeconds(slot.targetDurationSeconds)}</span>
                    <span className="slot-visual">{slot.visualNeed}</span>
                  </div>
                </div>
              </article>
            </div>
          );
        })}
      </div>
    </section>
  );
}
