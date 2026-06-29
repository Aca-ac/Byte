import { ViralStructureSchema } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { getMiMoConfig } from "../config/runtimeConfigStore";
import {
  getSystemPrompt,
  buildStructureAnalysisPrompt,
  buildMaterialUnderstandingPrompt,
  CHINESE_OUTPUT_RULE,
} from "../prompts";
import { resolveRuntimePrompt } from "../prompts/runtimePrompt";
import { resolveMiMoVideoUrl, resolveMiMoImageUrl } from "../utils/mimoVideoPayload";
import { coerceMaterialUnderstanding } from "./coerceModelOutput";
import { extractJson } from "./httpClient";
import { unwrapModelPayload } from "./mimoJsonUtils";
import {
  buildMiMoNarrativeVideoPrompt,
  MIMO_NARRATIVE_SYSTEM_PROMPT,
} from "./mimoNarrativePrompt";
import { buildViralStructureFromVideoUnderstanding } from "./mimoStructureFallback";
import {
  isMiMoPlaceholderSummary,
  normalizeVideoUnderstandingOutput,
} from "./mimoVideoUnderstanding";
import {
  normalizeMiMoFps,
  normalizeMiMoMediaResolution,
  requestMimoCompletion,
  type MiMoRequestConfig,
  type MiMoUserContentPart,
} from "./mimoHttpClient";
import type {
  MaterialUnderstandingInput,
  MaterialUnderstandingOutput,
  MiMoProvider,
  StructureAnalysisInput,
  VideoUnderstandingInput,
  VideoUnderstandingOutput,
} from "./types";
import { VideoUnderstandingOutputSchema } from "./types";

// 多模态素材理解最多附带的图片数（控制 token 与请求体积）。
const MAX_MATERIAL_IMAGES = 8;

const MIMO_MATERIAL_SYSTEM_PROMPT = [
  "【角色定义】你是一位短视频素材诊断专家，擅长结合画面内容判断素材能否覆盖参考结构的各个槽位。",
  "【任务说明】观察随附的素材封面图，并结合每个素材的类型 / 标签 / 描述，判断它们与结构 slots 的匹配关系、覆盖度与缺口。",
  "【输出约束】必须返回严格符合 MaterialUnderstandingOutputSchema 的 JSON，不要用 Markdown 包裹，不要输出额外说明。",
  CHINESE_OUTPUT_RULE,
  "【注意事项】analyzedMaterials 里的 assetId 必须来自给定素材列表，不要编造看不到的素材或内容。",
].join("\n");

// ── MiMo Provider（小米官方 API）────────────────────────────────
// 文档：https://api.xiaomimimo.com — 视频 URL 或 Base64 多模态理解
// 认证头：api-key（非 Bearer）

function buildConfig(): MiMoRequestConfig & { model: string } {
  const config = getMiMoConfig();
  return {
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: 120_000,
    maxRetries: 2,
    model: config.model,
    fps: normalizeMiMoFps(config.fps),
    mediaResolution: normalizeMiMoMediaResolution(config.mediaResolution),
  };
}

function parseModelJson(content: string): unknown {
  try {
    return unwrapModelPayload(extractJson(content));
  } catch {
    return unwrapModelPayload(content);
  }
}

export function createMiMoProvider(): MiMoProvider {
  return {
    name: "mimo",

    async understandVideo(
      input: VideoUnderstandingInput,
    ): Promise<VideoUnderstandingOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      const videoPayloadUrl = await resolveMiMoVideoUrl(
        input.videoUrl,
        input.videoFilePath,
      );

      const narrativePrompt = buildMiMoNarrativeVideoPrompt(input);

      // 官方文档示例为自然语言描述，不用 response_format=json_object
      const content = await requestMimoCompletion(
        config,
        config.model,
        MIMO_NARRATIVE_SYSTEM_PROMPT,
        [
          {
            type: "video_url",
            video_url: { url: videoPayloadUrl },
            fps: config.fps,
            media_resolution: config.mediaResolution,
          },
          {
            type: "text",
            text: narrativePrompt,
          },
        ],
        { maxCompletionTokens: 2048 },
      );

      const result = parseModelJson(content);
      const normalized = normalizeVideoUnderstandingOutput(result, input);
      const parsed = VideoUnderstandingOutputSchema.safeParse(normalized);
      const output = parsed.success
        ? parsed.data
        : VideoUnderstandingOutputSchema.parse(
            normalizeVideoUnderstandingOutput(
              typeof content === "string" ? { content } : {},
              input,
            ),
          );

      if (isMiMoPlaceholderSummary(output.overallSummary)) {
        throw new Error(
          "MiMo returned an empty or unusable video description. Check API key, video URL accessibility, and video format.",
        );
      }

      return output;
    },

    async analyzeStructure(
      input: StructureAnalysisInput,
    ): Promise<ViralStructure> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      const fallbackPrompt = buildStructureAnalysisPrompt(input);
      const runtimePrompt = await resolveRuntimePrompt({
        provider: "mimo",
        step: "analyzeStructure",
        fallbackSystemPrompt: getSystemPrompt("mimo", "analyzeStructure"),
        fallbackUserPrompt: fallbackPrompt,
        input,
      });

      try {
        const content = await requestMimoCompletion(
          config,
          config.model,
          runtimePrompt.systemPrompt,
          [{ type: "text", text: runtimePrompt.userPrompt }],
          { jsonObject: true, maxCompletionTokens: 4096 },
        );

        const result = parseModelJson(content);
        const parsed = ViralStructureSchema.safeParse(result);
        if (parsed.success) {
          return parsed.data;
        }
      } catch {
        // fall through to template-based structure from video understanding
      }

      return buildViralStructureFromVideoUnderstanding(input);
    },

    async understandMaterials(
      input: MaterialUnderstandingInput,
    ): Promise<MaterialUnderstandingOutput> {
      const config = buildConfig();

      if (!config.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      // Attach covers for image materials so the model can actually *see* the
      // user's footage; video/audio/text materials are described in the text
      // prompt only (sending many videos would be too heavy). A material whose
      // image can't be resolved degrades to text — it never fails the step.
      const imageParts: MiMoUserContentPart[] = [];
      const attachedNotes: string[] = [];
      for (const material of input.materials) {
        if (imageParts.length >= MAX_MATERIAL_IMAGES) break;
        if (material.type !== "image") continue;
        const url = await resolveMiMoImageUrl({
          publicUrl: material.publicUrl,
          filePath: material.filePath,
        });
        if (!url) continue;
        imageParts.push({ type: "image_url", image_url: { url } });
        attachedNotes.push(
          `随附图片 ${imageParts.length} 对应 assetId=${material.id}（${material.label}）`,
        );
      }

      const textPrompt = [
        buildMaterialUnderstandingPrompt(input),
        attachedNotes.length > 0
          ? `\n【随附素材图片对照】\n${attachedNotes.join("\n")}`
          : "\n（本次无可用素材封面图，请仅依据素材的类型 / 标签 / 描述判断。）",
      ].join("\n");

      const userContent: MiMoUserContentPart[] = [
        ...imageParts,
        { type: "text", text: textPrompt },
      ];

      const content = await requestMimoCompletion(
        config,
        config.model,
        MIMO_MATERIAL_SYSTEM_PROMPT,
        userContent,
        { jsonObject: true, maxCompletionTokens: 3072 },
      );

      const result = parseModelJson(content);
      return coerceMaterialUnderstanding(result, {
        structure: input.structure,
        materials: input.materials,
      });
    },
  };
}
