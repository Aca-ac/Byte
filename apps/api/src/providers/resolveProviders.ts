import {
  isDeepSeekConfigured,
  isMiMoConfigured,
  isSeedanceConfigured,
} from "../config/runtimeConfigStore";
import { createDeepSeekAiProvider } from "./deepseekAiProvider";
import { createMockAiProvider } from "./mockProvider";
import { createMockMiMoProvider } from "./mockMimoProvider";
import { createMockDeepSeekProvider } from "./mockDeepseekProvider";
import { createMockSeedanceProvider } from "./mockSeedanceProvider";
import { createMiMoProvider } from "./mimoProvider";
import { createDeepSeekProvider } from "./deepseekProvider";
import { createSeedanceProvider } from "./seedanceProvider";
import {
  createOpenAiCompatibleProvider,
  type AiProviderMode,
} from "./index";
import type { AiProvider, DeepSeekProvider, MiMoProvider, SeedanceProvider } from "./types";

/** 解析主流程 AiProvider：优先 DeepSeek，其次 openai-compatible，最后 mock */
export function resolveAiProvider(): AiProvider {
  if (isDeepSeekConfigured()) {
    return createDeepSeekAiProvider();
  }

  const envMode = process.env.AI_PROVIDER as AiProviderMode | undefined;
  if (envMode === "openai-compatible" && process.env.OPENAI_COMPAT_API_KEY) {
    return createOpenAiCompatibleProvider({
      baseUrl:
        process.env.OPENAI_COMPAT_BASE_URL ?? "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_COMPAT_API_KEY,
      textModel: process.env.OPENAI_COMPAT_TEXT_MODEL ?? "gpt-4.1-mini",
      visionModel: process.env.OPENAI_COMPAT_VISION_MODEL ?? "gpt-4.1-mini",
    });
  }

  return createMockAiProvider();
}

/** MiMo 已配置时返回真实 provider，否则 undefined */
export function getMiMoProviderIfConfigured(): MiMoProvider | undefined {
  if (!isMiMoConfigured()) return undefined;
  return createMiMoProvider();
}

/** DeepSeek 已配置时返回真实 provider，否则 mock */
export function resolveDeepSeekProvider(): DeepSeekProvider {
  if (isDeepSeekConfigured()) {
    return createDeepSeekProvider();
  }
  return createMockDeepSeekProvider();
}

/** MiMo 已配置时返回真实 provider，否则 mock */
export function resolveMiMoProvider(): MiMoProvider {
  if (isMiMoConfigured()) {
    return createMiMoProvider();
  }
  return createMockMiMoProvider();
}

/** Seedance 已配置时返回真实 provider，否则 mock */
export function resolveSeedanceProvider(): SeedanceProvider {
  if (isSeedanceConfigured()) {
    return createSeedanceProvider();
  }
  return createMockSeedanceProvider();
}
