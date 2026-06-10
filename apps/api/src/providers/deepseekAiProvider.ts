import { rankKnowledgeCases } from "@bod/shared";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { createDeepSeekProvider } from "./deepseekProvider";
import { createMockAiProvider } from "./mockProvider";
import type {
  AdjustPlanInput,
  AiProvider,
  AnalyzeSampleInput,
  GeneratePlanInput,
  GeneratePlanOutput,
  GeneratePlanStreamChunk,
} from "./types";

/**
 * DeepSeek-backed AiProvider for generate/adjust flows.
 * analyzeSample still falls back to mock when MiMo is not used at route level.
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
      return mockFallback.analyzeSample(input);
    },

    async generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput> {
      return planWithDeepSeek(input);
    },

    async *generatePlanStream(
      input: GeneratePlanInput,
    ): AsyncIterable<GeneratePlanStreamChunk> {
      try {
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
