import { traceRun } from "./services/diagnostics";
import { registerReadiness } from "./services/readiness";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import cors from "@fastify/cors";
import fastifyMultipart from "@fastify/multipart";
import Fastify, { type FastifyError } from "fastify";
import {
  ContentBriefSchema,
  GeneratedTimelineSchema,
  GenerationOptionsSchema,
  MaterialAssetSchema,
  structureTemplates,
  ViralStructureSchema,
} from "@bod/shared";
import { renderTimeline } from "@bod/renderer";
import { ZodError } from "zod";
import { generatePlan } from "./pipeline/generate";
import { runAnalyzeSampleRoute } from "./pipeline/analyzeSampleRoute";
import {
  createAiProvider,
  createMockAiProvider,
  createSeedanceProviderByMode,
  type AiProvider,
  type AiProviderMode,
  type SeedanceProviderMode,
} from "./providers";
import {
  resolveAiProvider,
  resolveSeedanceProvider,
} from "./providers/resolveProviders";
import { getProviderConfigStatus } from "./config/runtimeConfigStore";
import { adminConfigRoutes } from "./routes/adminConfig";
import { creativeRoutes } from "./routes/creative";
import { agentRoutes } from "./routes/agent";
import { registerOwnership, requestOwner } from "./services/ownership";
import { protectedMode, registerSession } from "./services/session";
import { createVideoQuota, VideoQuotaError } from "./services/videoQuota";
import { materialRoutes } from "./routes/materials";
import { mediaRoutes } from "./routes/media";
import { projectRoutes } from "./routes/projects";
import { uploadRoutes } from "./routes/upload";
import { videoRoutes } from "./routes/video";
import { registerIdempotency } from "./services/idempotency";
import { metricsText } from "./services/observability";
import { randomUUID } from "node:crypto";
import { renderQueue } from "./services/workQueue";
import { beginSse } from "./services/sse";
import { providerRequestContext } from "./providers/requestContext";
import { WorkflowRepositoryError } from "./workflows/redisRepository";
import {
  adjustBodySchema,
  analyzeSampleBodySchema,
  generateBodySchema,
  renderStreamBodySchema,
} from "./schemas/jsonSchemas";

const RENDER_DIR = join(process.cwd(), "renders");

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
  aiProvider?: AiProviderMode | AiProvider;
  seedanceProvider?:
    | SeedanceProviderMode
    | import("./providers").SeedanceProvider;
}

function resolveAppAiProvider(options: CreateAppOptions): AiProvider {
  if (typeof options.aiProvider === "object" && options.aiProvider !== null) {
    return options.aiProvider;
  }
  if (options.aiProvider === "mock") {
    return createMockAiProvider();
  }
  if (options.aiProvider === "openai-compatible") {
    return createAiProvider("openai-compatible");
  }
  return resolveAiProvider();
}

function resolveAppSeedanceProvider(
  options: CreateAppOptions,
): import("./providers").SeedanceProvider {
  if (
    typeof options.seedanceProvider === "object" &&
    options.seedanceProvider !== null
  ) {
    return options.seedanceProvider;
  }
  if (options.seedanceProvider === "real") {
    return createSeedanceProviderByMode("real");
  }
  if (options.seedanceProvider === "mock") {
    return createSeedanceProviderByMode("mock");
  }
  return resolveSeedanceProvider();
}

