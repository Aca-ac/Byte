import { Eye } from "lucide-react";
import type { TimelineScene, ViralStructure } from "@bod/shared";
import { formatSeconds } from "../utils/helpers";

interface InspectorShellProps {
  selectedScene: TimelineScene | null;
  structure: ViralStructure;
}

export function InspectorShell({ selectedScene, structure }: InspectorShellProps) {
  if (!selectedScene) {
    return (
      <section className="panel inspector-panel" aria-labelledby="inspector-title">
        <div className="panel-heading">
          <Eye size={18} aria-hidden="true" />
          <h2 id="inspector-title">场景检查器</h2>
        </div>
        <p className="empty-note">选择一个分镜查看详情。</p>
      </section>
    );
  }

  const slotMap = new Map(structure.slots.map((s) => [s.id, s]));
  const sourceSlots = selectedScene.sourceSlotIds
    .map((id) => slotMap.get(id))
    .filter(Boolean);

  const gapLabels: Record<string, string> = {
    reorder: "需补拍",
    copywriting: "文案补充",
    packaging: "包装建议",
    aigc: "AI 生成",
    reuse: "素材复用",
  };

  return (
    <section className="panel inspector-panel" aria-labelledby="inspector-title">
      <div className="panel-heading">
        <Eye size={18} aria-hidden="true" />
        <h2 id="inspector-title">场景检查器</h2>
      </div>

      <div className="inspector-content">
        <div className="inspector-field">
          <span className="inspector-label">分镜</span>
          <strong>{selectedScene.title}</strong>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">时间</span>
          <span>
            {formatSeconds(selectedScene.startSeconds)} 开始，持续 {formatSeconds(selectedScene.durationSeconds)}
          </span>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">脚本</span>
          <p>{selectedScene.script}</p>
        </div>

        <div className="inspector-field">
          <span className="inspector-label">视觉方向</span>
          <p>{selectedScene.visualDirection}</p>
        </div>

        {sourceSlots.length > 0 && (
          <div className="inspector-field">
            <span className="inspector-label">对应源槽位</span>
            <div className="inspector-slots">
              {sourceSlots.map((slot) => (
                <span key={slot!.id} className="inspector-slot-tag">
                  {slot!.role}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="inspector-field">
          <span className="inspector-label">素材状态</span>
          <span className={selectedScene.gapHandledBy && selectedScene.gapHandledBy !== "direct_asset" ? "inspector-gap" : "inspector-ok"}>
            {selectedScene.gapHandledBy && selectedScene.gapHandledBy !== "direct_asset"
              ? gapLabels[selectedScene.gapHandledBy] ?? "缺素材"
              : "已匹配"}
          </span>
        </div>

        {selectedScene.packaging.length > 0 && (
          <div className="inspector-field">
            <span className="inspector-label">包装标签</span>
            <div className="inspector-tags">
              {selectedScene.packaging.map((tag) => (
                <span key={tag} className="inspector-tag">{tag}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
