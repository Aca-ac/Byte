import cors from "@fastify/cors";
import fastifyMultipart from "@fastify/multipart";
import Fastify, { type FastifyError } from "fastify";
import {
  ContentBriefSchema,
  GenerationOptionsSchema,
  MaterialAssetSchema,
  structureTemplates,
  TemplateIdSchema,
  ViralStructureSchema,
} from "@bod/shared";
import { ZodError } from "zod";
import { analyzeSample, generatePlan } from "./pipeline/generate";
import { createAiProvider, type AiProviderMode } from "./providers";
import { uploadRoutes } from "./routes/upload";
import {
  analyzeSampleBodySchema,
  generateBodySchema,
} from "./schemas/jsonSchemas";

// ---- unified error response ------------------------------------------------

interface ErrorResponse {
  error: string;
  code: string;
  details?: unknown;
}

function formatZodError(error: ZodError): ErrorResponse {
  return {
    error: "Request validation failed",
    code: "ZOD_VALIDATION_ERROR",
    details: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  };
}

// ---- app factory -----------------------------------------------------------

interface CreateAppOptions {
  aiProvider?: AiProviderMode;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = Fastify({ logger: false });
  const provider = createAiProvider(
    options.aiProvider ??
      (process.env.AI_PROVIDER as AiProviderMode) ??
      "mock",
  );

  void app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? true,
  });

  void app.register(fastifyMultipart, {
    limits: { fileSize: 200 * 1024 * 1024 },
  });

  void app.register(uploadRoutes);

  // unified error handler
  app.setErrorHandler((error: FastifyError | ZodError | Error, _request, reply) => {
    // Fastify schema validation errors
    if ("validation" in error && error.validation) {
      return reply.status(400).send({
        error: "Request validation failed",
        code: "VALIDATION_ERROR",
        details: error.validation.map(
          (e: { instancePath?: string; message?: string }) => ({
            path: e.instancePath || "/",
            message: e.message ?? "Invalid input",
          }),
        ),
      } satisfies ErrorResponse);
    }

    // Zod validation errors thrown from handlers
    if (error instanceof ZodError) {
      return reply.status(400).send(formatZodError(error));
    }

    // unexpected errors
    const statusCode =
      "statusCode" in error ? (error.statusCode as number) : undefined;
    const code = statusCode != null && statusCode >= 500 ? "INTERNAL_ERROR" : "BAD_REQUEST";
    return reply.status(statusCode != null && statusCode >= 400 ? statusCode : 500).send({
      error: error.message ?? "Internal server error",
      code,
    } satisfies ErrorResponse);
  });

  // ---- routes -------------------------------------------------------------

  app.get("/health", async () => ({
    ok: true,
    service: "ByteDanceOneDragon API",
    provider: provider.name,
  }));

  app.get("/api/templates", async () => ({
    templates: structureTemplates,
  }));

  app.post(
    "/api/analyze-sample",
    { schema: { body: analyzeSampleBodySchema } },
    async (request) => {
      const { sampleName, templateId, durationSeconds } = request.body as {
        sampleName: string;
        templateId: string;
        durationSeconds?: number;
      };

      return analyzeSample(provider, {
        sampleName,
        templateId: TemplateIdSchema.parse(templateId),
        durationSeconds,
      });
    },
  );

  app.post(
    "/api/generate",
    { schema: { body: generateBodySchema } },
    async (request, reply) => {
      const body = request.body as {
        structure: unknown;
        brief: unknown;
        materials?: unknown[];
        options?: unknown;
      };

      try {
        const result = await generatePlan(provider, {
          structure: ViralStructureSchema.parse(body.structure),
          brief: ContentBriefSchema.parse(body.brief),
          materials: Array.isArray(body.materials)
            ? body.materials.map((m) => MaterialAssetSchema.parse(m))
            : [],
          options: GenerationOptionsSchema.parse(body.options ?? {}),
        });
        return result;
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.status(400).send(formatZodError(error));
        }
        throw error;
      }
    },
  );

  // ---- streaming --------------------------------------------------------

  app.post(
    "/api/generate/stream",
    { schema: { body: generateBodySchema } },
    async (request, reply) => {
      if (!provider.generatePlanStream) {
        return reply.status(501).send({
          error: "Streaming not supported by current provider",
          code: "NOT_IMPLEMENTED",
        } satisfies ErrorResponse);
      }

      const body = request.body as {
        structure: unknown;
        brief: unknown;
        materials?: unknown[];
        options?: unknown;
      };

      const input = {
        structure: ViralStructureSchema.parse(body.structure),
        brief: ContentBriefSchema.parse(body.brief),
        materials: Array.isArray(body.materials)
          ? body.materials.map((m) => MaterialAssetSchema.parse(m))
          : [],
        options: GenerationOptionsSchema.parse(body.options ?? {}),
      };

      reply.raw.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });

      const send = (chunk: unknown) => {
        reply.raw.write(`data: ${JSON.stringify(chunk)}\n\n`);
      };

      try {
        for await (const chunk of provider.generatePlanStream(input)) {
          send(chunk);
          if (chunk.type === "done" || chunk.type === "error") break;
        }
      } catch (error) {
        send({
          type: "error",
          payload:
            error instanceof Error ? error.message : "Stream error",
        });
      }

      reply.raw.end();
    },
  );

  return app;
}
