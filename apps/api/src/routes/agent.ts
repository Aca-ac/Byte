import { linkRun } from "../services/diagnostics";
import { contentHash } from "../services/contentHash";
import type { FastifyInstance } from "fastify";
import {
  AgentInputSchema,
  VideoGenerateResponseSchema,
  type AgentRunRecord,
} from "@bod/shared";
import { isDeepSeekConfigured } from "../config/runtimeConfigStore";
import { providerRequestContext } from "../providers/requestContext";
import { runAgent } from "../services/agent";
import { createAgentDecide } from "../services/agentDecide";
import { createAgentToolExecutor } from "../services/agentToolRegistry";
import { agentRuleFallback } from "../services/agentFallback";
import { requestOwner } from "../services/ownership";
import { VideoQuotaError } from "../services/videoQuota";
import { agentDurableMode } from "../agent/config";
import { openDurableAgentQueue } from "../agent/queue";

const agentBodySchema = {
  type: "object",
  required: ["objective"],
  properties: {
    objective: { type: "string" },
    allowVideoGeneration: { type: "boolean" },
    maxPaidCalls: { type: "integer", minimum: 0, maximum: 8 },
    scene: {
      type: "object",
      required: ["id", "requiredAssetTypes", "visualNeed"],
      properties: {
        id: { type: "string" },
        requiredAssetTypes: { type: "array", items: { type: "string" } },
        visualNeed: { type: "string" },
      },
    },
    candidateMaterials: { type: "array", items: { type: "object" } },
  },
  additionalProperties: false,
} as const;

function publicRunView(record: AgentRunRecord) {
  return {
    runId: record.runId,
    ownerId: record.ownerId,
    status: record.status,
    round: record.round,
    result: record.result,
    observations: record.observations,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function agentRoutes(app: FastifyInstance) {
  const controllers = new Set<AbortController>();
  const durable = agentDurableMode()
    ? await openDurableAgentQueue((error) =>
        app.log.error({ err: error }, "Durable agent queue error"),
      )
    : undefined;
  app.addHook("preClose", async () => {
    for (const controller of controllers)
      controller.abort(new Error("Server shutting down"));
    await durable?.close();
  });

  app.post(
    "/api/agent/run",
    { schema: { body: agentBodySchema } },
    async (request, reply) => {
      if (process.env.EXPERIMENTAL_AGENT_ENABLED !== "true")
        return reply.code(404).send({ error: "Experimental agent disabled" });
      if (!isDeepSeekConfigured())
        return reply
          .code(503)
          .send({ error: "Agent requires a configured model" });
      const input = AgentInputSchema.parse(request.body);
      const owner = requestOwner(request);
      const controller = new AbortController();
      controllers.add(controller);
      const timer = setTimeout(
        () => controller.abort(new Error("Agent time budget exceeded")),
        90_000,
      );
      const disconnect = () => {
        if (!reply.raw.writableEnded)
          controller.abort(new Error("Agent client disconnected"));
      };
      reply.raw.once("close", disconnect);
      const executor = createAgentToolExecutor({
        input,
        owner,
        signal: controller.signal,
        requestId: request.id,
        submitVideo: async (args) => {
          const response = await app.inject({
            method: "POST",
            url: "/api/video/generate",
            headers: {
              "x-user-id": String(request.headers["x-user-id"] ?? "demo"),
              ...(request.headers.cookie ? { cookie: request.headers.cookie } : {}),
              "idempotency-key": `agent-${request.id}-${contentHash(args)}`,
            },
            payload: {
              sceneId: `agent-${request.id}`,
              prompt: args.prompt,
              durationSeconds: args.durationSeconds,
              ratio: "16:9",
            },
          });
          if (response.statusCode === 429 && response.json().code === "VIDEO_QUOTA_EXHAUSTED")
            throw new VideoQuotaError(429, "Daily video generation quota exhausted");
          if (response.statusCode === 503 && response.json().code === "VIDEO_QUOTA_UNAVAILABLE")
            throw new VideoQuotaError(503, "Video quota service unavailable");
          if (response.statusCode >= 400)
            throw new Error(`Video tool failed: ${response.statusCode}`);
          const job = VideoGenerateResponseSchema.parse(response.json());
          return { jobId: job.jobId, status: job.status };
        },
      });
      try {
        return await providerRequestContext.run(
          { signal: controller.signal },
          () =>
            runAgent(input, {
              decide: createAgentDecide(input),
              execute: executor.execute,
              fallback: async () => agentRuleFallback(input),
            }),
        );
      } finally {
        clearTimeout(timer);
        controllers.delete(controller);
        reply.raw.off("close", disconnect);
      }
    },
  );

  app.post(
    "/api/agent/runs",
    { schema: { body: agentBodySchema } },
    async (request, reply) => {
      if (process.env.EXPERIMENTAL_AGENT_ENABLED !== "true")
        return reply.code(404).send({ error: "Experimental agent disabled" });
      if (!isDeepSeekConfigured())
        return reply
          .code(503)
          .send({ error: "Agent requires a configured model" });
      if (!durable)
        return reply
          .code(501)
          .send({ error: "Durable agent requires AGENT_BACKEND=redis" });
      const input = AgentInputSchema.parse(request.body);
      const record = await durable.repository.submit(input, requestOwner(request));
      linkRun(record.runId);
      void durable.queue
        .dispatch()
        .catch((error: unknown) =>
          request.log.error({ err: error }, "Agent outbox publication deferred"),
        );
      return reply.code(202).send(publicRunView(record));
    },
  );

  app.get("/api/agent/runs/:id", async (request, reply) => {
    if (!durable)
      return reply
        .code(501)
        .send({ error: "Durable agent requires AGENT_BACKEND=redis" });
    const { id } = request.params as { id: string };
    const record = await durable.repository.get(id, requestOwner(request));
    if (!record)
      return reply.code(404).send({ error: "Agent run not found", code: "NOT_FOUND" });
    return publicRunView(record);
  });
}
