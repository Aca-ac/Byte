import { linkRun } from "../services/diagnostics";
import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import {
  ContentBriefSchema,
  CreativeQuestionSetSchema,
  ExecutablePlanSchema,
  MaterialAssetSchema,
  MaterialDiagnosisSchema,
  StoryboardDraftSchema,
  ViralStructureSchema,
  cleanDisplayText,
  type ContentBrief,
  type MaterialAsset,
  type ViralStructure,
  CreativeStreamEventSchema,
  PlanningMemorySchema,
} from "@bod/shared";
import {
  getDeepSeekConfig,
  isDeepSeekConfigured,
} from "../config/runtimeConfigStore";
import {
  buildCreativePipelineWithOptionalAi,
  buildDiagnosisWithOptionalAi,
  buildExecutablePlanWithOptionalAi,
  buildStoryboardWithOptionalAi,
} from "../pipeline/creativeWithAi";
import { coerceBriefCompletion } from "../providers/coerceModelOutput";
import { requestJson } from "../providers/httpClient";
import { providerRequestContext } from "../providers/requestContext";
import { beginSse } from "../services/sse";
import { requestOwner } from "../services/ownership";
import { planningDurableMode } from "../planning/config";
import { openDurablePlanningQueue } from "../planning/queue";
import { servePlanningEvents } from "../planning/events";
import type { PlanningRunRecord } from "@bod/shared";

const genericBodySchema = {
  type: "object",
  additionalProperties: true,
} as const;

function formatZodError(error: ZodError) {
  return {
    error: "Request validation failed",
    code: "ZOD_VALIDATION_ERROR",
    details: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  };
}

function readMaterials(input: unknown) {
  return Array.isArray(input)
    ? input.map((item) => MaterialAssetSchema.parse(item))
    : [];
}

function readPlanningInput(body: {
  structure: unknown;
  brief: unknown;
  materials?: unknown[];
  memory?: unknown;
}) {
  return {
    structure: ViralStructureSchema.parse(body.structure),
    brief: ContentBriefSchema.parse(body.brief),
    materials: readMaterials(body.materials),
    memory: PlanningMemorySchema.optional().parse(body.memory),
  };
}

