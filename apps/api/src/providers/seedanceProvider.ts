import { getSeedanceConfig } from "../config/runtimeConfigStore";
import { contentHash } from "../services/contentHash";
import type { HttpClientConfig } from "./httpClient";
import {
  buildArkSeedancePrompt,
  createArkSeedanceTask,
  queryArkSeedanceTask,
  toSeedanceTaskStatus,
  type ArkSeedanceContentPart,
} from "./arkSeedanceClient";
import type {
  SeedanceProvider,
  SeedanceGenerationInput,
  SeedanceTaskStatus,
} from "./types";
import { SeedanceTaskStatusSchema } from "./types";

// ── Seedance Provider（火山方舟 Ark 官方 API）────────────────────
// 创建：POST /api/v3/contents/generations/tasks
// 查询：GET  /api/v3/contents/generations/tasks/{id}
// 文档模型：doubao-seedance-1-5-pro-251215

function buildConfig(): {
  http: HttpClientConfig;
  model: string;
  duration: number;
  ratio: string;
  cameraFixed: boolean;
  watermark: boolean;
} {
  const config = getSeedanceConfig();
  return {
    http: {
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      timeoutMs: 120_000,
      maxRetries: 3,
    },
    model: config.model,
    duration: config.duration,
    ratio: config.ratio,
    cameraFixed: config.cameraFixed,
    watermark: config.watermark,
  };
}

function buildContentParts(
  input: SeedanceGenerationInput,
  config: ReturnType<typeof buildConfig>,
): ArkSeedanceContentPart[] {
  const text = buildArkSeedancePrompt(input.prompt, {
    durationSeconds: input.durationSeconds ?? config.duration,
    ratio: input.ratio || config.ratio,
    cameraFixed: config.cameraFixed,
    watermark: config.watermark,
  });

  const content: ArkSeedanceContentPart[] = [{ type: "text", text }];

  if (input.imageUrl) {
    content.push({
      type: "image_url",
      image_url: { url: input.imageUrl },
    });
  }

  return content;
}

export function createSeedanceProvider(): SeedanceProvider {
  return {
    name: "seedance",
    get cacheIdentity() {
      return contentHash(getSeedanceConfig());
    },

    async createTask(
      input: SeedanceGenerationInput,
    ): Promise<SeedanceTaskStatus> {
      const config = buildConfig();

      if (!config.http.apiKey) {
        throw new Error(
          "SEEDANCE_API_KEY (ARK API Key) is required. Set it in .env or via Admin API.",
        );
      }

      const data = await createArkSeedanceTask(
        config.http,
        config.model,
        buildContentParts(input, config),
      );

      return SeedanceTaskStatusSchema.parse(toSeedanceTaskStatus(data));
    },

    async pollTask(taskId: string): Promise<SeedanceTaskStatus> {
      const config = buildConfig();

      if (!config.http.apiKey) {
        throw new Error(
          "SEEDANCE_API_KEY (ARK API Key) is required. Set it in .env or via Admin API.",
        );
      }

      const data = await queryArkSeedanceTask(config.http, taskId);
      return SeedanceTaskStatusSchema.parse(toSeedanceTaskStatus(data));
    },
  };
}