export function createApp(options: CreateAppOptions = {}) {
  const app = Fastify({
    logger:
      process.env.NODE_ENV === "test"
        ? false
        : {
            level: process.env.LOG_LEVEL ?? "info",
            redact: [
              "req.headers.authorization",
              "req.headers.api-key",
              "req.headers.cookie",
              "apiKey",
              "config.apiKey",
            ],
          },
    genReqId: () => randomUUID(),
  });
  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
  });
  app.addHook("onRoute", (route) => {
    if (route.method !== "POST" || !/^\/api\/(creative|video|agent|generate|analyze|render)(\/|$)/.test(route.url)) return;
    const handler = route.handler;
    route.handler = async function (request, reply) {
      return traceRun(route.url, request.id, async () => handler.call(this, request, reply),
        (event) => request.log.info({ ...event, outcome: reply.statusCode >= 400 ? "failure" : event.outcome }, "bod.run"),
        request.id);
    };
  });
  const ready = registerReadiness(app);
  app.get("/metrics", async (_request, reply) =>
    reply.type("text/plain; version=0.0.4; charset=utf-8").send(metricsText() + `bod_ready ${Number(await ready())}\n`),
  );
  registerSession(app);
  registerOwnership(app);
  registerIdempotency(app);
  const videoQuota = createVideoQuota();
  app.addHook("onClose", async () => videoQuota.close());
  const streams = new Set<(reason: Error) => void>();
  app.addHook("preClose", async () => {
    for (const abort of streams) abort(new Error("Server shutting down"));
  });
  const useInjectedProviders =
    options.aiProvider !== undefined || options.seedanceProvider !== undefined;

  void app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? !protectedMode(),
  });

  void app.register(fastifyMultipart, {
    limits: { fileSize: 200 * 1024 * 1024 },
  });

  void app.register(uploadRoutes);
  void app.register(mediaRoutes);
  void app.register(projectRoutes);
  void app.register(adminConfigRoutes);
  void app.register(creativeRoutes);
  void app.register(agentRoutes);
  void app.register(materialRoutes);
  void app.register(videoRoutes, {
    seedance: useInjectedProviders
      ? videoQuota.wrap(resolveAppSeedanceProvider(options))
      : undefined,
    resolveSeedance: useInjectedProviders ? undefined : () => videoQuota.wrap(resolveSeedanceProvider()),
  });

  // unified error handler
  app.setErrorHandler(
    (error: FastifyError | ZodError | Error, _request, reply) => {
      if (error instanceof VideoQuotaError)
        return reply.code(error.statusCode).send({
          error: error.message,
          code: error.statusCode === 429 ? "VIDEO_QUOTA_EXHAUSTED" : "VIDEO_QUOTA_UNAVAILABLE",
        });
      if (error instanceof WorkflowRepositoryError) {
        if ([429, 503].includes(error.statusCode))
          reply.header("retry-after", error.retryAfter);
        return reply
          .code(error.statusCode)
          .send({ error: error.message, code: error.code });
      }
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
      const code =
        statusCode != null && statusCode >= 500
          ? "INTERNAL_ERROR"
          : "BAD_REQUEST";
      return reply
        .status(statusCode != null && statusCode >= 400 ? statusCode : 500)
        .send({
          error: error.message ?? "Internal server error",
          code,
        } satisfies ErrorResponse);
    },
  );

  // ---- routes -------------------------------------------------------------

  app.get("/health", async () => {
    const configured = getProviderConfigStatus();
    const activeProvider = useInjectedProviders
      ? resolveAppAiProvider(options)
      : resolveAiProvider();
    const activeSeedance = useInjectedProviders
      ? resolveAppSeedanceProvider(options)
      : resolveSeedanceProvider();
    return {
      ok: true,
      service: "ByteDanceOneDragon API",
      provider: activeProvider.name,
      seedance: activeSeedance.name,
      configured,
    };
  });

  app.get("/api/templates", async () => ({
    templates: structureTemplates,
  }));

  app.post(
    "/api/analyze-sample",
    { schema: { body: analyzeSampleBodySchema } },
    async (request) => {
      const { sampleName, templateId, durationSeconds, uploadedFileName } =
        request.body as {
          sampleName: string;
          templateId: string;
          durationSeconds?: number;
          uploadedFileName?: string;
        };

      return runAnalyzeSampleRoute({
        ownerId: requestOwner(request),
        sampleName,
        templateId,
        durationSeconds,
        uploadedFileName,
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
        const result = await generatePlan(resolveAppAiProvider(options), {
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
      const provider = resolveAppAiProvider(options);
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

      const stream = beginSse(reply);
      streams.add(stream.abort);
      const timer = setTimeout(
        () => stream.abort(new Error("Generation total timeout")),
        15 * 60_000,
      );
      timer.unref();
      const send = stream.send;
      try {
        await providerRequestContext.run(
          { signal: stream.signal, ownerId: requestOwner(request) },
          async () => {
            for await (const chunk of provider.generatePlanStream!(input)) {
              await send(chunk);
              if (chunk.type === "done" || chunk.type === "error") break;
            }
          },
        );
      } catch (error) {
        if (!stream.signal.aborted)
          await send({
            type: "error",
            payload: error instanceof Error ? error.message : "Stream error",
          });
      }

      clearTimeout(timer);
      streams.delete(stream.abort);
      stream.end();
    },
  );

  // ---- adjust ------------------------------------------------------------

  app.post(
    "/api/generate/adjust",
    { schema: { body: adjustBodySchema } },
    async (request, reply) => {
      const provider = resolveAppAiProvider(options);
      if (!provider.adjustPlan) {
        return reply.status(501).send({
          error: "Adjust not supported by current provider",
          code: "NOT_IMPLEMENTED",
        } satisfies ErrorResponse);
      }

      const body = request.body as {
        structure: unknown;
        brief: unknown;
        materials?: unknown[];
        options?: unknown;
        adjustments: Record<string, unknown>;
      };

      try {
        const result = await provider.adjustPlan({
          structure: ViralStructureSchema.parse(body.structure),
          brief: ContentBriefSchema.parse(body.brief),
          materials: Array.isArray(body.materials)
            ? body.materials.map((m) => MaterialAssetSchema.parse(m))
            : [],
          options: GenerationOptionsSchema.parse(body.options ?? {}),
          adjustments: body.adjustments as {
            hookStyle?: string;
            sellingPointOrder?: string[];
            packagingStyle?: string;
            pacing?: "slow" | "balanced" | "fast";
            endingExpression?: string;
          },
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

  // ---- rendering ----------------------------------------------------------

  app.post(
    "/api/render/stream",
    { schema: { body: renderStreamBodySchema } },
    async (request, reply) => {
      const body = request.body as { timeline: unknown };

      let timeline;
      try {
        timeline = GeneratedTimelineSchema.parse(body.timeline);
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.status(400).send(formatZodError(error));
        }
        throw error;
      }

      await mkdir(RENDER_DIR, { recursive: true });

      const outputPath = join(
        RENDER_DIR,
        `render-${timeline.id}-${Date.now()}.mp4`,
      );

      const stream = beginSse(reply);
      streams.add(stream.abort);
      const timer = setTimeout(
        () => stream.abort(new Error("Render total timeout")),
        15 * 60_000,
      );
      timer.unref();
      const send = stream.send;

      try {
        await send({ type: "start", timelineId: timeline.id });

        const result = await renderQueue.run(
          () =>
            renderTimeline({
              signal: stream.signal,
              timeline,
              outputPath,
              onProgress: (percent: number) => {
                void send({ type: "progress", percent }).catch(() => undefined);
              },
            }),
          stream.signal,
        );

        await send({
          type: "done",
          outputPath: result.outputPath,
          durationSeconds: result.durationSeconds,
        });
      } catch (error) {
        if (!stream.signal.aborted)
          await send({
            type: "error",
            payload: error instanceof Error ? error.message : "Render failed",
          });
      }

      clearTimeout(timer);
      streams.delete(stream.abort);
      stream.end();
    },
  );

  return app;
}
