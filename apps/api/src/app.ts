import cors from "@fastify/cors";
import Fastify from "fastify";
import {
  ContentBriefSchema,
  GenerationOptionsSchema,
  MaterialAssetSchema,
  structureTemplates,
  TemplateIdSchema,
  ViralStructureSchema,
} from "@bod/shared";
import { analyzeSample, generatePlan } from "./pipeline/generate";
import { createAiProvider, type AiProviderMode } from "./providers";

interface CreateAppOptions {
  aiProvider?: AiProviderMode;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = Fastify({ logger: false });
  const provider = createAiProvider(
    options.aiProvider ?? (process.env.AI_PROVIDER as AiProviderMode) ?? "mock",
  );

  app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? true,
  });

  app.get("/health", async () => ({
    ok: true,
    service: "ByteDanceOneDragon API",
    provider: provider.name,
  }));

  app.get("/api/templates", async () => ({
    templates: structureTemplates,
  }));

  app.post("/api/analyze-sample", async (request, reply) => {
    const body = request.body as Record<string, unknown>;
    const input = {
      sampleName: String(body.sampleName ?? ""),
      templateId: TemplateIdSchema.parse(body.templateId),
      durationSeconds:
        typeof body.durationSeconds === "number"
          ? body.durationSeconds
          : undefined,
    };

    try {
      return await analyzeSample(provider, input);
    } catch (error) {
      return reply.status(400).send({
        error:
          error instanceof Error
            ? error.message
            : "Invalid sample analysis request",
      });
    }
  });

  app.post("/api/generate", async (request, reply) => {
    const body = request.body as Record<string, unknown>;
    try {
      const result = await generatePlan(provider, {
        structure: ViralStructureSchema.parse(body.structure),
        brief: ContentBriefSchema.parse(body.brief),
        materials: Array.isArray(body.materials)
          ? body.materials.map((material) =>
              MaterialAssetSchema.parse(material),
            )
          : [],
        options: GenerationOptionsSchema.parse(body.options ?? {}),
      });
      return result;
    } catch (error) {
      return reply.status(400).send({
        error:
          error instanceof Error ? error.message : "Invalid generation request",
      });
    }
  });

  return app;
}
