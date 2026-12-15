import { getDeepSeekConfig } from "../config/runtimeConfigStore";
import {
  coerceMaterialUnderstanding,
  coerceSceneRoutes,
  coerceTransferPlan,
  type SceneRoutePlan,
} from "./coerceModelOutput";
import {
  getSystemPrompt,
  buildMaterialUnderstandingPrompt,
  buildTransferPlanningPrompt,
} from "../prompts";
import { resolveRuntimePrompt } from "../prompts/runtimePrompt";
import {
  requestJson,
  requestTextStream,
  type HttpClientConfig,
} from "./httpClient";
import type {
  DeepSeekProvider,
  MaterialUnderstandingInput,
  MaterialUnderstandingOutput,
  SceneRoutePlanningInput,
  TransferPlanningInput,
  TransferPlanningOutput,
} from "./types";
import { parsePlanStream } from "./planStreaming";
import { compactContext } from "./promptContext";

// ── Scene-route ("workflow director") prompt ────────────────────────
// Kept inline rather than in @bod/shared because it is an API-side
// orchestration concern; the Admin prompt registry can still override it via
// the "planSceneRoutes" step.

const SCENE_ROUTE_SYSTEM_PROMPT = [
  "你是短视频成片的「工作流导演」。",
  "针对每个镜头，从给定的生成路线中选择最合适的一种，使整支视频质量最高、叙事连贯。",
  "路线说明：",
  "- material-reuse：直接复用已上传素材（该镜头已有可用视频/图片时优先）。",
  "- crop-zoom：对已有素材做裁切/推近（素材基本可用但需要二次构图）。",
  "- subtitle-packaging：以字幕包装为主（口播/信息型镜头）。",
  "- dynamic-card：动态信息卡片（数据、清单、要点呈现）。",
  "- seedance-video：用 AI 生成全新镜头（确实缺乏可用素材且画面需要真实质感时）。",
  "- hyperframes-html：图文动效/动态排版（标题、金句、强调文字）。",
  "- remotion-composite：通用合成兜底（其它路线都不合适时）。",
  "只有在确实缺少可用素材、且画面需要真实质感时才选择 seedance-video，避免滥用。",
  "对 seedance-video 镜头，再输出一个简洁画面提示词 seedancePrompt（不超过 30 字，只描述画面主体与氛围，不要包含字幕文案）。",
  '只返回 JSON：{"routes":[{"sceneId":"...","route":"...","reason":"...","seedancePrompt":"..."}]}。',
].join("\n");

function buildSceneRoutePlanningPrompt(input: SceneRoutePlanningInput): string {
  return [
    `模板类型：${input.templateId}`,
    `选题：${input.briefTitle}`,
    `目标：${input.briefGoal}`,
    `核心信息：${input.briefKeyMessage}`,
    `参考结构：${input.structureTitle}`,
    "镜头清单（含素材诊断状态与可用素材类型）：",
    JSON.stringify(input.scenes, null, 2),
    "请为每个 sceneId 选择一条路线并给出简短理由。只返回 JSON。",
  ].join("\n");
}

// ── DeepSeek Provider（真实 API）─────────────────────────────────
// 调用 DeepSeek API（OpenAI-compatible 格式）进行推理和规划。
// API key 从 runtimeConfigStore 读取（支持运行时动态配置）。
// Prompt 模板从 ../prompts 集中管理。

function buildConfig(): HttpClientConfig {
  const config = getDeepSeekConfig();
  return {
    provider: "deepseek",
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: 60_000,
    maxRetries: 3,
  };
}

// ── DeepSeek Provider 工厂 ──────────────────────────────────────

export function createDeepSeekProvider(): DeepSeekProvider {
  return {
    name: "deepseek",
    async *planTransferStream(input) {
      const config = buildConfig();
      const promptInput = compactContext(input);
      const prompt = await resolveRuntimePrompt({
        provider: "deepseek",
        step: "planTransfer",
        fallbackSystemPrompt: getSystemPrompt("deepseek", "planTransfer"),
        fallbackUserPrompt: buildTransferPlanningPrompt(promptInput),
        input: promptInput,
      });
      const ndjson =
        "输出 NDJSON，每行一个严格 JSON 事件，不用 Markdown。事件：{type:'gapReport',payload:GapReport}、每个 {type:'scene',payload:TimelineScene}、最后 {type:'timeline',payload:GeneratedTimeline}。将单引号写成 JSON 双引号。最后 timeline.scenes 必须完全等于已输出 scenes。scene 从 0 秒连续排列，totalDurationSeconds 为时长之和。不输出 done。";
      const materials = input.materialUnderstanding.analyzedMaterials.map(
        (material) => ({ id: material.assetId }),
      ) as import("@bod/shared").MaterialAsset[];
      yield* parsePlanStream(
        requestTextStream(
          config,
          getDeepSeekConfig().model,
          `${prompt.systemPrompt}\n${ndjson}`,
          `${prompt.userPrompt}\n\n${ndjson}`,
        ),
        input.structure,
        materials,
      );
    },

    async understandMaterials(
      input: MaterialUnderstandingInput,
    ): Promise<MaterialUnderstandingOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "DEEPSEEK_API_KEY is required for real DeepSeek provider. Set it in .env or via Admin API.",
        );
      }

      const promptInput = compactContext(input);
      const fallbackPrompt = buildMaterialUnderstandingPrompt(promptInput);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "deepseek",
        step: "understandMaterials",
        fallbackSystemPrompt: getSystemPrompt(
          "deepseek",
          "understandMaterials",
        ),
        fallbackUserPrompt: fallbackPrompt,
        input: promptInput,
      });
      const result = await requestJson(
        config,
        getDeepSeekConfig().model,
        runtimePrompt.systemPrompt,
        runtimePrompt.userPrompt,
      );
      return coerceMaterialUnderstanding(result, {
        structure: input.structure,
        materials: input.materials,
      });
    },

    async planTransfer(
      input: TransferPlanningInput,
    ): Promise<TransferPlanningOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "DEEPSEEK_API_KEY is required for real DeepSeek provider. Set it in .env or via Admin API.",
        );
      }

      const promptInput = compactContext(input);
      const fallbackPrompt = buildTransferPlanningPrompt(promptInput);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "deepseek",
        step: "planTransfer",
        fallbackSystemPrompt: getSystemPrompt("deepseek", "planTransfer"),
        fallbackUserPrompt: fallbackPrompt,
        input: promptInput,
      });
      const result = await requestJson(
        config,
        getDeepSeekConfig().model,
        runtimePrompt.systemPrompt,
        runtimePrompt.userPrompt,
      );
      return coerceTransferPlan(result, {
        structure: input.structure,
        materialIds: input.materialUnderstanding.analyzedMaterials.map(
          (item) => item.assetId,
        ),
      });
    },

    async planSceneRoutes(
      input: SceneRoutePlanningInput,
    ): Promise<SceneRoutePlan[]> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "DEEPSEEK_API_KEY is required for real DeepSeek provider. Set it in .env or via Admin API.",
        );
      }

      const runtimePrompt = await resolveRuntimePrompt({
        provider: "deepseek",
        step: "planSceneRoutes",
        fallbackSystemPrompt: SCENE_ROUTE_SYSTEM_PROMPT,
        fallbackUserPrompt: buildSceneRoutePlanningPrompt(input),
        input,
      });
      const result = await requestJson(
        config,
        getDeepSeekConfig().model,
        runtimePrompt.systemPrompt,
        runtimePrompt.userPrompt,
      );
      return coerceSceneRoutes(result, {
        sceneIds: input.scenes.map((scene) => scene.sceneId),
      });
    },
  };
}
