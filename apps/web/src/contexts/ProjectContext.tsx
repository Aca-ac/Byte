import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ProjectRecordSchema, type ProjectRecord, type TemplateId } from "@bod/shared";
import {
  deleteUserProject,
  fetchUserProjects,
  saveUserProject,
} from "../api/client";
import type { Project, ProjectListItem, ProjectStatus } from "../types/project";

const USERNAME_STORAGE_KEY = "bod-username";
const USERNAME_PATTERN = /^[\p{L}\p{N}_ -]{1,64}$/u;

function loadStoredUsername(): string | null {
  try {
    const value = localStorage.getItem(USERNAME_STORAGE_KEY)?.trim();
    return value && USERNAME_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function rememberUsername(username: string | null): void {
  try {
    if (username) {
      localStorage.setItem(USERNAME_STORAGE_KEY, username);
    } else {
      localStorage.removeItem(USERNAME_STORAGE_KEY);
    }
  } catch {
    // localStorage can be disabled; project state still works for this session.
  }
}

function normalizeUsername(input: string): string | null {
  const value = input.trim();
  return value && USERNAME_PATTERN.test(value) ? value : null;
}

function generateId(): string {
  return `proj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function toProject(record: ProjectRecord): Project {
  const parsed = ProjectRecordSchema.parse(record);
  return {
    ...parsed,
    videoJobs: parsed.videoJobs ?? [],
  };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Project request failed";
}

interface ProjectContextValue {
  username: string | null;
  isIdentityReady: boolean;
  isLoadingProjects: boolean;
  projectError: string | null;
  projects: ProjectListItem[];
  activeProjectId: string | null;
  activeProject: Project | null;

  setUsername: (username: string) => boolean;
  clearUsername: () => void;
  createProject: (name: string, templateId?: TemplateId) => string;
  updateProject: (id: string, patch: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  duplicateProject: (id: string) => string | null;
  setActiveProjectId: (id: string | null) => void;
  getProject: (id: string) => Project | null;
  updateProjectStatus: (id: string, status: ProjectStatus) => void;
}

const ProjectContext = createContext<ProjectContextValue | undefined>(undefined);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [username, setUsernameState] = useState<string | null>(() =>
    loadStoredUsername(),
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);

  useEffect(() => {
    if (!username) {
      setProjects([]);
      setActiveProjectId(null);
      setIsLoadingProjects(false);
      return;
    }

    let cancelled = false;
    setIsLoadingProjects(true);
    setProjectError(null);

    fetchUserProjects(username)
      .then((response) => {
        if (cancelled) return;
        setProjects(response.projects.map(toProject));
        if (response.username !== username) {
          setUsernameState(response.username);
          rememberUsername(response.username);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setProjects([]);
        setProjectError(getErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingProjects(false);
      });

    return () => {
      cancelled = true;
    };
  }, [username]);

  const persistProject = useCallback(
    (project: Project, create = false) => {
      if (!username) return;
      void saveUserProject(username, project, { create })
        .then((response) => {
          const savedProject = toProject(response.project);
          setProjects((current) =>
            current.map((item) =>
              item.id === savedProject.id ? savedProject : item,
            ),
          );
        })
        .catch((error: unknown) => {
          setProjectError(getErrorMessage(error));
        });
    },
    [username],
  );

  const activeProject = useMemo(
    () =>
      activeProjectId
        ? projects.find((project) => project.id === activeProjectId) ?? null
        : null,
    [projects, activeProjectId],
  );

  const setUsername = useCallback((input: string) => {
    const nextUsername = normalizeUsername(input);
    if (!nextUsername) {
      setProjectError("用户名需为 1-64 个字符，可包含中英文、数字、空格、- 或 _。");
      return false;
    }
    rememberUsername(nextUsername);
    setUsernameState(nextUsername);
    setActiveProjectId(null);
    return true;
  }, []);

  const clearUsername = useCallback(() => {
    rememberUsername(null);
    setUsernameState(null);
    setProjects([]);
    setActiveProjectId(null);
    setProjectError(null);
  }, []);

  const createProject = useCallback(
    (name: string, templateId: TemplateId = "local-life-record") => {
      const now = new Date().toISOString();
      const newProject: Project = {
        id: generateId(),
        name,
        status: "draft",
        templateId,
        referenceVideo: null,
        structure: null,
        brief: null,
        materials: [],
        gapReport: null,
        timeline: null,
        videoJobs: [],
        createdAt: now,
        updatedAt: now,
      };
      setProjects((current) => [newProject, ...current]);
      persistProject(newProject, true);
      return newProject.id;
    },
    [persistProject],
  );

  const updateProject = useCallback(
    (id: string, patch: Partial<Project>) => {
      const source = projects.find((project) => project.id === id);
      if (!source) return;
      const updatedProject: Project = {
        ...source,
        ...patch,
        id: source.id,
        updatedAt: new Date().toISOString(),
      };
      setProjects((current) =>
        current.map((project) =>
          project.id === id ? updatedProject : project,
        ),
      );
      persistProject(updatedProject);
    },
    [persistProject, projects],
  );

  const deleteProject = useCallback(
    (id: string) => {
      setProjects((current) => current.filter((project) => project.id !== id));
      setActiveProjectId((current) => (current === id ? null : current));
      if (!username) return;
      void deleteUserProject(username, id).catch((error: unknown) => {
        setProjectError(getErrorMessage(error));
      });
    },
    [username],
  );

  const duplicateProject = useCallback(
    (id: string) => {
      const source = projects.find((project) => project.id === id);
      if (!source) return null;
      const now = new Date().toISOString();
      const newProject: Project = {
        ...source,
        id: generateId(),
        name: `${source.name} (副本)`,
        status: "draft",
        videoJobs: [],
        createdAt: now,
        updatedAt: now,
      };
      setProjects((current) => [newProject, ...current]);
      persistProject(newProject, true);
      return newProject.id;
    },
    [persistProject, projects],
  );

  const getProject = useCallback(
    (id: string) => projects.find((project) => project.id === id) ?? null,
    [projects],
  );

  const updateProjectStatus = useCallback(
    (id: string, status: ProjectStatus) => {
      updateProject(id, { status });
    },
    [updateProject],
  );

  const projectListItems: ProjectListItem[] = useMemo(
    () =>
      projects.map((project) => ({
        id: project.id,
        name: project.name,
        status: project.status,
        templateId: project.templateId,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        referenceVideoName: project.referenceVideo?.fileName,
        materialCoverage: project.gapReport
          ? `${project.gapReport.coveredCount}/${project.gapReport.totalCount}`
          : undefined,
      })),
    [projects],
  );

  const value: ProjectContextValue = {
    username,
    isIdentityReady: username !== null,
    isLoadingProjects,
    projectError,
    projects: projectListItems,
    activeProjectId,
    activeProject,
    setUsername,
    clearUsername,
    createProject,
    updateProject,
    deleteProject,
    duplicateProject,
    setActiveProjectId,
    getProject,
    updateProjectStatus,
  };

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  );
}

export function useProject() {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error("useProject must be used within a ProjectProvider");
  }
  return ctx;
}
