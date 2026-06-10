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
} from "@bod/shared";
import {
  buildDiagnosisWithOptionalAi,
  buildExecutablePlanWithOptionalAi,
  buildStoryboardWithOptionalAi,
} from "../pipeline/creativeWithAi";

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

export async function creativeRoutes(app: FastifyInstance) {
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
      if (!body.brief?.keyMessage?.trim() || (body.materials?.length ?? 0) === 0) {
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
        assumptions: questions.length === 0
          ? ["信息已足够，可直接进入分镜草案。"]
          : [],
      });
    },
  );

  app.post(
    "/api/creative/storyboard",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const body = request.body as { structure: unknown; brief: unknown; materials?: unknown[] };
        return await buildStoryboardWithOptionalAi({
          structure: ViralStructureSchema.parse(body.structure),
          brief: ContentBriefSchema.parse(body.brief),
          materials: readMaterials(body.materials),
        });
      } catch (error) {
        if (error instanceof ZodError) return reply.status(400).send(formatZodError(error));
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
        const brief = body.brief ? ContentBriefSchema.parse(body.brief) : undefined;

        return await buildDiagnosisWithOptionalAi(
          storyboard,
          materials,
          structure && brief ? { structure, brief } : undefined,
        );
      } catch (error) {
        if (error instanceof ZodError) return reply.status(400).send(formatZodError(error));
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
        const brief = body.brief ? ContentBriefSchema.parse(body.brief) : undefined;
        const materials = readMaterials(body.materials);

        return await buildExecutablePlanWithOptionalAi(storyboard, diagnosis, structure && brief
          ? { structure, brief, materials }
          : undefined);
      } catch (error) {
        if (error instanceof ZodError) return reply.status(400).send(formatZodError(error));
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
            visualDirection: body.patch?.visualDirection ?? scene.visualDirection,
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
        if (error instanceof ZodError) return reply.status(400).send(formatZodError(error));
        throw error;
      }
    },
  );
}
