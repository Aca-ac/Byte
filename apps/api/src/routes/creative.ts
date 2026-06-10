import type { FastifyInstance } from "fastify";
import { ZodError, z } from "zod";
import {
  ContentBriefSchema,
  CreativeQuestionSetSchema,
  ExecutablePlanSchema,
  MaterialAssetSchema,
  MaterialDiagnosisSchema,
  StoryboardDraftSchema,
  ViralStructureSchema,
  rankKnowledgeCases,
  type DiagnosisAction,
  type ExecutablePlan,
  type GenerationRoute,
  type MaterialAsset,
  type MaterialDiagnosis,
  type MaterialDiagnosisStatus,
  type StoryboardDraft,
  type StoryboardSceneDraft,
} from "@bod/shared";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";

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

function idPart(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "creative"
  );
}

function readMaterials(input: unknown): MaterialAsset[] {
  return Array.isArray(input)
    ? input.map((item) => MaterialAssetSchema.parse(item))
    : [];
}

function materialTypes(materials: MaterialAsset[]) {
  return [...new Set(materials.map((material) => material.type))];
}

function contentTags(
  brief: { title?: string; goal?: string; keyMessage?: string; sourceText?: string },
  materials: MaterialAsset[],
) {
  return [
    brief.title ?? "",
    brief.goal ?? "",
    brief.keyMessage ?? "",
    brief.sourceText ?? "",
    ...materials.flatMap((material) => [
      material.label,
      material.description,
      ...material.tags,
    ]),
  ].filter((item) => item.trim().length > 0);
}

function routeForStatus(status: MaterialDiagnosisStatus): GenerationRoute["route"] {
  if (status === "covered") return "reuse";
  if (status === "weak-match") return "crop";
  if (status === "packaging") return "packaging";
  if (status === "ai-assist" || status === "missing") return "aigc";
  return "compose";
}

function actionForStatus(status: MaterialDiagnosisStatus): DiagnosisAction[] {
  if (status === "covered") return ["reuse"];
  if (status === "weak-match") return ["reuse", "packaging"];
  if (status === "packaging") return ["packaging", "copywriting"];
  if (status === "ai-assist") return ["aigc", "packaging"];
  if (status === "ignored") return ["ignore"];
  return ["upload", "aigc", "packaging"];
}

function labelForRoute(route: GenerationRoute["route"]): string {
  const labels: Record<GenerationRoute["route"], string> = {
    reuse: "Reuse uploaded asset",
    crop: "Crop or zoom asset",
    packaging: "Caption and packaging",
    aigc: "AI-assisted shot",
    "dynamic-card": "Dynamic card",
    compose: "Compose timeline",
  };
  return labels[route];
}

async function buildStoryboard(input: {
  structure: z.infer<typeof ViralStructureSchema>;
  brief: z.infer<typeof ContentBriefSchema>;
  materials: MaterialAsset[];
}): Promise<StoryboardDraft> {
  const cases = await loadKnowledgeCases();
  const matches = rankKnowledgeCases(cases, {
    templateId: input.structure.templateId,
    contentTags: contentTags(input.brief, input.materials),
    goal: input.brief.goal,
    materialTypes: materialTypes(input.materials),
    limit: 3,
  });

  const baseSlots = input.structure.slots;
  const desiredCount = Math.min(7, Math.max(5, baseSlots.length + 1));
  const duration = Math.min(30, Math.max(15, Math.round(input.structure.durationSeconds || 20)));
  const sceneDuration = Math.max(2, Math.round(duration / desiredCount));
  let start = 0;

  const scenes: StoryboardSceneDraft[] = Array.from({ length: desiredCount }).map((_, index) => {
    const slot = baseSlots[index % baseSlots.length];
    const isLast = index === desiredCount - 1;
    const remaining = duration - start;
    const currentDuration = isLast ? remaining : Math.min(sceneDuration, remaining - 2);
    const scene: StoryboardSceneDraft = {
      id: `draft-${idPart(input.brief.title)}-${index + 1}`,
      purpose: slot.role,
      startSeconds: start,
      durationSeconds: Math.max(2, currentDuration),
      visualDirection: `${slot.visualNeed}; frame around "${input.brief.keyMessage}".`,
      subtitleDraft:
        index === 0
          ? `${input.brief.title}: why should viewers stop now?`
          : `${slot.beat}: ${input.brief.keyMessage}`,
      requiredAssetTypes: slot.requiredAssetTypes,
      referenceSource: `Reference structure slot: ${slot.role}`,
      sourceSlotIds: [slot.id],
      knowledgeCaseIds: matches.map((match) => match.case.id),
    };
    start += scene.durationSeconds;
    return scene;
  });

  return StoryboardDraftSchema.parse({
    id: `storyboard-${idPart(input.brief.id)}-${Date.now()}`,
    title: `${input.brief.title} storyboard draft`,
    totalDurationSeconds: scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0),
    scenes,
    knowledgeMatches: matches.map((match) => ({
      caseId: match.case.id,
      title: match.case.title,
      score: match.score,
      reason: match.reason,
    })),
    assumptions: [
      "Rule-based storyboard keeps the 15-30s short-video pacing before model generation.",
    ],
  });
}