function publicPlanningRunView(record: PlanningRunRecord) {
  return {
    runId: record.runId,
    ownerId: record.ownerId,
    status: record.status,
    result: record.result,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function textOrEmpty(value: unknown): string {
  return typeof value === "string" ? cleanDisplayText(value) : "";
}

function buildSourceText(input: {
  structure: ViralStructure;
  materials: MaterialAsset[];
  title: string;
  keyMessage: string;
}): string {
  const slotHints = input.structure.slots
    .slice(0, 4)
    .map((slot) => cleanDisplayText(slot.role))
    .filter(Boolean);
  const materialHints = input.materials
    .slice(0, 4)
    .flatMap((material) => [material.label, ...material.tags])
    .map((item) => cleanDisplayText(item))
    .filter(Boolean);
  const hints = [...slotHints, ...materialHints];
  if (hints.length > 0) return hints.join("、");
  return `${input.title}、${input.keyMessage}`;
}

function completeBrief(input: {
  structure: ViralStructure;
  brief: Partial<ContentBrief> & Record<string, unknown>;
  materials: MaterialAsset[];
}) {
  const title =
    textOrEmpty(input.brief.title) ||
    cleanDisplayText(input.structure.title, { fallback: "未命名创作主题" });
  const keyMessage =
    textOrEmpty(input.brief.keyMessage) ||
    `围绕「${title}」提炼一个能被短视频观众快速理解的核心记忆点。`;
  const titleContext = `${title} ${keyMessage}`;
  const isCampus = /校园|大学|学生|夜市|操场/.test(titleContext);
  const isLocalLife = input.structure.templateId === "local-life-record";

  const audience =
    textOrEmpty(input.brief.audience) ||
    (isCampus
      ? "喜欢校园生活记录和城市散步的大学生"
      : isLocalLife
        ? "关注附近生活方式和真实探店体验的本地用户"
        : "对该主题已有兴趣、愿意停留了解细节的目标用户");
  const goal =
    textOrEmpty(input.brief.goal) ||
    (isCampus
      ? "让观众产生想去逛一次、约朋友一起慢下来的兴趣"
      : `让观众对「${title}」产生兴趣并愿意继续了解`);
  const sourceText =
    textOrEmpty(input.brief.sourceText) ||
    buildSourceText({
      structure: input.structure,
      materials: input.materials,
      title,
      keyMessage,
    });

  const completed = ContentBriefSchema.parse({
    id:
      textOrEmpty(input.brief.id) ||
      `brief-${input.structure.templateId}-${Date.now()}`,
    templateId: input.brief.templateId ?? input.structure.templateId,
    title,
    audience,
    goal,
    keyMessage,
    sourceText,
    constraints: Array.isArray(input.brief.constraints)
      ? input.brief.constraints
          .map((item) => cleanDisplayText(String(item)))
          .filter(Boolean)
      : [],
  });

  const assumptions = [
    "根据创作主题、参考结构槽位和已上传素材补全空白字段。",
    isCampus
      ? "主题包含校园/夜市语义，默认面向校园生活记录受众。"
      : "未识别到更细分受众时，默认面向对主题已有兴趣的短视频观众。",
  ];

  return { brief: completed, assumptions };
}

function buildBriefCompletionPrompt(input: {
  structure: ViralStructure;
  brief: Partial<ContentBrief> & Record<string, unknown>;
  materials: MaterialAsset[];
}) {
  return [
    "你是短视频结构迁移工作台的创作简报补全助手。",
    "请基于参考视频结构、用户已输入字段和已导入素材，补全 ContentBrief。",
    '必须返回 JSON：{ "brief": ContentBrief, "assumptions": string[] }。',
    "约束：",
    "- 保留用户已经填写的有效字段，不要改写。",
    "- 缺失字段要结合参考结构和素材语义补全，避免通用模板话术。",
    "- brief.id 和 brief.templateId 必须保留或补齐。",
    "- sourceText 应总结可用于生成的素材关键词、CTA 或证明点。",
    "",
    `参考结构：${JSON.stringify({
      id: input.structure.id,
      title: input.structure.title,
      templateId: input.structure.templateId,
      sampleSummary: input.structure.sampleSummary,
      slots: input.structure.slots.map((slot) => ({
        id: slot.id,
        role: slot.role,
        beat: slot.beat,
        visualNeed: slot.visualNeed,
        requiredAssetTypes: slot.requiredAssetTypes,
      })),
    })}`,
    `当前 brief：${JSON.stringify(input.brief)}`,
    `已导入素材：${JSON.stringify(
      input.materials.map((material) => ({
        id: material.id,
        type: material.type,
        label: material.label,
        description: material.description,
        tags: material.tags,
        usableForSlotIds: material.usableForSlotIds,
      })),
    )}`,
  ].join("\n");
}

async function completeBriefWithOptionalAi(input: {
  structure: ViralStructure;
  brief: Partial<ContentBrief> & Record<string, unknown>;
  materials: MaterialAsset[];
}) {
  const fallback = completeBrief(input);
  if (!isDeepSeekConfigured()) return fallback;

  const config = getDeepSeekConfig();
  try {
    const result = await requestJson(
      {
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        timeoutMs: 60_000,
        maxRetries: 2,
      },
      config.model,
      "你只输出严格 JSON，不输出 Markdown。输出必须符合给定 ContentBrief schema。",
      buildBriefCompletionPrompt(input),
    );
    const coerced = coerceBriefCompletion(result, {
      brief: fallback.brief,
      assumptions: ["AI 已根据参考结构和已导入素材补全创作简报。"],
    });
    return {
      brief: coerced.brief,
      assumptions: coerced.assumptions,
    };
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "AI completion failed";
    return {
      ...fallback,
      assumptions: [
        `AI brief completion fallback: ${reason}`,
        ...fallback.assumptions,
      ],
    };
  }
}

export async function creativeRoutes(app: FastifyInstance) {
  const streams = new Set<(reason: Error) => void>();
  const planningStreams = new Set<() => void>();
  const durable = planningDurableMode()
    ? await openDurablePlanningQueue((error) =>
        app.log.error({ err: error }, "Durable planning queue error"),
      )
    : undefined;
  app.addHook("preClose", async () => {
    for (const abort of streams) abort(new Error("Server shutting down"));
    for (const end of planningStreams) end();
    await durable?.close();
  });
  app.post(
    "/api/creative/pipeline/stream",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      const body = request.body as {
        structure: unknown;
        brief: unknown;
        materials?: unknown[];
        memory?: unknown;
      };
      const input = {
        structure: ViralStructureSchema.parse(body.structure),
        brief: ContentBriefSchema.parse(body.brief),
        materials: readMaterials(body.materials),
        memory: PlanningMemorySchema.optional().parse(body.memory),
      };
      const stream = beginSse(reply);
      streams.add(stream.abort);
      const timer = setTimeout(
        () => stream.abort(new Error("Creative request total timeout")),
        15 * 60_000,
      );
      timer.unref();
      const send = async (event: unknown) =>
        stream.send(CreativeStreamEventSchema.parse(event));
      try {
        const result = await providerRequestContext.run(
          { signal: stream.signal },
          () => buildCreativePipelineWithOptionalAi(input, send),
        );
        request.log.info(
          {
            runId: result.run.id,
            requestId: request.id,
            status: result.run.status,
          },
          "Creative run completed",
        );
        await send({ type: "result", payload: result });
        await send({ type: "done" });
      } catch (error) {
        if (!stream.signal.aborted)
          await send({
            type: "error",
            payload: error instanceof Error ? error.message : "Stream failed",
          });
      } finally {
        clearTimeout(timer);
        streams.delete(stream.abort);
        stream.end();
      }
    },
  );
  app.post(
    "/api/creative/questions",
    { schema: { body: genericBodySchema } },
    async (request) => {
      const body = request.body as {
        brief?: { audience?: string; goal?: string; keyMessage?: string };
        materials?: unknown[];
      };
      const questions = [];
      if (!body.brief?.audience?.trim()) {
        questions.push({
          id: "q-audience",
          question: "这个视频最先要说服谁？",
          options: [
            { label: "附近潜在顾客", value: "local-customers" },
            { label: "已有粉丝", value: "existing-followers" },
          ],
          allowCustom: true,
          reason: "目标用户会影响开头、证明和结尾行动。",
        });
      }
      if (!body.brief?.goal?.trim()) {
        questions.push({
          id: "q-goal",
          question: "观众看完后最希望你做什么？",
          options: [
            { label: "到店或下单", value: "conversion" },
            { label: "收藏或关注", value: "save-follow" },
          ],
          allowCustom: true,
          reason: "视频目标决定 CTA 和素材优先级。",
        });
      }
      if (
        !body.brief?.keyMessage?.trim() ||
        (body.materials?.length ?? 0) === 0
      ) {
        questions.push({
          id: "q-proof",
          question: "哪条素材或卖点最能证明价值？",
          options: [
            { label: "使用效果", value: "result" },
            { label: "价格或优惠", value: "offer" },
          ],
          allowCustom: true,
          reason: "证明素材会影响中段分镜和缺口处理。",
        });
      }
      return CreativeQuestionSetSchema.parse({
        questions: questions.slice(0, 3),
        assumptions:
          questions.length === 0 ? ["信息已足够，可直接进入分镜草案。"] : [],
      });
    },
  );

  app.post(
    "/api/creative/brief-completion",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const body = request.body as {
          structure: unknown;
          brief?: Record<string, unknown>;
          materials?: unknown[];
        };
        return await completeBriefWithOptionalAi({
          structure: ViralStructureSchema.parse(body.structure),
          brief: body.brief ?? {},
          materials: readMaterials(body.materials),
        });
      } catch (error) {
        if (error instanceof ZodError)
          return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );

  app.post(
    "/api/creative/pipeline",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const body = request.body as {
          structure: unknown;
          brief: unknown;
          materials?: unknown[];
          memory?: unknown;
        };
        return await buildCreativePipelineWithOptionalAi({
          structure: ViralStructureSchema.parse(body.structure),
          brief: ContentBriefSchema.parse(body.brief),
          materials: readMaterials(body.materials),
          memory: PlanningMemorySchema.optional().parse(body.memory),
        });
      } catch (error) {
        if (error instanceof ZodError)
          return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );

  app.post(
    "/api/creative/pipeline/async",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      if (!durable)
        return reply
          .code(501)
          .send({ error: "Async planning requires PLANNING_BACKEND=redis" });
      try {
        const body = request.body as {
          structure: unknown;
          brief: unknown;
          materials?: unknown[];
          memory?: unknown;
        };
        const input = readPlanningInput(body);
        const key = request.headers["idempotency-key"];
        if (
          key !== undefined &&
          (typeof key !== "string" || !/^[\w-]{1,128}$/.test(key))
        )
          return reply
            .code(400)
            .send({ error: "Invalid idempotency key", code: "BAD_REQUEST" });
        const record = await durable.repository.submit(
          input,
          requestOwner(request),
          key as string | undefined,
        );
        linkRun(record.runId);
        void durable.queue
          .dispatch()
          .catch((error: unknown) =>
            request.log.error(
              { err: error },
              "Planning outbox publication deferred",
            ),
          );
        return reply.code(202).send(publicPlanningRunView(record));
      } catch (error) {
        if (error instanceof ZodError)
          return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );

  app.get("/api/creative/runs/:id", async (request, reply) => {
    if (!durable)
      return reply
        .code(501)
        .send({ error: "Async planning requires PLANNING_BACKEND=redis" });
    const { id } = request.params as { id: string };
    const record = await durable.repository.get(id, requestOwner(request));
    if (!record)
      return reply
        .code(404)
        .send({ error: "Planning run not found", code: "NOT_FOUND" });
    return publicPlanningRunView(record);
  });

  app.get("/api/creative/runs/:id/events", async (request, reply) => {
    if (!durable)
      return reply
        .code(501)
        .send({ error: "Async planning requires PLANNING_BACKEND=redis" });
    const { id } = request.params as { id: string };
    return servePlanningEvents(
      durable.repository,
      id,
      requestOwner(request),
      request,
      reply,
      planningStreams,
    );
  });

  app.post(
    "/api/creative/storyboard",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const body = request.body as {
          structure: unknown;
          brief: unknown;
          materials?: unknown[];
        };
        return await buildStoryboardWithOptionalAi({
          structure: ViralStructureSchema.parse(body.structure),
          brief: ContentBriefSchema.parse(body.brief),
          materials: readMaterials(body.materials),
        });
      } catch (error) {
        if (error instanceof ZodError)
          return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );

  app.post(
    "/api/creative/diagnosis",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const body = request.body as {
          storyboard: unknown;
          materials?: unknown[];
          structure?: unknown;
          brief?: unknown;
        };
        const storyboard = StoryboardDraftSchema.parse(body.storyboard);
        const materials = readMaterials(body.materials);
        const structure = body.structure
          ? ViralStructureSchema.parse(body.structure)
          : undefined;
        const brief = body.brief
          ? ContentBriefSchema.parse(body.brief)
          : undefined;

        return await buildDiagnosisWithOptionalAi(
          storyboard,
          materials,
          structure && brief ? { structure, brief } : undefined,
        );
      } catch (error) {
        if (error instanceof ZodError)
          return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );

  app.post(
    "/api/creative/executable-plan",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const body = request.body as {
          storyboard: unknown;
          diagnosis: unknown;
          structure?: unknown;
          brief?: unknown;
          materials?: unknown[];
        };
        const storyboard = StoryboardDraftSchema.parse(body.storyboard);
        const diagnosis = MaterialDiagnosisSchema.parse(body.diagnosis);
        const structure = body.structure
          ? ViralStructureSchema.parse(body.structure)
          : undefined;
        const brief = body.brief
          ? ContentBriefSchema.parse(body.brief)
          : undefined;
        const materials = readMaterials(body.materials);

        return await buildExecutablePlanWithOptionalAi(
          storyboard,
          diagnosis,
          structure && brief ? { structure, brief, materials } : undefined,
        );
      } catch (error) {
        if (error instanceof ZodError)
          return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );

  app.post(
    "/api/creative/scenes/:sceneId/regenerate",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const { sceneId } = request.params as { sceneId: string };
        const body = request.body as {
          plan: unknown;
          patch?: { subtitleDraft?: string; visualDirection?: string };
        };
        const plan = ExecutablePlanSchema.parse(body.plan);
        let found = false;
        const scenes = plan.timeline.scenes.map((scene) => {
          if (scene.id !== sceneId) return scene;
          found = true;
          return {
            ...scene,
            script: body.patch?.subtitleDraft
              ? `${body.patch.subtitleDraft}（已重做）`
              : `${scene.script}（已重做）`,
            visualDirection:
              body.patch?.visualDirection ?? scene.visualDirection,
          };
        });
        if (!found) {
          return reply.status(404).send({
            error: `Scene ${sceneId} not found`,
            code: "NOT_FOUND",
          });
        }
        return ExecutablePlanSchema.parse({
          ...plan,
          status: "needs-regeneration",
          timeline: { ...plan.timeline, scenes },
        });
      } catch (error) {
        if (error instanceof ZodError)
          return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );
}
