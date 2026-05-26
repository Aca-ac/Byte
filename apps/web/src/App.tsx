import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Captions,
  CheckCircle2,
  Film,
  GitBranch,
  Layers3,
  Play,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  demoCases,
  structureTemplates,
  type GeneratedTimeline,
  type GenerationOptions,
  type MaterialAsset,
  type TemplateId,
} from "@bod/shared";
import { generateTimeline } from "./api/client";

const versionOptions = ["稳态展示版", "高节奏版", "高共鸣版"] as const;

function getDemoByTemplate(templateId: TemplateId) {
  return (
    demoCases.find(
      (demoCase) => demoCase.structure.templateId === templateId,
    ) ?? demoCases[0]
  );
}

function getGapScenes(timeline: GeneratedTimeline) {
  return timeline.scenes.filter(
    (scene) => scene.gapHandledBy && scene.gapHandledBy !== "direct_asset",
  );
}

function formatSeconds(seconds: number) {
  return `${Math.round(seconds)}s`;
}

function MaterialPill({ asset }: { asset: MaterialAsset }) {
  return (
    <span className="material-pill">
      {asset.type.toUpperCase()} · {asset.label}
    </span>
  );
}

export function App() {
  const [templateId, setTemplateId] = useState<TemplateId>("local-life-record");
  const [versionLabel, setVersionLabel] =
    useState<(typeof versionOptions)[number]>("稳态展示版");
  const [generatedTimeline, setGeneratedTimeline] =
    useState<GeneratedTimeline | null>(null);
  const [status, setStatus] = useState("使用内置 case，可直接演示完整迁移链路");

  const activeDemo = useMemo(() => getDemoByTemplate(templateId), [templateId]);
  const activeTimeline = generatedTimeline ?? activeDemo.timeline;
  const gapScenes = useMemo(
    () => getGapScenes(activeTimeline),
    [activeTimeline],
  );
  const options: GenerationOptions = {
    pacing: versionLabel === "高节奏版" ? "fast" : "balanced",
    subtitleDensity: versionLabel === "高共鸣版" ? "low" : "medium",
    versionLabel,
  };

  async function handleGenerate() {
    setStatus("正在请求 API 生成迁移时间线...");
    try {
      const response = await generateTimeline({
        structure: activeDemo.structure,
        brief: activeDemo.brief,
        materials: activeDemo.materials,
        options,
      });
      setGeneratedTimeline(response.timeline);
      setStatus("API 生成完成，结果已通过后端 schema 校验");
    } catch {
      setGeneratedTimeline(activeDemo.timeline);
      setStatus("API 暂不可用，已切换到本地 mock case 保障答辩展示");
    }
  }

  return (
    <main className="app-shell">
      <section className="workspace-rail">
        <div className="brand-row">
          <div className="brand-mark">
            <Sparkles size={20} aria-hidden="true" />
          </div>
          <div>
            <h1>爆款结构迁移引擎</h1>
            <p>样例拆解、素材补全、时间线重组的 H5 工作台</p>
          </div>
        </div>

        <div className="control-group">
          <label htmlFor="sample-upload">样例视频</label>
          <div className="upload-box">
            <Upload size={18} aria-hidden="true" />
            <input id="sample-upload" type="file" accept="video/*" />
          </div>
          <span className="hint">
            当前脚手架保留上传入口，MVP 使用结构化 mock 与 API provider 双通道。
          </span>
        </div>

        <div className="control-group">
          <span className="label-text">内容模板</span>
          <div className="template-list">
            {structureTemplates.map((template) => (
              <button
                className="template-button"
                key={template.id}
                type="button"
                aria-pressed={template.id === templateId}
                onClick={() => {
                  setTemplateId(template.id);
                  setGeneratedTimeline(null);
                  setStatus(`已切换到「${template.name}」结构模板`);
                }}
              >
                <span>{template.name}</span>
                <small>{template.description}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <label htmlFor="brief-input">新内容主题</label>
          <textarea
            id="brief-input"
            defaultValue={`${activeDemo.brief.title}\n${activeDemo.brief.keyMessage}`}
            rows={5}
          />
        </div>

        <div className="control-group">
          <span className="label-text">生成策略</span>
          <div className="segmented">
            {versionOptions.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === versionLabel}
                onClick={() => setVersionLabel(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <button
          className="primary-action"
          type="button"
          onClick={handleGenerate}
        >
          <Play size={18} aria-hidden="true" />
          生成时间线
        </button>
        <p className="status-line">{status}</p>
      </section>

      <section className="workspace-main">
        <header className="summary-band">
          <div>
            <p className="section-label">当前 case</p>
            <h2>{activeDemo.label}</h2>
            <p>{activeDemo.structure.sampleSummary}</p>
          </div>
          <div className="score-strip" aria-label="workflow status">
            <span>
              <CheckCircle2 size={16} aria-hidden="true" />
              {activeDemo.structure.slots.length} 个结构槽位
            </span>
            <span>
              <AlertTriangle size={16} aria-hidden="true" />
              {gapScenes.length} 个素材缺口
            </span>
            <span>
              <Captions size={16} aria-hidden="true" />
              {activeTimeline.packagingSummary.length} 类包装
            </span>
          </div>
        </header>

        <div className="dashboard-grid">
          <section
            className="panel structure-panel"
            aria-labelledby="structure-title"
          >
            <div className="panel-heading">
              <Layers3 size={18} aria-hidden="true" />
              <h2 id="structure-title">样例结构</h2>
            </div>
            <div className="slot-list">
              {activeDemo.structure.slots.map((slot, index) => (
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

          <section className="panel" aria-labelledby="gap-title">
            <div className="panel-heading">
              <AlertTriangle size={18} aria-hidden="true" />
              <h2 id="gap-title">素材缺口</h2>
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

          <section
            className="panel wide-panel"
            aria-labelledby="timeline-title"
          >
            <div className="panel-heading">
              <Film size={18} aria-hidden="true" />
              <h2 id="timeline-title">时间线草案</h2>
            </div>
            <div className="timeline-track">
              {activeTimeline.scenes.map((scene) => (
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

          <section
            className="panel comparison-panel"
            aria-labelledby="mapping-title"
          >
            <div className="panel-heading">
              <GitBranch size={18} aria-hidden="true" />
              <h2 id="mapping-title">迁移映射</h2>
            </div>
            <div className="mapping-list">
              {activeTimeline.scenes.map((scene) => (
                <div className="mapping-row" key={scene.id}>
                  <span>{scene.sourceSlotIds.join(", ")}</span>
                  <strong>{scene.title}</strong>
                  <small>{scene.gapHandledBy ?? "direct_asset"}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel" aria-labelledby="materials-title">
            <div className="panel-heading">
              <Boxes size={18} aria-hidden="true" />
              <h2 id="materials-title">新素材</h2>
            </div>
            <div className="materials-list">
              {activeDemo.materials.map((asset) => (
                <MaterialPill asset={asset} key={asset.id} />
              ))}
            </div>
            <p className="hint">{activeDemo.brief.constraints.join(" / ")}</p>
          </section>
        </div>
      </section>
    </main>
  );
}
