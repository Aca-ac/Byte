import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  type ContentBrief,
  type CreativeRun,
  type ExecutablePlan,
  type GeneratedTimeline,
  type GenerationOptions,
  type MaterialAsset,
  type MaterialDiagnosis,
  type StoryboardDraft,
  type TemplateId,
  type TimelineScene,
  type ViralStructure,
} from "@bod/shared";
import {
  adjustTimeline,
  analyzeMaterials,
  analyzeSample,
  regenerateCreativeScene,
  runCreativePipeline,
  uploadFile,
  uploadFiles,
  type Adjustments,
  type UploadError,
} from "../api/client";
import { getDemoByTemplate, getGapScenes } from "../utils/helpers";
import { useTranslation } from "./I18nContext";
import { useProject } from "./ProjectContext";

// ── Upload state types ──────────────────────────────────────────

export type SampleStatus =
  | "idle"
  | "uploading"
  | "analyzing"
  | "analyzed"
  | "failed"
  | "fallback-demo";

export type MaterialStatus =
  | "idle"
  | "uploading"
  | "uploaded"
  | "partial-failed"
  | "failed";

export interface MaterialsState {
  status: MaterialStatus;
  errors: { filename: string; error: string }[];
  uploadError?: string;
}

type WorkspaceStatusKey =
  | "status.idle"
  | "status.generating.scene"
  | "status.generating.timeline"
  | "status.timeline.ready"
  | "status.error"
  | "sample.status.uploading"
  | "sample.status.analyzing"
  | "sample.status.analyzed"
  | "sample.status.failed"
  | "sample.status.fallback"
  | "material.status.uploading"
  | "material.status.uploaded"
  | "material.status.partial"
  | "material.status.failed";

export const versionOptions = ["稳态展示版", "高节奏版", "高共鸣版"] as const;
export type VersionLabel = (typeof versionOptions)[number];
export const versionOptionLabelKeys: Record<
  VersionLabel,
  "version.stable" | "version.fast" | "version.resonance"
> = {
  稳态展示版: "version.stable",
  高节奏版: "version.fast",
  高共鸣版: "version.resonance",
};

export interface CreativeGenerationResult {
  timeline: GeneratedTimeline;
  storyboardDraft: StoryboardDraft | null;
  materialDiagnosis: MaterialDiagnosis | null;
  executablePlan: ExecutablePlan | null;
  creativeRun: CreativeRun | null;
  usedDemoFallback: boolean;
}

interface WorkspaceContextValue {
  // selections
  templateId: TemplateId;
  versionLabel: VersionLabel;
  status: string;
  isAdjusting: boolean;
  regeneratingSceneId: string | null;
  selectedSceneId: string | null;

  // upload states
  sampleStatus: SampleStatus;
  sampleError: string | null;
  sampleProgress: number;
  currentSampleName: string | null;
  materialsState: MaterialsState;

  // derived data
  brief: ContentBrief;
  displayStructure: ViralStructure;
  displayMaterials: MaterialAsset[];
  activeTimeline: GeneratedTimeline;
  storyboardDraft: StoryboardDraft | null;
  materialDiagnosis: MaterialDiagnosis | null;
  executablePlan: ExecutablePlan | null;
  creativeRun: CreativeRun | null;
  gapScenes: TimelineScene[];
  selectedScene: TimelineScene | null;
  isAnalyzed: boolean;
  isGenerated: boolean;
  usedDemoFallback: boolean;
  usedDemoStructure: boolean;
  usedDemoMaterials: boolean;
  analysisSourceLabel: string | null;

