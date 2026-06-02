import { AlertTriangle, AlertCircle, CheckCircle2 } from "lucide-react";
import type { TimelineScene } from "@bod/shared";

const gapLabels: Record<string, { label: string; severity: "ok" | "warn" | "error" }> = {
  direct_asset: { label: "直接匹配", severity: "ok" },
  reorder: { label: "需补拍", severity: "error" },
  copywriting: { label: "文案补充", severity: "warn" },
  packaging: { label: "包装建议", severity: "warn" },
  aigc: { label: "AI 生成", severity: "warn" },
  reuse: { label: "素材复用", severity: "ok" },
};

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
        {gapScenes.length > 0 && (
          <span className="panel-badge panel-badge--warn">{gapScenes.length} gaps</span>
        )}
      </div>
      <div className="gap-list">
        {gapScenes.map((scene) => {
          const info = gapLabels[scene.gapHandledBy ?? ""] ?? { label: "缺素材", severity: "error" };
          return (
            <article className={`gap-row gap-row--${info.severity}`} key={scene.id}>
              <div className="gap-row-status-ring" aria-hidden="true">
                <span className="gap-row-status-dot" />
              </div>
              <div className="gap-row-icon" aria-hidden="true">
                {info.severity === "error" ? <AlertCircle size={14} /> : <AlertTriangle size={14} />}
              </div>
              <div className="gap-row-content">
                <strong>{scene.title}</strong>
                <p>{scene.visualDirection}</p>
                <div className="gap-strategy-tag">
                  <span className="strategy-label">{info.label}</span>
                  <span className="strategy-code">{scene.gapHandledBy}</span>
                </div>
              </div>
            </article>
          );
        })}
        {gapScenes.length === 0 ? (
          <div className="gap-empty">
            <CheckCircle2 size={20} aria-hidden="true" />
            <p className="empty-note">当前素材已覆盖主要槽位。</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
