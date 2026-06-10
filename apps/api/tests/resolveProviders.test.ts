import { afterEach, describe, expect, it } from "vitest";
import { resetRuntimeConfig, setDeepSeekConfig } from "../src/config/runtimeConfigStore";
import { resolveAiProvider } from "../src/providers/resolveProviders";

describe("resolveAiProvider", () => {
  afterEach(() => {
    resetRuntimeConfig();
    delete process.env.AI_PROVIDER;
    delete process.env.OPENAI_COMPAT_API_KEY;
  });

  it("returns mock provider when no keys configured", () => {
    const provider = resolveAiProvider();
    expect(provider.name).toBe("mock");
  });

  it("returns deepseek provider when runtime key is configured", () => {
    setDeepSeekConfig({
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "test-key",
      model: "deepseek-chat",
    });
    const provider = resolveAiProvider();
    expect(provider.name).toBe("deepseek");
  });
});
