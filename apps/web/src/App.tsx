import { useMemo, useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Captions,
} from "lucide-react";
import {
  type GeneratedTimeline,
  type GenerationOptions,
  type MaterialAsset,
  type TemplateId,
  type ViralStructure,
} from "@bod/shared";
import {
  analyzeSample,
  generateTimeline,
  uploadFile,
  uploadFiles,
} from "./api/client";
import { getDemoByTemplate, getGapScenes } from "./utils/helpers";
import { LeftRail } from "./components/LeftRail";
import { StructurePanel } from "./components/StructurePanel";
import { GapPanel } from "./components/GapPanel";
import { TimelinePanel } from "./components/TimelinePanel";
import { MappingPanel } from "./components/MappingPanel";
import { MaterialPool } from "./components/MaterialPool";
import { InspectorShell } from "./components/InspectorShell";
import { LayoutShell } from "./components/LayoutShell";

import { versionOptions } from "./components/LeftRail";

export function App() {
  const [templateId, setTemplateId] = useState<TemplateId>("local-life-record");
  const [versionLabel, setVersionLabel] =
    useState<(typeof versionOptions)[number]>("稳态展示版");
  const [generatedTimeline, setGeneratedTimeline] =
    useState<GeneratedTimeline | null>(null);
  const [status, setStatus] = useState("使用内置 case，可直接演示完整迁移链路");

  // Upload/analysis overrides — null means use demo fallback
  const [activeStructure, setActiveStructure] = useState<ViralStructure | null>(null);
  const [activeMaterials, setActiveMaterials] = useState<MaterialAsset[] | null>(null);

  const activeDemo = useMemo(() => getDemoByTemplate(templateId), [templateId]);
  const displayStructure = activeStructure ?? activeDemo.structure;
  const displayMaterials = activeMaterials ?? activeDemo.materials;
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
        structure: displayStructure,
        brief: activeDemo.brief,
        materials: displayMaterials,
        options,
      });
      setGeneratedTimeline(response.timeline);
      setStatus("API 生成完成，结果已通过后端 schema 校验");
    } catch {
      setGeneratedTimeline(activeDemo.timeline);
      setStatus("API 暂不可用，已切换到本地 mock case 保障答辩展示");
    }
  }

  async function handleSampleUpload(file: File) {
    setStatus("正在上传样例视频...");
    try {
      const uploadResult = await uploadFile(file);
      setStatus("样例已上传，正在分析结构...");
      try {
        const structure = await analyzeSample({
          sampleName: file.name,
          templateId,
          uploadedFileName: uploadResult.storedAs,
        });
        setActiveStructure(structure);
        setStatus("样例结构已准备");
      } catch {
        setActiveStructure(null);
        setStatus("样例结构已准备（使用演示数据）");
      }
    } catch {
      setStatus("样例结构已准备（使用演示数据）");
    }
  }

  async function handleMaterialUpload(files: File[]) {
    setStatus("正在上传素材...");
    try {
      const result = await uploadFiles(files);
      if (result.assets.length > 0) {
        setActiveMaterials((prev) => {
          const base = prev ?? displayMaterials;
          return [...base, ...result.assets];
        });
        setStatus("素材池已更新");
      }
      if (result.errors && result.errors.length > 0 && result.assets.length === 0) {
        setStatus("素材池已更新（使用演示素材）");
      }
    } catch {
      setStatus("素材池已更新（使用演示素材）");
    }
  }

  function resetToDemo() {
    setActiveStructure(null);
    setActiveMaterials(null);
    setGeneratedTimeline(null);
  }

  const leftRail = (
    <LeftRail
      templateId={templateId}
      onTemplateChange={(id, name) => {
        setTemplateId(id);
        resetToDemo();
        setStatus(`已切换到「${name}」结构模板`);
      }}
      versionLabel={versionLabel}
      onVersionChange={setVersionLabel}
      onGenerate={handleGenerate}
      onSampleUpload={handleSampleUpload}
      status={status}
      brief={activeDemo.brief}
    />
  );

  const mainContent = (
    <>
      <header className="summary-band">
        <div>
          <p className="section-label">当前 case</p>
          <h2>{activeDemo.label}</h2>
          <p>{displayStructure.sampleSummary}</p>
        </div>
        <div className="score-strip" aria-label="workflow status">
          <span>
            <CheckCircle2 size={16} aria-hidden="true" />
            {displayStructure.slots.length} 个结构槽位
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
        <StructurePanel structure={displayStructure} />
        <GapPanel gapScenes={gapScenes} />
        <TimelinePanel timeline={activeTimeline} />
        <MappingPanel timeline={activeTimeline} />
        <MaterialPool
          materials={displayMaterials}
          constraints={activeDemo.brief.constraints}
          onMaterialUpload={handleMaterialUpload}
        />
        <InspectorShell />
      </div>
    </>
  );

  return <LayoutShell leftRail={leftRail} mainContent={mainContent} />;
}