function buildDiagnosis(storyboard: StoryboardDraft, materials: MaterialAsset[]): MaterialDiagnosis {
  const items = storyboard.scenes.map((scene) => {
    const typeMatches = materials.filter((material) =>
      scene.requiredAssetTypes.includes(material.type),
    );
    const textFallback = materials.some((material) => material.type === "text");
    const best = typeMatches.sort((a, b) => b.strength - a.strength)[0];

    let status: MaterialDiagnosisStatus = "missing";
    if (best && best.strength >= 0.65) status = "covered";
    else if (best) status = "weak-match";
    else if (textFallback) status = "packaging";

    return {
      sceneId: scene.id,
      status,
      impact:
        status === "covered"
          ? "Uploaded materials can support this scene."
          : status === "weak-match"
            ? "The material direction is close, but crop, zoom, or captions are needed."
            : status === "packaging"
              ? "Core footage is missing; use title cards and captions as a temporary packaging route."
              : "Key material is missing and may weaken comprehension or persuasion.",
      recommendedActions: actionForStatus(status),
      materialAssetIds: best ? [best.id] : [],
    };
  });

  const scoreFor = (status: MaterialDiagnosisStatus) => {
    if (status === "covered") return 1;
    if (status === "weak-match") return 0.55;
    if (status === "packaging") return 0.4;
    return 0;
  };

  return MaterialDiagnosisSchema.parse({
    id: `diagnosis-${storyboard.id}`,
    storyboardId: storyboard.id,
    coverageScore:
      items.length > 0
        ? Number((items.reduce((sum, item) => sum + scoreFor(item.status), 0) / items.length).toFixed(2))
        : 1,
    items,
  });
}

function buildExecutablePlan(
  storyboard: StoryboardDraft,
  diagnosis: MaterialDiagnosis,
): ExecutablePlan {
  const diagnosisByScene = new Map(diagnosis.items.map((item) => [item.sceneId, item]));
  const scenes = storyboard.scenes.map((scene) => {
    const item = diagnosisByScene.get(scene.id);
    const route = routeForStatus(item?.status ?? "missing");
    return {
      id: scene.id.replace(/^draft-/, "scene-"),
      startSeconds: scene.startSeconds,
      durationSeconds: scene.durationSeconds,
      title: scene.purpose,
      script: scene.subtitleDraft,
      visualDirection: scene.visualDirection,
      sourceSlotIds: scene.sourceSlotIds,
      materialAssetIds: item?.materialAssetIds ?? [],
      packaging: route === "packaging" ? ["Title card", "Caption packaging"] : ["Standard packaging"],
      gapHandledBy:
        route === "aigc"
          ? "aigc"
          : route === "packaging"
            ? "packaging"
            : route === "crop"
              ? "reuse"
              : "direct_asset",
    };
  });
  const generationRoutes = scenes.map((scene) => {
    const item = diagnosisByScene.get(scene.id.replace(/^scene-/, "draft-"));
    const route = routeForStatus(item?.status ?? "missing");
    return {
      sceneId: scene.id,
      route,
      label: labelForRoute(route),
      reason: item?.impact ?? "Generated from storyboard draft.",
    };
  });

  return ExecutablePlanSchema.parse({
    id: `plan-${storyboard.id}`,
    storyboardId: storyboard.id,
    diagnosisId: diagnosis.id,
    timeline: {
      id: `timeline-${storyboard.id}`,
      title: storyboard.title.replace("storyboard draft", "executable plan"),
      totalDurationSeconds: storyboard.totalDurationSeconds,
      scenes,
      packagingSummary: [
        "Choose reuse, packaging, or AI-assisted generation by material coverage.",
      ],
      validationNotes: [
        "Stage API output only; final video job status must come from a real job.",
      ],
    },
    generationRoutes,
    status: "ready",
  });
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
          question: "Who should this video persuade first?",
          options: [
            { label: "Nearby potential customers", value: "local-customers" },
            { label: "Existing followers", value: "existing-followers" },
          ],
          allowCustom: true,
          reason: "Audience affects the hook, proof, and ending action.",
        });
      }
      if (!body.brief?.goal?.trim()) {
        questions.push({
          id: "q-goal",
          question: "What should viewers do after watching?",
          options: [
            { label: "Visit or buy", value: "conversion" },
            { label: "Save or follow", value: "save-follow" },
          ],
          allowCustom: true,
          reason: "Goal determines CTA and material priority.",
        });
      }
      if (!body.brief?.keyMessage?.trim() || (body.materials?.length ?? 0) === 0) {
        questions.push({
          id: "q-proof",
          question: "Which material or selling point best proves the value?",
          options: [
            { label: "Usage result", value: "result" },
            { label: "Price or offer", value: "offer" },
          ],
          allowCustom: true,
          reason: "Proof material drives middle-scene planning and gap handling.",
        });
      }
      return CreativeQuestionSetSchema.parse({
        questions: questions.slice(0, 3),
        assumptions: questions.length === 0
          ? ["Brief is complete enough to continue directly to storyboard."]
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
        return await buildStoryboard({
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
        const body = request.body as { storyboard: unknown; materials?: unknown[] };
        return buildDiagnosis(
          StoryboardDraftSchema.parse(body.storyboard),
          readMaterials(body.materials),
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
        const body = request.body as { storyboard: unknown; diagnosis: unknown };
        return buildExecutablePlan(
          StoryboardDraftSchema.parse(body.storyboard),
          MaterialDiagnosisSchema.parse(body.diagnosis),
        );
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
              ? `${body.patch.subtitleDraft} (regenerated)`
              : `${scene.script} (regenerated)`,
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
