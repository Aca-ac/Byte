import { mkdir, readFile, rename, writeFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  DEFAULT_PROMPT_TEMPLATES,
  PromptTemplateOverrideStoreSchema,
  PromptTemplateSchema,
  PromptTemplateVersionSchema,
  type PromptTemplate,
  type PromptTemplateOverrideStore,
  type PromptTemplateVersion,
} from "@bod/shared";

function promptDataPath(): string {
  return join(
    process.env.PROMPT_DATA_DIR ?? join(process.cwd(), "data", "prompts"),
    "prompt-overrides.json",
  );
}

function cloneTemplate(template: PromptTemplate): PromptTemplate {
  return PromptTemplateSchema.parse(JSON.parse(JSON.stringify(template)));
}

function defaultStore(): PromptTemplateOverrideStore {
  return PromptTemplateOverrideStoreSchema.parse({
    templates: DEFAULT_PROMPT_TEMPLATES.map(cloneTemplate),
    updatedAt: new Date().toISOString(),
  });
}

async function readStore(): Promise<PromptTemplateOverrideStore> {
  try {
    const raw = await readFile(promptDataPath(), "utf8");
    const parsed = PromptTemplateOverrideStoreSchema.parse(JSON.parse(raw));
    const byId = new Map(parsed.templates.map((template) => [template.id, template]));
    for (const template of DEFAULT_PROMPT_TEMPLATES) {
      if (!byId.has(template.id)) byId.set(template.id, cloneTemplate(template));
    }
    return PromptTemplateOverrideStoreSchema.parse({
      templates: [...byId.values()],
      updatedAt: parsed.updatedAt,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return defaultStore();
    }
    throw error;
  }
}

async function writeStore(store: PromptTemplateOverrideStore): Promise<PromptTemplateOverrideStore> {
  const path = promptDataPath();
  await mkdir(dirname(path), { recursive: true });
  const next = PromptTemplateOverrideStoreSchema.parse({
    templates: store.templates,
    updatedAt: new Date().toISOString(),
  });
  const tempPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  await rename(tempPath, path);
  return next;
}

function setActiveVersion(template: PromptTemplate, version: string): PromptTemplate {
  if (!template.versions.some((item) => item.version === version)) {
    throw new Error(`Prompt version ${version} not found`);
  }
  const now = new Date().toISOString();
  return PromptTemplateSchema.parse({
    ...template,
    activeVersion: version,
    updatedAt: now,
    versions: template.versions.map((item) => ({
      ...item,
      status: item.version === version ? "active" : "archived",
      isActive: item.version === version,
      updatedAt: item.version === version ? now : item.updatedAt,
    })),
  });
}

function nextVersion(template: PromptTemplate): string {
  const max = template.versions.reduce((current, item) => {
    const match = /^v(\d+)$/i.exec(item.version);
    return Math.max(current, match ? Number(match[1]) : 0);
  }, 0);
  return `v${max + 1}`;
}

function findTemplate(store: PromptTemplateOverrideStore, id: string): PromptTemplate {
  const template = store.templates.find((item) => item.id === id);
  if (!template) throw new Error(`Prompt template ${id} not found`);
  return template;
}

async function updateTemplate(
  id: string,
  updater: (template: PromptTemplate) => PromptTemplate,
): Promise<PromptTemplate> {
  const store = await readStore();
  const nextTemplates = store.templates.map((template) =>
    template.id === id ? updater(template) : template,
  );
  if (!store.templates.some((template) => template.id === id)) {
    throw new Error(`Prompt template ${id} not found`);
  }
  const nextStore = await writeStore({ ...store, templates: nextTemplates });
  return findTemplate(nextStore, id);
}

export async function listPromptTemplates(): Promise<PromptTemplate[]> {
  return (await readStore()).templates;
}

export async function getPromptTemplate(id: string): Promise<PromptTemplate | undefined> {
  return (await readStore()).templates.find((template) => template.id === id);
}

export async function createPromptVersion(
  id: string,
  input: unknown,
): Promise<PromptTemplate> {
  const body = PromptTemplateVersionSchema.pick({
    systemPrompt: true,
    userPromptTemplate: true,
    changelog: true,
  }).parse(input);

  return updateTemplate(id, (template) => {
    const now = new Date().toISOString();
    const version: PromptTemplateVersion = {
      version: nextVersion(template),
      status: "active",
      isActive: true,
      systemPrompt: body.systemPrompt,
      userPromptTemplate: body.userPromptTemplate,
      changelog: body.changelog,
      createdAt: now,
      updatedAt: now,
    };
    return PromptTemplateSchema.parse({
      ...template,
      activeVersion: version.version,
      updatedAt: now,
      versions: [
        ...template.versions.map((item) => ({
          ...item,
          status: "archived" as const,
          isActive: false,
        })),
        version,
      ],
    });
  });
}

export async function activatePromptVersion(
  id: string,
  version: string,
): Promise<PromptTemplate> {
  return updateTemplate(id, (template) => setActiveVersion(template, version));
}

export async function rollbackPromptTemplate(id: string): Promise<PromptTemplate> {
  return updateTemplate(id, (template) => {
    if (template.versions.length < 2) {
      throw new Error("No previous prompt version to roll back to");
    }
    const activeIndex = template.versions.findIndex((version) => version.isActive);
    const targetIndex = activeIndex === template.versions.length - 1
      ? template.versions.length - 2
      : template.versions.length - 1;
    return setActiveVersion(template, template.versions[targetIndex].version);
  });
}

export async function resolveActivePromptTemplate(options: {
  provider: PromptTemplate["provider"];
  step: string;
}): Promise<PromptTemplateVersion | undefined> {
  const templates = await listPromptTemplates();
  const template = templates.find(
    (item) => item.provider === options.provider && item.step === options.step,
  );
  return template?.versions.find((version) => version.isActive);
}

export async function resetPromptOverrideStoreForTests(): Promise<void> {
  await rm(promptDataPath(), { force: true });
}