  // actions
  setTemplateId: (id: TemplateId) => void;
  setVersionLabel: (label: VersionLabel) => void;
  setSelectedSceneId: (id: string | null) => void;
  updateBrief: (patch: Partial<ContentBrief>) => void;
  handleGenerate: (
    briefPatch?: Partial<ContentBrief>,
  ) => Promise<CreativeGenerationResult>;
  handleSampleUpload: (file: File) => Promise<void>;
  handleMaterialUpload: (files: File[]) => Promise<void>;
  handleAdjust: (adjustments: Adjustments) => Promise<void>;
  updateScene: (sceneId: string, patch: Partial<TimelineScene>) => void;
  regenerateScene: (sceneId: string) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(
  undefined,
);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { activeProject } = useProject();
  const [templateId, setTemplateIdState] =
    useState<TemplateId>("local-life-record");
  const [versionLabel, setVersionLabel] = useState<VersionLabel>("稳态展示版");
  const [generatedTimeline, setGeneratedTimeline] =
    useState<GeneratedTimeline | null>(null);
  const [storyboardDraft, setStoryboardDraft] =
    useState<StoryboardDraft | null>(null);
  const [materialDiagnosis, setMaterialDiagnosis] =
    useState<MaterialDiagnosis | null>(null);
  const [executablePlan, setExecutablePlan] = useState<ExecutablePlan | null>(
    null,
  );
  const [creativeRun, setCreativeRun] = useState<CreativeRun | null>(null);
  const [statusKey, setStatusKey] = useState<WorkspaceStatusKey>("status.idle");

  const [activeStructure, setActiveStructure] = useState<ViralStructure | null>(
    null,
  );
  const [activeMaterials, setActiveMaterials] = useState<
    MaterialAsset[] | null
  >(null);

  // Upload state tracking
  const [sampleStatus, setSampleStatus] = useState<SampleStatus>("idle");
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [sampleProgress, setSampleProgress] = useState(0);
  const [currentSampleName, setCurrentSampleName] = useState<string | null>(
    null,
  );
  const [materialsState, setMaterialsState] = useState<MaterialsState>({
    status: "idle",
    errors: [],
  });

  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [regeneratingSceneId, setRegeneratingSceneId] = useState<string | null>(
    null,
  );
  const [userBrief, setUserBrief] = useState<ContentBrief>(
    () => getDemoByTemplate("local-life-record").brief,
  );
  const [briefDirty, setBriefDirty] = useState(false);
  const [usedDemoFallback, setUsedDemoFallback] = useState(false);

  const activeDemo = useMemo(() => getDemoByTemplate(templateId), [templateId]);
  const displayStructure = activeStructure ?? activeDemo.structure;
  const displayMaterials = activeMaterials ?? activeDemo.materials;
  const activeTimeline = generatedTimeline ?? activeDemo.timeline;
  const status = t(statusKey);
  const gapScenes = useMemo(
    () => getGapScenes(activeTimeline),
    [activeTimeline],
  );

  const selectedScene = useMemo(() => {
    const found =
      activeTimeline.scenes.find((s) => s.id === selectedSceneId) ?? null;
    if (found) return found;
    return activeTimeline.scenes[0] ?? null;
  }, [activeTimeline, selectedSceneId]);

  const options: GenerationOptions = {
    pacing: versionLabel === "高节奏版" ? "fast" : "balanced",
    subtitleDensity: versionLabel === "高共鸣版" ? "low" : "medium",
    versionLabel,
  };

  function resetToDemo() {
    setActiveStructure(null);
    setActiveMaterials(null);
    setGeneratedTimeline(null);
    setStoryboardDraft(null);
    setMaterialDiagnosis(null);
    setExecutablePlan(null);
    setCreativeRun(null);
    setSelectedSceneId(null);
    setSampleStatus("idle");
    setSampleError(null);
    setSampleProgress(0);
    setCurrentSampleName(null);
    setMaterialsState({ status: "idle", errors: [] });
    setUsedDemoFallback(false);
  }

  function updateBrief(patch: Partial<ContentBrief>) {
    setUserBrief((prev) => ({ ...prev, ...patch }));
    setBriefDirty(true);
  }

