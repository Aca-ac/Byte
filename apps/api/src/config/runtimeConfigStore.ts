import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  type AiConfig,
  type DeepSeekConfig,
  type MiMoConfig,
  type SeedanceConfig,
  AiConfigSchema,
  DeepSeekConfigSchema,
  MiMoConfigSchema,
  PublicBaseUrlConfigSchema,
  SeedanceConfigSchema,
} from "@bod/shared";

// ── Runtime AI Config Store ────────────────────────────────────────────
// MiMo、DeepSeek、Seedance 运行时配置。
//
// - 持久化到 data/config/runtime-ai-config.json（可用 RUNTIME_CONFIG_DATA_DIR 覆盖）
// - 部署/CD 后保留：data/ 在 .gitignore 中，不会被 git reset 删除
// - 读取优先级：磁盘持久化 > 内存 > .env 默认值
// - API key 原值存于服务端；返回前端时脱敏

// ── 脱敏工具 ─────────────────────────────────────────────────────────

/** 脱敏 API key：显示首 4 位 + **** + 末 4 位 */
export function maskKey(key: string): string {
  if (key.length <= 8) return key.slice(0, 2) + "****";
  return key.slice(0, 4) + "****" + key.slice(-4);
}

// ── 持久化 ───────────────────────────────────────────────────────────

const RuntimeConfigPersistSchema = z.object({
  mimo: MiMoConfigSchema.nullable().default(null),
  deepseek: DeepSeekConfigSchema.nullable().default(null),
  seedance: SeedanceConfigSchema.nullable().default(null),
  publicBaseUrl: z.string().nullable().default(null),
  updatedAt: z.string(),
});

function configFilePath(): string {
  const dir =
    process.env.RUNTIME_CONFIG_DATA_DIR ??
    join(process.cwd(), "data", "config");
  return join(dir, "runtime-ai-config.json");
}

// ── 环境变量回退 ─────────────────────────────────────────────────────

function envFallback(key: string | undefined, defaultValue: string): string {
  return key != null && key.length > 0 ? key : defaultValue;
}

function normalizeSeedanceDuration(value: string | undefined): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 5;
  return Math.min(12, Math.max(4, Math.round(parsed)));
}

function buildEnvMiMoConfig(): MiMoConfig {
  const rawFps = Number(process.env.MIMO_FPS);
  const fps =
    Number.isFinite(rawFps) && rawFps <= 10 && rawFps >= 0.1 ? rawFps : 2;
  const rawResolution = process.env.MIMO_MEDIA_RESOLUTION;
  return {
    baseUrl: envFallback(
      process.env.MIMO_BASE_URL,
      "https://api.xiaomimimo.com/v1",
    ),
    apiKey: process.env.MIMO_API_KEY ?? "",
    model: envFallback(process.env.MIMO_MODEL, "mimo-v2.5"),
    fps,
    mediaResolution: rawResolution === "max" ? "max" : "default",
  };
}

function buildEnvDeepSeekConfig(): DeepSeekConfig {
  return {
    baseUrl: envFallback(
      process.env.DEEPSEEK_BASE_URL,
      "https://api.deepseek.com/v1",
    ),
    apiKey: process.env.DEEPSEEK_API_KEY ?? "",
    model: envFallback(process.env.DEEPSEEK_MODEL, "deepseek-chat"),
  };
}

function buildEnvSeedanceConfig(): SeedanceConfig {
  return {
    baseUrl: envFallback(
      process.env.SEEDANCE_BASE_URL,
      "https://ark.cn-beijing.volces.com/api/v3",
    ),
    apiKey: process.env.SEEDANCE_API_KEY ?? process.env.ARK_API_KEY ?? "",
    model: envFallback(
      process.env.SEEDANCE_MODEL,
      "doubao-seedance-1-5-pro-251215",
    ),
    duration: normalizeSeedanceDuration(process.env.SEEDANCE_DURATION),
    ratio: envFallback(process.env.SEEDANCE_RATIO, "16:9"),
    cameraFixed: process.env.SEEDANCE_CAMERA_FIXED === "true",
    watermark: process.env.SEEDANCE_WATERMARK !== "false",
    quality: (process.env.SEEDANCE_QUALITY as "low" | "medium" | "high") || "high",
  };
}

