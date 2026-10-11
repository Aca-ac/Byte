import {
  DEEPSEEK_SYSTEM_PROMPT,
  buildOpenAiAnalyzePrompt,
  rankKnowledgeCases,
  summarizeKnowledgeCaseForPrompt,
} from "@bod/shared";
import { coerceViralStructure } from "./coerceModelOutput";
import { getDeepSeekConfig } from "../config/runtimeConfigStore";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { createDeepSeekProvider } from "./deepseekProvider";
import { createMockAiProvider } from "./mockProvider";
import { requestJson } from "./httpClient";
import type {
  AdjustPlanInput,
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
  GeneratePlanStreamChunk,
} from "./types";

function buildAnalyzeUserPrompt(input: AnalyzeSampleInput): string {
  const base = buildOpenAiAnalyzePrompt(
    input.sampleName,
    input.templateId,
    input.durationSeconds,
    input.videoMetadata,
    input.sceneBoundaries,
  );

  const extras: string[] = [];
  if (input.videoUnderstanding) {
    const vu = input.videoUnderstanding;
    extras.push(
      [
        "Upstream video understanding from the video parser. Treat this as the primary semantic grounding for the sample video.",
        `Overall video summary: ${vu.overallSummary}`,
        `Detected rhythm pattern: ${vu.detectedStructure.rhythmPattern}`,
        `Estimated phases: ${vu.detectedStructure.estimatedPhases.join(", ")}`,
        `Dominant shot types: ${vu.detectedStructure.dominantShotTypes.join(", ")}`,
        `Style notes: ${vu.styleNotes.join("; ")}`,
        "Scene descriptions:",
        JSON.stringify(
          vu.scenes.map((scene) => ({
            sceneIndex: scene.sceneIndex,
            startTimeSeconds: scene.startTimeSeconds,
            endTimeSeconds: scene.endTimeSeconds,
            description: scene.description,
            objects: scene.objects,
            actions: scene.actions,
            onScreenText: scene.onScreenText,
            shotType: scene.shotType,
          })),
          null,
          2,
        ),
        "Use the video summary and scene descriptions to write sampleSummary, slots, pacing, style, and explainabilityNotes. Do not replace this with a generic template.",
      ].join("\n"),
    );
  }
  if (input.audio) {
    extras.push(`Audio analysis JSON:\n${JSON.stringify(input.audio)}`);
  }
  if (input.highlights?.length) {
    extras.push(`Highlight scores JSON:\n${JSON.stringify(input.highlights)}`);
  }
  if (input.shotClassifications?.length) {
    extras.push(
      `Shot classifications JSON:\n${JSON.stringify(input.shotClassifications)}`,
    );
  }
  if (input.recommendations?.length) {
    extras.push(
      `Segment recommendations JSON:\n${JSON.stringify(input.recommendations)}`,
    );
  }
  if (input.knowledgeMatches?.length) {
    extras.push(
      [
        "Human-curated knowledge cases for structure reference (not RAG or vector retrieval).",
        ...input.knowledgeMatches
          .slice(0, 3)
          .map((match) =>
            [
              summarizeKnowledgeCaseForPrompt(match.case),
              `Match reason: ${match.reason}`,
            ].join("\n"),
          ),
        "Use these cases only as auxiliary transfer-pattern references. Cite relevant case IDs in explainabilityNotes when they influenced the structure.",
      ].join("\n\n"),
    );
  }

  if (extras.length === 0) return base;
  return `${base}\n\nLocal media analysis (use as grounding, do not invent probe data):\n${extras.join("\n\n")}`;
}

/**
 * DeepSeek-backed AiProvider for analyze/generate/adjust flows.
 */
export function createDeepSeekAiProvider(): AiProvider {
  const deepseek = createDeepSeekProvider();
  const mockFallback = createMockAiProvider();

  async function planWithDeepSeek(
    input: GeneratePlanInput,
  ): Promise<GeneratePlanOutput> {
    const knowledgeMatches = await loadKnowledgeCases().then((cases) =>
      rankKnowledgeCases(cases, {
        templateId: input.structure.templateId,
        contentTags: [
          input.brief.title,
          input.brief.goal,
          input.brief.keyMessage,
          input.brief.sourceText ?? "",
          ...input.materials.flatMap((m) => [
            m.label,
            m.description,
            ...m.tags,
          ]),
        ],
        goal: input.brief.goal,
        materialTypes: [...new Set(input.materials.map((m) => m.type))],
        limit: 3,
      }),
    );

    const materialUnderstanding = await deepseek.understandMaterials({
      materials: input.materials,
      structure: input.structure,
      brief: input.brief,
    });

    return deepseek.planTransfer({
      structure: input.structure,
      brief: input.brief,
      materialUnderstanding,
      options: input.options,
      knowledgeMatches,
    });
  }

  return {
    name: "deepseek",

    async analyzeSample(input: AnalyzeSampleInput) {
      const config = getDeepSeekConfig();
      if (!config.apiKey?.trim()) {
        return mockFallback.analyzeSample(input);
      }

      const result = await requestJson(
        {
          baseUrl: config.baseUrl,
          apiKey: config.apiKey,
          timeoutMs: 90_000,
          maxRetries: 2,
        },
        config.model,
        DEEPSEEK_SYSTEM_PROMPT,
        buildAnalyzeUserPrompt(input),
      );

      return coerceViralStructure(result, {
        templateId: input.templateId,
        sampleName: input.sampleName,
        durationSeconds: input.durationSeconds,
      });
    },

    async generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput> {
      return planWithDeepSeek(input);
    },

    async *generatePlanStream(
      input: GeneratePlanInput,
    ): AsyncIterable<GeneratePlanStreamChunk> {
      try {
        if (deepseek.planTransferStream) {
          const materialUnderstanding = await deepseek.understandMaterials({
            materials: input.materials,
            structure: input.structure,
            brief: input.brief,
          });
          const knowledgeMatches = rankKnowledgeCases(
            await loadKnowledgeCases(),
            {
              templateId: input.structure.templateId,
              contentTags: [input.brief.title, input.brief.keyMessage],
              goal: input.brief.goal,
              materialTypes: [
                ...new Set(input.materials.map((material) => material.type)),
              ],
              limit: 3,
            },
          );
          yield* deepseek.planTransferStream({
            structure: input.structure,
            brief: input.brief,
            materialUnderstanding,
            options: input.options,
            knowledgeMatches,
          });
          return;
        }
        const result = await planWithDeepSeek(input);
        yield { type: "gapReport", payload: result.gapReport };
        for (const scene of result.timeline.scenes) {
          yield { type: "scene", payload: scene };
        }
        yield { type: "timeline", payload: result.timeline };
        yield { type: "done" };
      } catch (error) {
        yield {
          type: "error",
          payload:
            error instanceof Error ? error.message : "DeepSeek stream failed",
        };
      }
    },

    async adjustPlan(input: AdjustPlanInput): Promise<GeneratePlanOutput> {
      const adjustedBrief = { ...input.brief };
      if (input.adjustments.endingExpression) {
        adjustedBrief.keyMessage = `${adjustedBrief.keyMessage} (${input.adjustments.endingExpression})`;
      }

      const adjustedOptions = {
        ...input.options,
        pacing: input.adjustments.pacing ?? input.options.pacing,
      };

      return planWithDeepSeek({
        structure: input.structure,
        brief: adjustedBrief,
        materials: input.materials,
        options: adjustedOptions,
      });
    },
  };
}