  function setTemplateId(id: TemplateId) {
    setTemplateIdState(id);
    resetToDemo();
    if (!briefDirty) {
      setUserBrief(getDemoByTemplate(id).brief);
    } else {
      setUserBrief((prev) => ({ ...prev, templateId: id }));
    }
    setStatusKey("status.idle");
  }

  useEffect(() => {
    if (!activeProject) return;

    setTemplateIdState(activeProject.templateId);
    setActiveStructure(activeProject.structure);
    setActiveMaterials(activeProject.materials);
    setGeneratedTimeline(activeProject.timeline);
    setStoryboardDraft(activeProject.storyboard ?? null);
    setMaterialDiagnosis(activeProject.materialDiagnosis ?? null);
    setExecutablePlan(activeProject.executablePlan ?? null);
    setCreativeRun(activeProject.creativeRun ?? null);
    setSelectedSceneId(null);
    setSampleError(null);
    setSampleProgress(activeProject.structure ? 100 : 0);
    setCurrentSampleName(activeProject.referenceVideo?.fileName ?? null);

    if (activeProject.brief) {
      setUserBrief(activeProject.brief);
      setBriefDirty(true);
    } else {
      setUserBrief(getDemoByTemplate(activeProject.templateId).brief);
      setBriefDirty(false);
    }

    setSampleStatus(activeProject.structure ? "analyzed" : "idle");
    setMaterialsState({
      status: activeProject.materials.length > 0 ? "uploaded" : "idle",
      errors: [],
    });
    setStatusKey(
      activeProject.structure ? "sample.status.analyzed" : "status.idle",
    );
  }, [activeProject?.id, activeProject?.updatedAt, activeProject]);

  async function handleGenerate(
    briefPatch: Partial<ContentBrief> = {},
  ): Promise<CreativeGenerationResult> {
    const effectiveBrief =
      Object.keys(briefPatch).length > 0
        ? { ...userBrief, ...briefPatch }
        : userBrief;
    const generateInput = {
      structure: displayStructure,
      brief: effectiveBrief,
      materials: displayMaterials,
      options,
    };

    try {
      setStatusKey("status.generating.scene");
      const provisionalScenes: import("@bod/shared").TimelineScene[] = [];
      const pipeline = await runCreativePipeline(
        {
          structure: generateInput.structure,
          brief: generateInput.brief,
          materials: generateInput.materials,
          memory: {
            priorPlan: executablePlan,
            answers: activeProject?.creativeAnswers ?? [],
          },
        },
        (event) => {
          if (event.type !== "scene") return;
          provisionalScenes.push(event.payload);
          setGeneratedTimeline({
            id: "provisional-timeline",
            title: effectiveBrief.title,
            totalDurationSeconds: provisionalScenes.reduce(
              (sum, scene) => sum + scene.durationSeconds,
              0,
            ),
            scenes: [...provisionalScenes],
            packagingSummary: [],
            validationNotes: ["生成中，最终方案尚未确认"],
          });
        },
      );
      setStoryboardDraft(pipeline.storyboard);
      setMaterialDiagnosis(pipeline.diagnosis);
      setExecutablePlan(pipeline.executablePlan);
      setCreativeRun(pipeline.run);
      setGeneratedTimeline(pipeline.executablePlan.timeline);
      setUsedDemoFallback(false);
      setStatusKey("status.timeline.ready");
      return {
        timeline: pipeline.executablePlan.timeline,
        storyboardDraft: pipeline.storyboard,
        materialDiagnosis: pipeline.diagnosis,
        executablePlan: pipeline.executablePlan,
        creativeRun: pipeline.run,
        usedDemoFallback: false,
      };
    } catch (error) {
      setGeneratedTimeline(null);
      setStoryboardDraft(null);
      setMaterialDiagnosis(null);
      setExecutablePlan(null);
      setCreativeRun(null);
      setStatusKey("status.error");
      throw error;
    }
  }

