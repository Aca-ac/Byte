import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ProjectRecordSchema, type TemplateId } from "@bod/shared";
import {
  deleteUserProject,
  fetchSession,
  fetchUserProjects,
  loginSession,
  logoutSession,
  saveUserProject,
} from "../api/client";
import type { Project, ProjectListItem, ProjectStatus } from "../types/project";

const USERNAME_STORAGE_KEY = "bod-username";
const LEGACY_PROJECTS_STORAGE_KEY = "bod-projects";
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
    if (username) localStorage.setItem(USERNAME_STORAGE_KEY, username);
    else localStorage.removeItem(USERNAME_STORAGE_KEY);
  } catch {
    // localStorage can be unavailable in private or test contexts.
  }
}

function normalizeUsername(input: string): string | null {
  const value = input.trim();
  return value && USERNAME_PATTERN.test(value) ? value : null;
}

function projectCacheKey(username: string): string {
  return `bod-projects:${username}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeLegacyProject(project: unknown): unknown {
  if (!isRecord(project)) return project;
  const referenceVideo = project.referenceVideo;
  if (!isRecord(referenceVideo) || "uploadedAt" in referenceVideo) {
    return project;
  }
  const fallbackUploadedAt =
    typeof project.updatedAt === "string" && project.updatedAt.length > 0
      ? project.updatedAt
      : new Date().toISOString();
  return {
    ...project,
    referenceVideo: {
      ...referenceVideo,
      uploadedAt: fallbackUploadedAt,
    },
  };
}

function toProject(record: unknown): Project {
  return ProjectRecordSchema.parse(normalizeLegacyProject(record)) as Project;
}

function readProjectCache(key: string): Project[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(toProject);
  } catch {
    return [];
  }
}

function loadCachedProjects(
  username: string,
  allowLegacyCache: boolean,
): Project[] {
  const scoped = readProjectCache(projectCacheKey(username));
  if (scoped.length > 0) return scoped;
  return allowLegacyCache ? readProjectCache(LEGACY_PROJECTS_STORAGE_KEY) : [];
}

function saveCachedProjects(username: string, projects: Project[]): void {
  try {
    localStorage.setItem(projectCacheKey(username), JSON.stringify(projects));
  } catch {
    // Cache is best-effort; the server remains the source of truth.
  }
}

function formatProjectError(error: unknown, fallback: string): string {
  if (isRecord(error) && typeof error.message === "string" && error.message.length > 0) {
    return `${fallback}: ${error.message}`;
  }
  return fallback;
}

function generateId(): string {
  return `proj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface ProjectContextValue {
  username: string | null;
  isIdentityReady: boolean;
  isProtectedMode: boolean;
  isLoadingProjects: boolean;
  projectError: string | null;
  projects: ProjectListItem[];
  activeProjectId: string | null;
  activeProject: Project | null;

  setUsername: (username: string, credential?: string) => Promise<boolean>;
  clearUsername: () => void;
  createProject: (name: string, templateId?: TemplateId) => string;
  updateProject: (id: string, patch: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  duplicateProject: (id: string) => string | null;
  setActiveProjectId: (id: string | null) => void;
  getProject: (id: string) => Project | null;
  updateProjectStatus: (id: string, status: ProjectStatus) => void;
  clearError: () => void;
}

const ProjectContext = createContext<ProjectContextValue | undefined>(undefined);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [username, setUsernameState] = useState<string | null>(() =>
    loadStoredUsername(),
  );
  const [identityResolved, setIdentityResolved] = useState(false);
  const [isProtectedMode, setIsProtectedMode] = useState(false);
  const [projects, setProjectsState] = useState<Project[]>([]);
  const projectsRef = useRef<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSession().then((session) => {
      if (cancelled) return;
      setIsProtectedMode(session.protected);
      const owner = session.protected ? session.username : loadStoredUsername();
      rememberUsername(owner);
      setUsernameState(owner);
      setIdentityResolved(true);
    }).catch((error: unknown) => {
      if (cancelled) return;
      setIsProtectedMode(true);
      rememberUsername(null);
      setUsernameState(null);
      setIdentityResolved(true);
      setProjectError(formatProjectError(error, "登录状态读取失败"));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const commitProjects = useCallback(
    (nextProjects: Project[], owner = username) => {
      projectsRef.current = nextProjects;
      setProjectsState(nextProjects);
      if (owner && !isProtectedMode) saveCachedProjects(owner, nextProjects);
    },
    [username, isProtectedMode],
  );

  const persistProject = useCallback(
    (project: Project, options: { create?: boolean } = {}) => {
      if (!username) return;
      saveUserProject(username, project, options).catch((error) => {
        setProjectError(formatProjectError(error, "项目保存失败"));
      });
    },
    [username],
  );

  useEffect(() => {
    if (!identityResolved) return;
    if (!username) {
      commitProjects([], null);
      setActiveProjectId(null);
      setIsLoadingProjects(false);
      return;
    }

    let cancelled = false;
    const cachedProjects = isProtectedMode ? [] : loadCachedProjects(username, true);
    commitProjects(cachedProjects, username);
    setIsLoadingProjects(true);
    setProjectError(null);

    fetchUserProjects(username)
      .then((response) => {
        if (cancelled) return;
        const normalizedUsername = normalizeUsername(response.username) ?? username;
        const remoteProjects = response.projects.map(toProject);
        if (normalizedUsername !== username) {
          rememberUsername(normalizedUsername);
          setUsernameState(normalizedUsername);
        }
        commitProjects(remoteProjects, normalizedUsername);
      })
      .catch((error) => {
        if (cancelled) return;
        if (cachedProjects.length === 0) {
          setProjectError(formatProjectError(error, "项目读取失败"));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingProjects(false);
      });

    return () => {
      cancelled = true;
    };
  }, [username, identityResolved, isProtectedMode, commitProjects]);

  const activeProject = useMemo(
    () =>
      activeProjectId
        ? projects.find((project) => project.id === activeProjectId) ?? null
        : null,
    [projects, activeProjectId],
  );

  const setUsername = useCallback(async (input: string, credential?: string) => {
    const next = normalizeUsername(input);
    if (!next) {
      setProjectError("用户名需为 1-64 个字符，可包含中英文、数字、空格、- 或 _。");
      return false;
    }
    try {
      const session = await loginSession(next, credential);
      const authenticatedUsername = normalizeUsername(session.username ?? "");
      if (!authenticatedUsername) throw new Error("服务器未确认登录用户");
      setIsProtectedMode(session.protected);
      rememberUsername(authenticatedUsername);
      setUsernameState(authenticatedUsername);
      setActiveProjectId(null);
      setProjectError(null);
      return true;
    } catch (error) {
      setProjectError(formatProjectError(error, "登录失败"));
      return false;
    }
  }, []);

  const clearUsername = useCallback(() => {
    void logoutSession().catch(() => undefined);
    rememberUsername(null);
    setUsernameState(null);
    commitProjects([], null);
    setActiveProjectId(null);
    setProjectError(null);
  }, [commitProjects]);

  const createProject = useCallback(
    (name: string, templateId: TemplateId = "local-life-record") => {
      const now = new Date().toISOString();
      const newProject = toProject({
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
      });
      commitProjects([newProject, ...projectsRef.current]);
      setProjectError(null);
      persistProject(newProject, { create: true });
      return newProject.id;
    },
    [commitProjects, persistProject],
  );

  const updateProject = useCallback(
    (id: string, patch: Partial<Project>) => {
      let updatedProject: Project | null = null;
      const nextProjects = projectsRef.current.map((project) => {
        if (project.id !== id) return project;
        updatedProject = toProject({
          ...project,
          ...patch,
          updatedAt: new Date().toISOString(),
        });
        return updatedProject;
      });
      if (!updatedProject) return;
      commitProjects(nextProjects);
      setProjectError(null);
      persistProject(updatedProject);
    },
    [commitProjects, persistProject],
  );

  const deleteProject = useCallback(
    (id: string) => {
      commitProjects(projectsRef.current.filter((project) => project.id !== id));
      setActiveProjectId((current) => (current === id ? null : current));
      setProjectError(null);
      if (username) {
        deleteUserProject(username, id).catch((error) => {
          setProjectError(formatProjectError(error, "项目删除失败"));
        });
      }
    },
    [commitProjects, username],
  );

  const duplicateProject = useCallback(
    (id: string) => {
      const source = projectsRef.current.find((project) => project.id === id);
      if (!source) return null;
      const now = new Date().toISOString();
      const newProject = toProject({
        ...source,
        id: generateId(),
        name: `${source.name} (副本)`,
        status: "draft",
        videoJobs: [],
        versions: [],
        createdAt: now,
        updatedAt: now,
      });
      commitProjects([newProject, ...projectsRef.current]);
      setProjectError(null);
      persistProject(newProject, { create: true });
      return newProject.id;
    },
    [commitProjects, persistProject],
  );

  const getProject = useCallback(
    (id: string) => projectsRef.current.find((project) => project.id === id) ?? null,
    [],
  );

  const updateProjectStatus = useCallback(
    (id: string, status: ProjectStatus) => {
      updateProject(id, { status });
    },
    [updateProject],
  );

  const clearError = useCallback(() => setProjectError(null), []);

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
    isIdentityReady: identityResolved && username !== null,
    isProtectedMode,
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
    clearError,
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
