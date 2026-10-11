import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  ProjectRecordSchema,
  UserProjectStoreSchema,
  type ProjectRecord,
  type UserProjectStore,
} from "@bod/shared";
import type { ProjectStore } from "./storeContracts";

const USERNAME_RE = /^[\p{L}\p{N}_ -]{1,64}$/u;
const userWriteQueues = new Map<string, Promise<void>>();

function projectDataDir(): string {
  return (
    process.env.PROJECT_DATA_DIR ?? join(process.cwd(), "data", "projects")
  );
}

export function normalizeProjectUsername(username: string): string {
  const normalized = username.trim();
  if (!USERNAME_RE.test(normalized)) {
    throw new Error(
      "Username must be 1-64 letters, numbers, spaces, hyphens, or underscores.",
    );
  }
  return normalized;
}

function userStorePath(username: string): string {
  const normalized = normalizeProjectUsername(username);
  const digest = createHash("sha256").update(normalized, "utf8").digest("hex");
  return join(projectDataDir(), `${digest}.json`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeLegacyProjectRecord(
  project: unknown,
  storeUpdatedAt: string,
): unknown {
  if (!isRecord(project)) return project;
  const fallbackUploadedAt =
    typeof project.updatedAt === "string" && project.updatedAt.length > 0
      ? project.updatedAt
      : storeUpdatedAt;
  const referenceVideo = project.referenceVideo;
  if (!isRecord(referenceVideo) || "uploadedAt" in referenceVideo) {
    return project;
  }
  return {
    ...project,
    referenceVideo: {
      ...referenceVideo,
      uploadedAt: fallbackUploadedAt,
    },
  };
}

function normalizeLegacyStore(rawStore: unknown): unknown {
  if (!isRecord(rawStore)) return rawStore;
  const storeUpdatedAt =
    typeof rawStore.updatedAt === "string" && rawStore.updatedAt.length > 0
      ? rawStore.updatedAt
      : new Date().toISOString();
  return {
    ...rawStore,
    projects: Array.isArray(rawStore.projects)
      ? rawStore.projects.map((project) =>
          normalizeLegacyProjectRecord(project, storeUpdatedAt),
        )
      : rawStore.projects,
  };
}

function extractCompleteJsonValues(raw: string): unknown[] {
  const values: unknown[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];

    if (start < 0) {
      if (char === "{" || char === "[") {
        start = index;
        depth = 1;
      }
      continue;
    }

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{" || char === "[") {
      depth += 1;
      continue;
    }
    if (char === "}" || char === "]") {
      depth -= 1;
      if (depth === 0) {
        const candidate = raw.slice(start, index + 1);
        try {
          values.push(JSON.parse(candidate));
        } catch {
          // Keep scanning; later complete values may still be recoverable.
        }
        start = -1;
      }
    }
  }

  return values;
}

function parseStore(raw: string, username: string): UserProjectStore {
  try {
    return UserProjectStoreSchema.parse(normalizeLegacyStore(JSON.parse(raw)));
  } catch (error) {
    const candidates = extractCompleteJsonValues(raw);
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const result = UserProjectStoreSchema.safeParse(
        normalizeLegacyStore(candidates[index]),
      );
      if (result.success && result.data.username === username) {
        return result.data;
      }
    }
    throw error;
  }
}

async function withUserWriteLock<T>(
  username: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = userWriteQueues.get(username) ?? Promise.resolve();
  let release = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.catch(() => undefined).then(() => current);
  userWriteQueues.set(username, queued);

  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    release();
    if (userWriteQueues.get(username) === queued) {
      userWriteQueues.delete(username);
    }
  }
}

async function readStore(username: string): Promise<UserProjectStore> {
  const normalized = normalizeProjectUsername(username);
  const path = userStorePath(normalized);
  try {
    const raw = await readFile(path, "utf8");
    const parsed = parseStore(raw, normalized);
    return parsed.username === normalized
      ? parsed
      : {
          username: normalized,
          projects: [],
          updatedAt: new Date().toISOString(),
        };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        username: normalized,
        projects: [],
        updatedAt: new Date().toISOString(),
      };
    }
    throw error;
  }
}

async function writeStore(store: UserProjectStore): Promise<UserProjectStore> {
  const path = userStorePath(store.username);
  await mkdir(dirname(path), { recursive: true });
  const nextStore = UserProjectStoreSchema.parse({
    ...store,
    updatedAt: new Date().toISOString(),
  });
  const tempPath = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(nextStore, null, 2)}\n`, "utf8");
  await rename(tempPath, path);
  return nextStore;
}

export async function listProjects(username: string): Promise<ProjectRecord[]> {
  return (await readStore(username)).projects;
}

export async function getProject(
  username: string,
  projectId: string,
): Promise<ProjectRecord | undefined> {
  const store = await readStore(username);
  return store.projects.find((project) => project.id === projectId);
}

export async function upsertProject(
  username: string,
  project: unknown,
): Promise<ProjectRecord> {
  const normalized = normalizeProjectUsername(username);
  const parsed = ProjectRecordSchema.parse(project);
  await withUserWriteLock(normalized, async () => {
    const store = await readStore(normalized);
    const nextProjects = store.projects.filter((item) => item.id !== parsed.id);
    nextProjects.unshift(parsed);
    await writeStore({
      username: normalized,
      projects: nextProjects,
      updatedAt: store.updatedAt,
    });
  });
  return parsed;
}

export async function deleteProject(
  username: string,
  projectId: string,
): Promise<boolean> {
  const normalized = normalizeProjectUsername(username);
  return withUserWriteLock(normalized, async () => {
    const store = await readStore(normalized);
    const nextProjects = store.projects.filter(
      (project) => project.id !== projectId,
    );
    if (nextProjects.length === store.projects.length) return false;
    await writeStore({ ...store, projects: nextProjects });
    return true;
  });
}

export async function resetProjectStoreForTests(
  username: string,
): Promise<void> {
  const normalized = normalizeProjectUsername(username);
  await withUserWriteLock(normalized, async () => {
    await writeStore({
      username: normalized,
      projects: [],
      updatedAt: new Date().toISOString(),
    });
  });
}

export class JsonFileProjectStore implements ProjectStore {
  list = listProjects;
  get = getProject;
  upsert = upsertProject;
  delete = deleteProject;
}

export const projectRepository: ProjectStore = new JsonFileProjectStore();