  async function handleSampleUpload(file: File) {
    setSampleStatus("uploading");
    setSampleError(null);
    setSampleProgress(20);
    setCurrentSampleName(file.name);
    setStatusKey("sample.status.uploading");

    let uploadResult;
    try {
      uploadResult = await uploadFile(file);
    } catch (err) {
      const uploadErr = err as UploadError;
      setSampleStatus("failed");
      setSampleProgress(100);
      setSampleError(uploadErr.details ?? uploadErr.message);
      setStatusKey("sample.status.failed");
      return;
    }

    setSampleStatus("analyzing");
    setSampleProgress(70);
    setStatusKey("sample.status.analyzing");

    try {
      const structure = await analyzeSample({
        sampleName: file.name,
        templateId,
        uploadedFileName: uploadResult.storedAs,
      });
      setActiveStructure(structure);
      if (structure.analysisSource === "mock") {
        setActiveStructure(structure);
        setSampleStatus("fallback-demo");
        setUsedDemoFallback(true);
        setSampleError(structure.fallbackReason ?? null);
        setSampleProgress(100);
        setStatusKey("sample.status.fallback");
      } else {
        setSampleStatus("analyzed");
        setUsedDemoFallback(false);
        setSampleError(null);
        setSampleProgress(100);
        setStatusKey("sample.status.analyzed");
      }
    } catch (err) {
      setActiveStructure(null);
      setSampleStatus("failed");
      setSampleProgress(100);
      setSampleError(
        err instanceof Error ? err.message : t("sample.status.failed"),
      );
      setStatusKey("sample.status.failed");
    }
  }

  async function handleMaterialUpload(files: File[]) {
    setMaterialsState({ status: "uploading", errors: [] });
    setStatusKey("material.status.uploading");

    let result;
    try {
      result = await uploadFiles(files);
    } catch (err) {
      const uploadErr = err as UploadError;
      setMaterialsState({
        status: "failed",
        errors: [],
        uploadError: uploadErr.details ?? uploadErr.message,
      });
      setStatusKey("material.status.failed");
      return;
    }

    // Merge successful assets, then run lightweight analysis so they advance
    // from "等待分析" (pending) → analyzing → ready instead of getting stuck.
    if (result.assets.length > 0) {
      const uploaded = result.assets;
      setActiveMaterials((prev) => {
        const base = prev ?? displayMaterials;
        return [
          ...base,
          ...uploaded.map((asset) => ({
            ...asset,
            analysisStatus: "analyzing" as const,
          })),
        ];
      });

      try {
        const analyzed = await analyzeMaterials(
          uploaded,
          activeStructure ?? undefined,
        );
        const byId = new Map(analyzed.map((asset) => [asset.id, asset]));
        setActiveMaterials((prev) => {
          const list = prev ?? displayMaterials;
          return list.map((asset) => {
            const update = byId.get(asset.id);
            // Merge analysis result on top of the upload response so
            // frontend-only fields (mimeType, previewUrl) survive.
            return update ? { ...asset, ...update } : asset;
          });
        });
      } catch {
        // Never leave an asset stuck on "等待分析" — fall back to "ready".
        const uploadedIds = new Set(uploaded.map((asset) => asset.id));
        setActiveMaterials((prev) => {
          const list = prev ?? displayMaterials;
          return list.map((asset) =>
            uploadedIds.has(asset.id)
              ? { ...asset, analysisStatus: "ready" as const }
              : asset,
          );
        });
      }
    }

    // Determine material status based on success/failure ratio
    const batchErrors = result.errors ?? [];
    if (result.assets.length > 0 && batchErrors.length > 0) {
      // Partial success
      setMaterialsState({ status: "partial-failed", errors: batchErrors });
      setStatusKey("material.status.partial");
    } else if (batchErrors.length > 0 && result.assets.length === 0) {
      // All failed
      setMaterialsState({ status: "failed", errors: batchErrors });
      setStatusKey("material.status.failed");
    } else {
      // All succeeded
      setMaterialsState({ status: "uploaded", errors: [] });
      setStatusKey("material.status.uploaded");
    }
  }

