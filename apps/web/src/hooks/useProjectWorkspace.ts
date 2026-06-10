import { useCallback } from "react";
import { useProject } from "../contexts/ProjectContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import type { ProjectStatus } from "../types/project";

/**
 * Bridges ProjectContext and WorkspaceContext.
 * Provides convenience methods that update both contexts in sync.
 */
export function useProjectWorkspace() {
  const project = useProject();
  const workspace = useWorkspace();

  const { activeProject, activeProjectId, updateProject, updateProjectStatus } =
    project;

  /**
   * Save current workspace state to the active project.
   */
  const saveToProject = useCallback(() => {
    if (!activeProjectId) return;
    updateProject(activeProjectId, {
      structure: workspace.displayStructure,
      brief: workspace.brief,
      materials: workspace.displayMaterials,
      timeline: workspace.activeTimeline,
      gapReport: {
        coveredCount:
          workspace.activeTimeline.scenes.length - workspace.gapScenes.length,
        totalCount: workspace.activeTimeline.scenes.length,
        weakCount: workspace.gapScenes.filter(
          (s) => s.gapHandledBy === "copywriting" || s.gapHandledBy === "packaging",
        ).length,
        missingCount: workspace.gapScenes.filter(
          (s) => s.gapHandledBy === "aigc",
        ).length,
      },
    });
  }, [
    activeProjectId,
    updateProject,
    workspace.displayStructure,
    workspace.brief,
    workspace.displayMaterials,
    workspace.activeTimeline,
    workspace.gapScenes,
  ]);

  /**
   * Update project status and optionally save workspace state.
   */
  const advanceProject = useCallback(
    (status: ProjectStatus, alsoSave = true) => {
      if (!activeProjectId) return;
      if (alsoSave) saveToProject();
      updateProjectStatus(activeProjectId, status);
    },
    [activeProjectId, saveToProject, updateProjectStatus],
  );

  return {
    // Project context
    ...project,

    // Workspace context
    workspace,

    // Bridge methods
    saveToProject,
    advanceProject,

    // Convenience flags
    hasProject: activeProjectId !== null,
    projectStatus: activeProject?.status ?? null,
  };
}
