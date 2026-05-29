import { useRef } from "react";
import {
  Play,
  Sparkles,
  UploadCloud,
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
          <p>AI 创作控制台 · 结构拆解、素材缺口、分镜重组</p>
        </div>
      </div>

      <div className="control-group">
        <div className="control-heading">
          <span className="label-text">样例输入</span>
          <span>Ingest</span>
        </div>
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
        <div className="control-heading">
          <span className="label-text">内容模板</span>
          <span>Template</span>
        </div>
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
        <div className="control-heading">
          <span className="label-text">创作 Brief</span>
          <span>Brief</span>
        </div>
        <label htmlFor="brief-input">新内容主题</label>
        <textarea
          id="brief-input"
          defaultValue={`${brief.title}\n${brief.keyMessage}`}
          rows={5}
        />
      </div>

      <div className="control-group">
        <div className="control-heading">
          <span className="label-text">版本策略</span>
          <span>Version</span>
        </div>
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
      <div className="status-line" role="status">
        <UploadCloud size={16} aria-hidden="true" />
        <span>{status}</span>
      </div>
    </section>
  );
}
