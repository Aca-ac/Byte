import { useRef } from "react";
import {
  Play,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  structureTemplates,
  type ContentBrief,
  type TemplateId,
} from "@bod/shared";

export const versionOptions = ["稳态展示版", "高节奏版", "高共鸣版"] as const;

interface LeftRailProps {
  templateId: TemplateId;
  onTemplateChange: (templateId: TemplateId, templateName: string) => void;
  versionLabel: (typeof versionOptions)[number];
  onVersionChange: (version: (typeof versionOptions)[number]) => void;
  onGenerate: () => void;
  onSampleUpload: (file: File) => void;
  status: string;
  brief: Pick<ContentBrief, "title" | "keyMessage">;
}

export function LeftRail({
  templateId,
  onTemplateChange,
  versionLabel,
  onVersionChange,
  onGenerate,
  onSampleUpload,
  status,
  brief,
}: LeftRailProps) {
  const sampleInputRef = useRef<HTMLInputElement>(null);

  function handleSampleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onSampleUpload(file);
    }
  }

  return (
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
          <input
            ref={sampleInputRef}
            id="sample-upload"
            type="file"
            accept="video/*"
            onChange={handleSampleChange}
          />
        </div>
        <span className="hint">
          上传样例视频后自动分析结构，失败时使用演示数据。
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
              onClick={() => onTemplateChange(template.id, template.name)}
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
          defaultValue={`${brief.title}\n${brief.keyMessage}`}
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
              onClick={() => onVersionChange(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <button
        className="primary-action"
        type="button"
        onClick={onGenerate}
      >
        <Play size={18} aria-hidden="true" />
        生成时间线
      </button>
      <p className="status-line">{status}</p>
    </section>
  );
}