// ── Store ─────────────────────────────────────────────────────────────

interface ConfigStore {
  mimo: MiMoConfig | null;
  deepseek: DeepSeekConfig | null;
  seedance: SeedanceConfig | null;
  publicBaseUrl: string | null;
}

const store: ConfigStore = {
  mimo: null,
  deepseek: null,
  seedance: null,
  publicBaseUrl: null,
};

let initPromise: Promise<void> | null = null;
let persistQueue: Promise<void> = Promise.resolve();

async function loadFromDisk(): Promise<void> {
  try {
    const raw = await readFile(configFilePath(), "utf8");
    const parsed = RuntimeConfigPersistSchema.parse(JSON.parse(raw));
    store.mimo = parsed.mimo;
    store.deepseek = parsed.deepseek;
    store.seedance = parsed.seedance;
    store.publicBaseUrl = parsed.publicBaseUrl;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("[runtimeConfigStore] Failed to load persisted config:", error);
    }
  }
}

async function writeToDisk(): Promise<void> {
  const path = configFilePath();
  await mkdir(dirname(path), { recursive: true });
  const payload = RuntimeConfigPersistSchema.parse({
    mimo: store.mimo,
    deepseek: store.deepseek,
    seedance: store.seedance,
    publicBaseUrl: store.publicBaseUrl,
    updatedAt: new Date().toISOString(),
  });
  const tempPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await rename(tempPath, path);
}

function queuePersist(): void {
  persistQueue = persistQueue
    .then(() => writeToDisk())
    .catch((error) => {
      console.error("[runtimeConfigStore] Failed to persist config:", error);
    });
}

/** 启动时从磁盘加载 Admin 配置（server.ts 调用） */
export async function initRuntimeConfigStore(): Promise<void> {
  if (!initPromise) {
    initPromise = loadFromDisk();
  }
  await initPromise;
}

/** 等待挂起的持久化写入完成（测试用） */
export async function flushRuntimeConfigStore(): Promise<void> {
  await persistQueue;
}

// ── 对外接口 ─────────────────────────────────────────────────────────

/** 获取 MiMo 配置：优先持久化/内存，回退 .env */
export function getMiMoConfig(): MiMoConfig {
  return store.mimo ?? buildEnvMiMoConfig();
}

/** 获取 DeepSeek 配置：优先持久化/内存，回退 .env */
export function getDeepSeekConfig(): DeepSeekConfig {
  return store.deepseek ?? buildEnvDeepSeekConfig();
}

/** 获取 Seedance 配置：优先持久化/内存，回退 .env */
export function getSeedanceConfig(): SeedanceConfig {
  return store.seedance ?? buildEnvSeedanceConfig();
}

function normalizePublicBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** 公网基础地址：Admin/磁盘 > .env */
export function getPublicBaseUrl(): string {
  if (store.publicBaseUrl !== null) {
    return normalizePublicBaseUrl(store.publicBaseUrl);
  }
  return normalizePublicBaseUrl(process.env.PUBLIC_BASE_URL ?? "");
}

/** 获取完整 AI 配置 */
export function getAiConfig(): AiConfig {
  return {
    mimo: getMiMoConfig(),
    deepseek: getDeepSeekConfig(),
    seedance: getSeedanceConfig(),
    publicBaseUrl: getPublicBaseUrl(),
  };
}

/** 获取前端安全配置（API key 脱敏） */
export function getMaskedAiConfig(): AiConfig {
  const config = getAiConfig();
  return {
    mimo: { ...config.mimo, apiKey: maskKey(config.mimo.apiKey) },
    deepseek: { ...config.deepseek, apiKey: maskKey(config.deepseek.apiKey) },
    seedance: {
      ...config.seedance,
      apiKey: maskKey(config.seedance.apiKey),
    },
    publicBaseUrl: config.publicBaseUrl,
  };
}

const MiMoConfigUpdateSchema = MiMoConfigSchema.partial().extend({
  apiKey: z.string().optional(),
});
const DeepSeekConfigUpdateSchema = DeepSeekConfigSchema.partial().extend({
  apiKey: z.string().optional(),
});
const SeedanceConfigUpdateSchema = SeedanceConfigSchema.partial().extend({
  apiKey: z.string().optional(),
});

