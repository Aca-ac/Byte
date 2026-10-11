import type { ProjectRecord } from "@bod/shared";

export interface ProjectStore {
  list(username: string): Promise<ProjectRecord[]>;
  get(username: string, projectId: string): Promise<ProjectRecord | undefined>;
  upsert(username: string, project: unknown): Promise<ProjectRecord>;
  delete(username: string, projectId: string): Promise<boolean>;
}
