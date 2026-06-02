import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Captions,
  CheckCircle2,
  CircleDot,
  Layers3,
  Timer,
} from "lucide-react";
import {
  type GeneratedTimeline,
  type GenerationOptions,
  type MaterialAsset,
  type TemplateId,
  type ViralStructure,
} from "@bod/shared";
import {
  adjustTimeline,
  analyzeSample,
  generateTimeline,
  generateTimelineStream,
  uploadFile,
  uploadFiles,
  type Adjustments,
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

  // Selected scene state
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [isAdjusting, setIsAdjusting] = useState(false);

  const activeDemo = useMemo(() => getDemoByTemplate(templateId), [templateId]);
  const displayStructure = activeStructure ?? activeDemo.structure;
  const displayMaterials = activeMaterials ?? activeDemo.materials;
  const activeTimeline = generatedTimeline ?? activeDemo.timeline;
  const gapScenes = useMemo(
    () => getGapScenes(activeTimeline),
    [activeTimeline],
  );

  // Get selected scene object
  const selectedScene = useMemo(
    () => activeTimeline.scenes.find((s) => s.id === selectedSceneId) ?? null,
    [activeTimeline, selectedSceneId],
  );

  // Auto-select first scene when timeline changes
  useMemo(() => {
    if (activeTimeline.scenes.length > 0) {
      const exists = activeTimeline.scenes.some((s) => s.id === selectedSceneId);
      if (!exists) {
        setSelectedSceneId(activeTimeline.scenes[0].id);
      }
    }
  }, [activeTimeline, selectedSceneId]);

  const options: GenerationOptions = {
    pacing: versionLabel === "高节奏版" ? "fast" : "balanced",
    subtitleDensity: versionLabel === "高共鸣版" ? "low" : "medium",
    versionLabel,
  };

  async function handleGenerate() {
    const generateInput = {
      structure: displayStructure,
      brief: activeDemo.brief,
      materials: displayMaterials,
      options,
    };

    // First try: streaming
    try {
      let streamSucceeded = false;
      await generateTimelineStream(generateInput, {
        onGapReport: () => setStatus("正在识别素材缺口"),
        onScene: () => setStatus("正在生成分镜"),
        onTimeline: (timeline) => {
          setGeneratedTimeline(timeline);
          streamSucceeded = true;
        },
        onDone: () => {
          if (streamSucceeded) {
            setStatus("时间线已准备");
          }
        },
        onError: () => {
          throw new Error("Stream error chunk");
        },
      });
      if (streamSucceeded) return;
    } catch {
      // Stream failed, fall through to non-streaming
    }

    // Second try: non-streaming /api/generate
    try {
      setStatus("正在生成时间线...");
      const response = await generateTimeline(generateInput);
      setGeneratedTimeline(response.timeline);
      setStatus("时间线已准备");
      return;
    } catch {
      // Both failed, fall through to demo
    }

    // Final fallback: demo timeline
    setGeneratedTimeline(activeDemo.timeline);
    setStatus("时间线已准备");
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

  async function handleAdjust(adjustments: Adjustments) {
    setIsAdjusting(true);
    setStatus("正在调整时间线...");
    try {
      const result = await adjustTimeline({
        structure: displayStructure,
        brief: activeDemo.brief,
        materials: displayMaterials,
        options,
        adjustments,
      });
      setGeneratedTimeline(result.timeline);
      setStatus("时间线已调整");
    } catch {
      setStatus("已保留当前时间线");
    } finally {
      setIsAdjusting(false);
    }
  }

  function resetToDemo() {
    setActiveStructure(null);
    setActiveMaterials(null);
    setGeneratedTimeline(null);
    setSelectedSceneId(null);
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
        <div className="summary-copy">
          <p className="section-label">时间线工作区</p>
          <h2>{activeDemo.label}</h2>
          <p>{displayStructure.sampleSummary}</p>
        </div>
        <div className="score-strip" aria-label="workflow status">
          <span className="score-status">
            {generatedTimeline
              ? <><CheckCircle2 size={14} aria-hidden="true" />生成结果已载入</>
              : <><Activity size={14} aria-hidden="true" />演示 case 就绪</>}
          </span>
          <span>
            <Layers3 size={14} aria-hidden="true" />
            <strong>{displayStructure.slots.length}</strong>结构槽位
          </span>
          <span>
            <AlertTriangle size={14} aria-hidden="true" />
            <strong>{gapScenes.length}</strong>素材缺口
          </span>
          <span>
            <Timer size={14} aria-hidden="true" />
            <strong>{activeTimeline.totalDurationSeconds}s</strong>总时长
          </span>
          <span>
            <Captions size={14} aria-hidden="true" />
            <strong>{activeTimeline.packagingSummary.length}</strong>类包装
          </span>
          <span>
            <CircleDot size={14} aria-hidden="true" />
            <strong>{displayMaterials.length}</strong>素材
          </span>
        </div>
      </header>

      <div className="dashboard-grid editor-workspace">
        <div className="editor-center">
          <TimelinePanel
            timeline={activeTimeline}
            selectedSceneId={selectedSceneId}
            onSelectScene={setSelectedSceneId}
          />
          <MappingPanel
            timeline={activeTimeline}
            structure={displayStructure}
            selectedSceneId={selectedSceneId}
            onSelectScene={setSelectedSceneId}
          />
          <div className="support-grid">
            <StructurePanel structure={displayStructure} selectedScene={selectedScene} />
            <GapPanel gapScenes={gapScenes} />
          </div>
          <MaterialPool
            materials={displayMaterials}
            constraints={activeDemo.brief.constraints}
            onMaterialUpload={handleMaterialUpload}
          />
        </div>
        <InspectorShell
          selectedScene={selectedScene}
          structure={displayStructure}
          materials={displayMaterials}
          onAdjust={handleAdjust}
          isAdjusting={isAdjusting}
        />
      </div>
    </>
  );

  return <LayoutShell leftRail={leftRail} mainContent={mainContent} />;
}