  async function handleAdjust(adjustments: Adjustments) {
    setIsAdjusting(true);
    setStatusKey("status.generating.timeline");
    try {
      const result = await adjustTimeline({
        structure: displayStructure,
        brief: userBrief,
        materials: displayMaterials,
        options,
        adjustments,
      });
      setGeneratedTimeline(result.timeline);
      setStatusKey("status.timeline.ready");
    } catch {
      setStatusKey("status.error");
    } finally {
      setIsAdjusting(false);
    }
  }

  function updateScene(sceneId: string, patch: Partial<TimelineScene>) {
    const base = generatedTimeline ?? activeTimeline;
    const next = {
      ...base,
      scenes: base.scenes.map((s) =>
        s.id === sceneId ? { ...s, ...patch } : s,
      ),
    };
    setGeneratedTimeline(next);
    if (executablePlan) {
      setExecutablePlan({
        ...executablePlan,
        timeline: next,
      });
    }
  }

  async function regenerateScene(sceneId: string) {
    setRegeneratingSceneId(sceneId);
    setStatusKey("status.generating.scene");
    if (executablePlan) {
      try {
        const nextPlan = await regenerateCreativeScene({
          sceneId,
          plan: executablePlan,
        });
        setExecutablePlan(nextPlan);
        setCreativeRun(null);
        setGeneratedTimeline(nextPlan.timeline);
        setStatusKey("status.timeline.ready");
        return;
      } catch {
        // Fall back to the legacy adjustment endpoint below.
      } finally {
        setRegeneratingSceneId(null);
      }
    }

    setRegeneratingSceneId(sceneId);
    try {
      const result = await adjustTimeline({
        structure: displayStructure,
        brief: userBrief,
        materials: displayMaterials,
        options,
        adjustments: { pacing: options.pacing },
      });
      const regenerated = result.timeline.scenes.find(
        (s, i) => s.id === sceneId || activeTimeline.scenes[i]?.id === sceneId,
      );
      if (regenerated) {
        updateScene(sceneId, {
          script: regenerated.script,
          visualDirection: regenerated.visualDirection,
          packaging: regenerated.packaging,
        });
      }
      setStatusKey("status.timeline.ready");
    } catch {
      setStatusKey("status.error");
    } finally {
      setRegeneratingSceneId(null);
    }
  }

  const value: WorkspaceContextValue = {
    templateId,
    versionLabel,
    status,
    isAdjusting,
    regeneratingSceneId,
    selectedSceneId,
    sampleStatus,
    sampleError,
    sampleProgress,
    currentSampleName,
    materialsState,
    brief: userBrief,
    displayStructure,
    displayMaterials,
    activeTimeline,
    storyboardDraft,
    materialDiagnosis,
    executablePlan,
    creativeRun,
    gapScenes,
    selectedScene,
    isAnalyzed: activeStructure !== null,
    isGenerated: generatedTimeline !== null,
    usedDemoFallback,
    usedDemoStructure: activeStructure === null,
    usedDemoMaterials: activeMaterials === null || activeMaterials.length === 0,
    analysisSourceLabel: displayStructure.analysisSource
      ? displayStructure.analysisSource === "mimo"
        ? "真实视频解析"
        : displayStructure.analysisSource === "deepseek"
          ? "文本辅助解析"
          : displayStructure.analysisSource === "openai-compatible"
            ? "AI 辅助解析"
            : "演示样例"
      : null,
    setTemplateId,
    setVersionLabel,
    setSelectedSceneId,
    updateBrief,
    handleGenerate,
    handleSampleUpload,
    handleMaterialUpload,
    handleAdjust,
    updateScene,
    regenerateScene,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return ctx;
}
