import { createMockAiProvider } from "./mockProvider";
import { createOpenAiCompatibleProvider } from "./openAiCompatibleProvider";
import type { AiProvider } from "./types";

export type AiProviderMode = "mock" | "openai-compatible";

export function createAiProvider(mode: AiProviderMode = "mock"): AiProvider {
  if (mode === "openai-compatible") {
    return createOpenAiCompatibleProvider({
      baseUrl:
        process.env.OPENAI_COMPAT_BASE_URL ?? "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_COMPAT_API_KEY ?? "",
      textModel: process.env.OPENAI_COMPAT_TEXT_MODEL ?? "gpt-4.1-mini",
      visionModel: process.env.OPENAI_COMPAT_VISION_MODEL ?? "gpt-4.1-mini",
    });
  }

  return createMockAiProvider();
}

export * from "./types";