function mergeApiKey(incoming: string | undefined, current: string): string {
  if (incoming == null || incoming.trim().length === 0) return current;
  if (incoming.includes("****")) return current;
  return incoming;
}

/** 更新 MiMo 配置（apiKey 可省略，保留已有 key） */
export function setMiMoConfig(input: unknown): MiMoConfig {
  const partial = MiMoConfigUpdateSchema.parse(input);
  const current = getMiMoConfig();
  const parsed = MiMoConfigSchema.parse({
    ...current,
    ...partial,
    apiKey: mergeApiKey(partial.apiKey, current.apiKey),
  });
  store.mimo = parsed;
  queuePersist();
  return parsed;
}

/** 更新 DeepSeek 配置（apiKey 可省略，保留已有 key） */
export function setDeepSeekConfig(input: unknown): DeepSeekConfig {
  const partial = DeepSeekConfigUpdateSchema.parse(input);
  const current = getDeepSeekConfig();
  const parsed = DeepSeekConfigSchema.parse({
    ...current,
    ...partial,
    apiKey: mergeApiKey(partial.apiKey, current.apiKey),
  });
  store.deepseek = parsed;
  queuePersist();
  return parsed;
}

/** 更新公网基础地址（空字符串表示清除 Admin 配置并回退 .env） */
export function setPublicBaseUrl(input: unknown): string {
  const parsed = PublicBaseUrlConfigSchema.parse(input);
  store.publicBaseUrl = parsed.publicBaseUrl;
  queuePersist();
  return parsed.publicBaseUrl;
}

/** 更新 Seedance 配置（apiKey 可省略，保留已有 key） */
export function setSeedanceConfig(input: unknown): SeedanceConfig {
  const partial = SeedanceConfigUpdateSchema.parse(input);
  const current = getSeedanceConfig();
  const parsed = SeedanceConfigSchema.parse({
    ...current,
    ...partial,
    apiKey: mergeApiKey(partial.apiKey, current.apiKey),
  });
  store.seedance = parsed;
  queuePersist();
  return parsed;
}

/** 验证完整配置（用于测试或批量导入） */
export function validateAiConfig(input: unknown): AiConfig {
  return AiConfigSchema.parse(input);
}

/** 仅清空内存缓存（模拟进程重启，保留磁盘文件） */
export function resetRuntimeConfigMemory(): void {
  store.mimo = null;
  store.deepseek = null;
  store.seedance = null;
  store.publicBaseUrl = null;
  initPromise = null;
}

/** 重置运行时配置（内存 + 删除持久化文件，测试/回退用） */
export function resetRuntimeConfig(): void {
  store.mimo = null;
  store.deepseek = null;
  store.seedance = null;
  store.publicBaseUrl = null;
  initPromise = null;
  persistQueue = persistQueue
    .then(async () => {
      await rm(configFilePath(), { force: true });
    })
    .catch(() => {
      // ignore missing file
    });
}

/** 检测某个 provider 是否通过 Admin/磁盘配置（非仅 .env） */
export function hasRuntimeConfig(provider: "mimo" | "deepseek" | "seedance"): boolean {
  return store[provider] !== null;
}

function hasApiKey(key: string | undefined): boolean {
  return typeof key === "string" && key.trim().length > 0;
}

/** MiMo 是否已配置可用 API key */
export function isMiMoConfigured(): boolean {
  return hasApiKey(getMiMoConfig().apiKey);
}

/** DeepSeek 是否已配置可用 API key */
export function isDeepSeekConfigured(): boolean {
  return hasApiKey(getDeepSeekConfig().apiKey);
}

/** Seedance 是否已配置可用 API key */
export function isSeedanceConfigured(): boolean {
  return hasApiKey(getSeedanceConfig().apiKey);
}

/** 各 provider 配置状态摘要（供 /health 与排查） */
export function getProviderConfigStatus(): {
  mimo: boolean;
  deepseek: boolean;
  seedance: boolean;
  publicBaseUrl: boolean;
} {
  return {
    mimo: isMiMoConfigured(),
    deepseek: isDeepSeekConfigured(),
    seedance: isSeedanceConfigured(),
    publicBaseUrl: getPublicBaseUrl().length > 0,
  };
}
