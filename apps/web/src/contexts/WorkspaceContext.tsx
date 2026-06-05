import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  type ContentBrief,
  type GeneratedTimeline,
  type GenerationOptions,
  type MaterialAsset,
  type TemplateId,
  type TimelineScene,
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
  type UploadError,
} from "../api/client";
import { getDemoByTemplate, getGapScenes } from "../utils/helpers";
import { useTranslation } from "./I18nContext";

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
  materialsState: MaterialsState;

  // derived data
  brief: ContentBrief;
  displayStructure: ViralStructure;
  displayMaterials: MaterialAsset[];
  activeTimeline: GeneratedTimeline;
  gapScenes: TimelineScene[];
  selectedScene: TimelineScene | null;
  isAnalyzed: boolean;
  isGenerated: boolean;

  // actions
  setTemplateId: (id: TemplateId) => void;
  setVersionLabel: (label: VersionLabel) => void;
  setSelectedSceneId: (id: string | null) => void;
  updateBrief: (patch: Partial<ContentBrief>) => void;
  handleGenerate: () => Promise<void>;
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
  const [templateId, setTemplateIdState] =
    useState<TemplateId>("local-life-record");
  const [versionLabel, setVersionLabel] =
    useState<VersionLabel>("稳态展示版");
  const [generatedTimeline, setGeneratedTimeline] =
    useState<GeneratedTimeline | null>(null);
  const [status, setStatus] = useState(t("status.idle"));

  const [activeStructure, setActiveStructure] =
    useState<ViralStructure | null>(null);
  const [activeMaterials, setActiveMaterials] =
    useState<MaterialAsset[] | null>(null);

  // Upload state tracking
  const [sampleStatus, setSampleStatus] = useState<SampleStatus>("idle");
  const [sampleError, setSampleError] = useState<string | null>(null);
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

  const activeDemo = useMemo(
    () => getDemoByTemplate(templateId),
    [templateId],
  );
  const displayStructure = activeStructure ?? activeDemo.structure;
  const displayMaterials = activeMaterials ?? activeDemo.materials;
  const activeTimeline = generatedTimeline ?? activeDemo.timeline;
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
    setSelectedSceneId(null);
    setSampleStatus("idle");
    setSampleError(null);
    setMaterialsState({ status: "idle", errors: [] });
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
    setStatus(t("status.idle"));
  }

  async function handleGenerate() {
    const generateInput = {
      structure: displayStructure,
      brief: userBrief,
      materials: displayMaterials,
      options,
    };

    try {
      let streamSucceeded = false;
      await generateTimelineStream(generateInput, {
        onGapReport: () => setStatus(t("status.generating.scene")),
        onScene: () => setStatus(t("status.generating.scene")),
        onTimeline: (timeline) => {
          setGeneratedTimeline(timeline);
          streamSucceeded = true;
        },
        onDone: () => {
          if (streamSucceeded) {
            setStatus(t("status.timeline.ready"));
          }
        },
        onError: () => {
          throw new Error("Stream error chunk");
        },
      });
      if (streamSucceeded) return;
    } catch {
      // Fallback
    }

    try {
      setStatus(t("status.generating.timeline"));
      const response = await generateTimeline(generateInput);
      setGeneratedTimeline(response.timeline);
      setStatus(t("status.timeline.ready"));
      return;
    } catch {
      // Both failed, fall through to demo
    }

    setGeneratedTimeline(activeDemo.timeline);
    setStatus(t("status.timeline.ready"));
  }

  async function handleSampleUpload(file: File) {
    setSampleStatus("uploading");
    setSampleError(null);
    setStatus(t("sample.status.uploading"));

    let uploadResult;
    try {
      uploadResult = await uploadFile(file);
    } catch (err) {
      const uploadErr = err as UploadError;
      setSampleStatus("failed");
      setSampleError(uploadErr.details ?? uploadErr.message);
      setStatus(t("sample.status.failed"));
      return;
    }

    setSampleStatus("analyzing");
    setStatus(t("sample.status.analyzing"));

    try {
      const structure = await analyzeSample({
        sampleName: file.name,
        templateId,
        uploadedFileName: uploadResult.storedAs,
      });
      setActiveStructure(structure);
      setSampleStatus("analyzed");
      setSampleError(null);
      setStatus(t("sample.status.analyzed"));
    } catch {
      // Analyze failed — fall back to demo with clear labeling
      setActiveStructure(null);
      setSampleStatus("fallback-demo");
      setSampleError(null);
      setStatus(t("sample.status.fallback"));
    }
  }

  async function handleMaterialUpload(files: File[]) {
    setMaterialsState({ status: "uploading", errors: [] });
    setStatus(t("material.status.uploading"));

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
      setStatus(t("material.status.failed"));
      return;
    }

    // Merge successful assets
    if (result.assets.length > 0) {
      setActiveMaterials((prev) => {
        const base = prev ?? displayMaterials;
        return [...base, ...result.assets];
      });
    }

    // Determine material status based on success/failure ratio
    const batchErrors = result.errors ?? [];
    if (result.assets.length > 0 && batchErrors.length > 0) {
      // Partial success
      setMaterialsState({ status: "partial-failed", errors: batchErrors });
      setStatus(t("material.status.partial"));
    } else if (batchErrors.length > 0 && result.assets.length === 0) {
      // All failed
      setMaterialsState({ status: "failed", errors: batchErrors });
      setStatus(t("material.status.failed"));
    } else {
      // All succeeded
      setMaterialsState({ status: "uploaded", errors: [] });
      setStatus(t("material.status.uploaded"));
    }
  }

  async function handleAdjust(adjustments: Adjustments) {
    setIsAdjusting(true);
    setStatus(t("status.generating.timeline"));
    try {
      const result = await adjustTimeline({
        structure: displayStructure,
        brief: userBrief,
        materials: displayMaterials,
        options,
        adjustments,
      });
      setGeneratedTimeline(result.timeline);
      setStatus(t("status.timeline.ready"));
    } catch {
      setStatus(t("status.error"));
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
  }

  async function regenerateScene(sceneId: string) {
    setRegeneratingSceneId(sceneId);
    setStatus(t("status.generating.scene"));
    try {
      const result = await adjustTimeline({
        structure: displayStructure,
        brief: userBrief,
        materials: displayMaterials,
        options,
        adjustments: { pacing: options.pacing },
      });
      const regenerated = result.timeline.scenes.find(
        (s, i) =>
          s.id === sceneId ||
          activeTimeline.scenes[i]?.id === sceneId,
      );
      if (regenerated) {
        updateScene(sceneId, {
          script: regenerated.script,
          visualDirection: regenerated.visualDirection,
          packaging: regenerated.packaging,
        });
      }
      setStatus(t("status.timeline.ready"));
    } catch {
      setStatus(t("status.error"));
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
    materialsState,
    brief: userBrief,
    displayStructure,
    displayMaterials,
    activeTimeline,
    gapScenes,
    selectedScene,
    isAnalyzed: activeStructure !== null,
    isGenerated: generatedTimeline !== null,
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
