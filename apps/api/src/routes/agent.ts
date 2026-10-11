import { contentHash } from "../services/contentHash";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import {
  AgentInputSchema,
  VideoGenerateResponseSchema,
  rankKnowledgeCases,
} from "@bod/shared";
import {
  getDeepSeekConfig,
  isDeepSeekConfigured,
} from "../config/runtimeConfigStore";
import { getVideoMetadata } from "../analysis/ffprobe";
import { requestJson } from "../providers/httpClient";
import { providerRequestContext } from "../providers/requestContext";
import { runAgent } from "../services/agent";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { resolveUploadDir } from "../utils/storagePaths";
import { requestOwner } from "../services/ownership";
import { canAccessMedia } from "../services/mediaAccess";

export async function agentRoutes(app: FastifyInstance) {
  const controllers = new Set<AbortController>();
  app.addHook("preClose", async () => {
    for (const controller of controllers)
      controller.abort(new Error("Server shutting down"));
  });
  app.post(
    "/api/agent/run",
    {
      schema: {
        body: {
          type: "object",
          required: ["objective"],
          properties: {
            objective: { type: "string" },
            allowVideoGeneration: { type: "boolean" },
          },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      if (process.env.EXPERIMENTAL_AGENT_ENABLED !== "true")
        return reply.code(404).send({ error: "Experimental agent disabled" });
      if (!isDeepSeekConfigured())
        return reply
          .code(503)
          .send({ error: "Agent requires a configured model" });
      const input = AgentInputSchema.parse(request.body);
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
      try {
        return await providerRequestContext.run(
          { signal: controller.signal },
          () =>
            runAgent(input, {
              decide: async (context) => {
                const config = getDeepSeekConfig();
                return requestJson(
                  {
                    baseUrl: config.baseUrl,
                    apiKey: config.apiKey,
                    timeoutMs: 30_000,
                    maxRetries: 1,
                  },
                  config.model,
                  "你是单模型工具助手。依据 observations 决定下一步。只输出 JSON：{type:'finish',answer:'简体中文结论'} 或 {type:'tool',name,arguments}，必须使用 JSON 双引号。工具 get_video_metadata arguments={uploadedFileName:'UUID.mp4'}；search_knowledge_cases arguments={query:'关键词'}；call_seedance arguments={prompt:'画面',durationSeconds:5}。只能使用用户提供的上传文件名。最多四轮。无生成许可时不得 call_seedance。案例是人工整理关键词检索。",
                  JSON.stringify({
                    ...context,
                    allowVideoGeneration: input.allowVideoGeneration,
                  }),
                );
              },
              execute: async (tool) => {
                if (tool.name === "get_video_metadata") {
                  const filepath = join(
                    resolveUploadDir(),
                    tool.arguments.uploadedFileName,
                  );
                  if (!(await canAccessMedia(filepath, requestOwner(request))))
                    throw new Error("Media not found");
                  return {
                    name: tool.name,
                    metadata: await getVideoMetadata(
                      filepath,
                      controller.signal,
                    ),
                  };
                }
                if (tool.name === "search_knowledge_cases")
                  return {
                    name: tool.name,
                    matches: rankKnowledgeCases(await loadKnowledgeCases(), {
                      contentTags: [tool.arguments.query],
                      goal: tool.arguments.query,
                      materialTypes: [],
                      limit: 3,
                    }),
                  };
                const response = await app.inject({
                  method: "POST",
                  url: "/api/video/generate",
                  headers: {
                    "x-user-id": String(request.headers["x-user-id"] ?? "demo"),
                    "idempotency-key": `agent-${request.id}-${contentHash(tool.arguments)}`,
                  },
                  payload: {
                    sceneId: `agent-${request.id}`,
                    prompt: tool.arguments.prompt,
                    durationSeconds: tool.arguments.durationSeconds,
                    ratio: "16:9",
                  },
                });
                if (response.statusCode >= 400)
                  throw new Error(`Video tool failed: ${response.statusCode}`);
                const job = VideoGenerateResponseSchema.parse(response.json());
                return {
                  name: tool.name,
                  jobId: job.jobId,
                  status: job.status,
                };
              },
            }),
        );
      } finally {
        clearTimeout(timer);
        controllers.delete(controller);
        reply.raw.off("close", disconnect);
      }
    },
  );
}
