import {
  type AiConfig,
  type DeepSeekConfig,
  type MiMoConfig,
  type SeedanceConfig,
  AiConfigSchema,
  DeepSeekConfigSchema,
  MiMoConfigSchema,
  SeedanceConfigSchema,
} from "@bod/shared";

// ── Runtime AI Config Store ────────────────────────────────────────────
// 服务端运行时配置存储，支持 MiMo、DeepSeek、Seedance 三家提供者。
//
// - 存储于内存中（适合 Demo 部署），服务重启后回退至 .env 默认值。
// - API key 原值存储在服务端；返回前端时脱敏：显示首 4 位 + **** + 末 4 位。
// - 配置变更通过受保护的 Admin API (ADMIN_TOKEN) 进行。
//
// 读取优先级：运行时 store > 环境变量回退

// ── 脱敏工具 ─────────────────────────────────────────────────────────

/** 脱敏 API key：显示首 4 位 + **** + 末 4 位 */
export function maskKey(key: string): string {
  if (key.length <= 8) return key.slice(0, 2) + "****";
  return key.slice(0, 4) + "****" + key.slice(-4);
}

// ── 环境变量回退 ─────────────────────────────────────────────────────

function envFallback(key: string | undefined, defaultValue: string): string {
  return key != null && key.length > 0 ? key : defaultValue;
}

function buildEnvMiMoConfig(): MiMoConfig {
  return {
    baseUrl: envFallback(
      process.env.MIMO_BASE_URL,
      "https://api.volcengine.com/v1",
    ),
    apiKey: process.env.MIMO_API_KEY ?? "",
    model: envFallback(process.env.MIMO_MODEL, "mimo-v1"),
    fps: Number(process.env.MIMO_FPS) || 30,
    mediaResolution: envFallback(
      process.env.MIMO_MEDIA_RESOLUTION,
      "1080p",
    ),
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
      "https://api.volcengine.com/v1",
    ),
    apiKey: process.env.SEEDANCE_API_KEY ?? "",
    model: envFallback(process.env.SEEDANCE_MODEL, "seedance-v1"),
    duration: Number(process.env.SEEDANCE_DURATION) || 10,
    ratio: envFallback(process.env.SEEDANCE_RATIO, "16:9"),
    quality: (process.env.SEEDANCE_QUALITY as "low" | "medium" | "high") || "high",
  };
}

// ── Store ─────────────────────────────────────────────────────────────

interface ConfigStore {
  mimo: MiMoConfig | null;
  deepseek: DeepSeekConfig | null;
  seedance: SeedanceConfig | null;
}

const store: ConfigStore = {
  mimo: null,
  deepseek: null,
  seedance: null,
};

// ── 对外接口 ─────────────────────────────────────────────────────────

/** 获取 MiMo 配置：优先运行时，回退 .env */
export function getMiMoConfig(): MiMoConfig {
  return store.mimo ?? buildEnvMiMoConfig();
}

/** 获取 DeepSeek 配置：优先运行时，回退 .env */
export function getDeepSeekConfig(): DeepSeekConfig {
  return store.deepseek ?? buildEnvDeepSeekConfig();
}

/** 获取 Seedance 配置：优先运行时，回退 .env */
export function getSeedanceConfig(): SeedanceConfig {
  return store.seedance ?? buildEnvSeedanceConfig();
}

/** 获取完整 AI 配置 */
export function getAiConfig(): AiConfig {
  return {
    mimo: getMiMoConfig(),
    deepseek: getDeepSeekConfig(),
    seedance: getSeedanceConfig(),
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
  };
}

/** 更新 MiMo 配置 */
export function setMiMoConfig(input: unknown): MiMoConfig {
  const parsed = MiMoConfigSchema.parse(input);
  store.mimo = parsed;
  return parsed;
}

/** 更新 DeepSeek 配置 */
export function setDeepSeekConfig(input: unknown): DeepSeekConfig {
  const parsed = DeepSeekConfigSchema.parse(input);
  store.deepseek = parsed;
  return parsed;
}

/** 更新 Seedance 配置 */
export function setSeedanceConfig(input: unknown): SeedanceConfig {
  const parsed = SeedanceConfigSchema.parse(input);
  store.seedance = parsed;
  return parsed;
}

/** 验证完整配置（用于测试或批量导入） */
export function validateAiConfig(input: unknown): AiConfig {
  return AiConfigSchema.parse(input);
}

/** 重置所有运行时配置（回退到 .env） */
export function resetRuntimeConfig(): void {
  store.mimo = null;
  store.deepseek = null;
  store.seedance = null;
}

/** 检测某个 provider 是否有键是通过运行时设置的（非仅 env） */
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
} {
  return {
    mimo: isMiMoConfigured(),
    deepseek: isDeepSeekConfigured(),
    seedance: isSeedanceConfigured(),
  };
}
