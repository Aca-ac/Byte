import { join } from "node:path";
import { ZodError } from "zod";
import {
  TemplateIdSchema,
  ViralStructureSchema,
  rankKnowledgeCases,
} from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { analyzeVideo } from "../analysis";
import {
  isDeepSeekConfigured,
  isMiMoConfigured,
} from "../config/runtimeConfigStore";
import { analyzeSample } from "./generate";
import { createMockAiProvider } from "../providers/mockProvider";
import {
  getMiMoProviderIfConfigured,
  resolveAiProvider,
} from "../providers/resolveProviders";
import type {
  AiProvider,
  AnalyzeSampleInput,
  VideoUnderstandingOutput,
} from "../providers/types";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { buildPublicMediaUrl } from "../utils/mediaUrl";
import { mediaCapability } from "../services/mediaAccess";
import { resolveUploadDir } from "../utils/storagePaths";

const UPLOAD_DIR = resolveUploadDir();

export interface AnalyzeSampleRouteInput {
  ownerId?: string;
  sampleName: string;
  templateId: string;
  durationSeconds?: number;
  uploadedFileName?: string;
}

type AnalysisSource = NonNullable<ViralStructure["analysisSource"]>;

function sourceNote(source: AnalysisSource): string {
  switch (source) {
    case "mimo":
      return "分析来源：真实视频解析";
    case "deepseek":
      return "分析来源：文本辅助解析（基于视频元数据与本地分析）";
    case "openai-compatible":
      return "分析来源：AI 辅助解析";
    default:
      return "分析来源：示例模板（AI 未配置或调用失败）";
  }
}

function providerSource(provider: AiProvider): AnalysisSource {
  if (provider.name === "mimo") return "mimo";
  if (provider.name === "deepseek") return "deepseek";
  if (provider.name === "openai-compatible") return "openai-compatible";
  return "mock";
}

function tagStructure(
  structure: ViralStructure,
  source: AnalysisSource,
  fallbackReason?: string,
): ViralStructure {
  return ViralStructureSchema.parse({
    ...structure,
    analysisSource: source,
    fallbackReason,
    explainabilityNotes: [
      sourceNote(source),
      ...(fallbackReason ? [`兜底原因：${fallbackReason}`] : []),
      ...structure.explainabilityNotes,
    ],
  });
}

function mockFallbackReason(uploadedFileName?: string): string {
  if (!isMiMoConfigured() && !isDeepSeekConfigured()) {
    return "真实视频解析与文本辅助解析均未配置";
  }
  if (!isMiMoConfigured() && isDeepSeekConfigured() && uploadedFileName) {
    return "仅配置文本辅助解析：已尝试基于视频元数据与本地分析推理";
  }
  if (!isMiMoConfigured()) {
    return "真实视频解析未配置";
  }
  return "AI 分析失败，已回退示例模板";
}

function messageFromError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function truncateReason(message: string): string {
  const normalized = message.replace(/\s+/g, " ").trim();
  return normalized.length > 220
    ? `${normalized.slice(0, 217)}...`
    : normalized;
}

function nonEmptyTags(values: Array<string | undefined>): string[] {
  return values.filter(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );
}

function sanitizeProviderNames(message: string): string {
  return message
    .replace(/\bMiMo\b/gi, "视频解析服务")
    .replace(/\bDeepSeek\b/gi, "文本辅助解析");
}

function attachVideoUnderstandingGrounding(
  structure: ViralStructure,
  understanding: VideoUnderstandingOutput,
): ViralStructure {
  const summary = understanding.overallSummary.trim();
  const sceneCount = understanding.scenes.length;
  const groundedNotes = [
    `视频解析摘要：${summary}`,
    `文本深度分析依据：视频解析的 ${sceneCount} 个场景、节奏模式 ${understanding.detectedStructure.rhythmPattern}、镜头类型 ${understanding.detectedStructure.dominantShotTypes.join(", ")}`,
    ...structure.explainabilityNotes,
  ];

  return ViralStructureSchema.parse({
    ...structure,
    sampleSummary: summary.length >= 8 ? summary : structure.sampleSummary,
    explainabilityNotes: groundedNotes,
  });
}

function summarizeMiMoFailure(error: unknown): string {
  if (error instanceof ZodError) {
    return "视频解析结果未满足结构协议";
  }
  const message = messageFromError(error, "视频解析失败");
  if (/Multimodal data is corrupted|cannot be processed/i.test(message)) {
    return "视频解析服务无法处理该视频。请尝试重新编码为 MP4/H.264，或确认公网媒体地址可访问。";
  }
  if (/MiMo request failed:\s*400/i.test(message)) {
    return "视频解析请求被拒绝。请检查视频格式、媒体公网地址和模型输入限制。";
  }
  if (/placeholder|no usable/i.test(message)) {
    return "视频解析没有返回可用内容";
  }
  return truncateReason(sanitizeProviderNames(message));
}

function summarizeTextAnalysisFailure(error: unknown): string {
  if (error instanceof ZodError) {
    return "backup text analysis returned invalid structure JSON";
  }
  const message = messageFromError(error, "backup text analysis failed");
  if (/invalid_type|invalid_value|Too small|Zod/i.test(message)) {
    return "backup text analysis returned invalid structure JSON";
  }
  return truncateReason(sanitizeProviderNames(message));
}

async function runTextBasedAnalysis(
  analyzeInput: AnalyzeSampleInput,
): Promise<{ structure: ViralStructure; source: AnalysisSource }> {
  const provider = resolveAiProvider();
  const structure = await analyzeSample(provider, analyzeInput);
  return { structure, source: providerSource(provider) };
}

export async function runAnalyzeSampleRoute(
  input: AnalyzeSampleRouteInput,
): Promise<ViralStructure> {
  const templateId = TemplateIdSchema.parse(input.templateId);

  let videoMetadata: AnalyzeSampleInput["videoMetadata"];
  let sceneBoundaries: AnalyzeSampleInput["sceneBoundaries"];
  let audio: AnalyzeSampleInput["audio"];
  let shotClassifications: AnalyzeSampleInput["shotClassifications"];
  let highlights: AnalyzeSampleInput["highlights"];
  let recommendations: AnalyzeSampleInput["recommendations"];

  if (input.uploadedFileName) {
    const filePath = join(UPLOAD_DIR, input.uploadedFileName);
    try {
      const analysis = await analyzeVideo(filePath);
      videoMetadata = analysis.metadata;
      sceneBoundaries = analysis.scenes;
      audio = analysis.audio;
      shotClassifications = analysis.shotClassifications;
      highlights = analysis.highlights;
      recommendations = analysis.recommendations;
    } catch {
      // FFmpeg unavailable or file missing — continue with AI-only path
    }
  }

  const analyzeInput: AnalyzeSampleInput = {
    sampleName: input.sampleName,
    templateId,
    durationSeconds: input.durationSeconds ?? videoMetadata?.durationSeconds,
    videoMetadata,
    sceneBoundaries,
    audio,
    shotClassifications,
    highlights,
    recommendations,
    knowledgeMatches: rankKnowledgeCases(await loadKnowledgeCases(), {
      templateId,
      contentTags: nonEmptyTags([
        input.sampleName,
        input.uploadedFileName ?? "",
        videoMetadata?.format ?? "",
        videoMetadata?.codec ?? "",
      ]),
      materialTypes: ["video"],
      limit: 3,
    }),
  };

  const mimo = getMiMoProviderIfConfigured();
  if (mimo && input.uploadedFileName) {
    const videoUrl = mediaCapability(
      buildPublicMediaUrl(input.uploadedFileName),
      input.ownerId ?? "demo",
    );
    const publicVideoUrl = videoUrl.startsWith("http") ? videoUrl : undefined;
    const videoFilePath = join(UPLOAD_DIR, input.uploadedFileName);

    try {
      const understanding = await mimo.understandVideo({
        sampleName: input.sampleName,
        templateId,
        videoFilePath,
        videoUrl: publicVideoUrl,
        durationSeconds: analyzeInput.durationSeconds,
        videoMetadata,
      });

      const groundedAnalyzeInput: AnalyzeSampleInput = {
        ...analyzeInput,
        videoUnderstanding: understanding,
      };

      let textFallbackReason: string | undefined;
      try {
        const textResult = await runTextBasedAnalysis(groundedAnalyzeInput);
        if (textResult.source !== "mock") {
          return tagStructure(
            attachVideoUnderstandingGrounding(
              textResult.structure,
              understanding,
            ),
            textResult.source,
          );
        }
        textFallbackReason = "文本深度分析未配置";
      } catch (textError) {
        textFallbackReason = summarizeTextAnalysisFailure(textError);
      }

      try {
        const structure = await mimo.analyzeStructure({
          videoUnderstanding: understanding,
          templateId,
          sampleName: input.sampleName,
          durationSeconds: analyzeInput.durationSeconds,
        });

        return tagStructure(
          attachVideoUnderstandingGrounding(structure, understanding),
          "mimo",
        );
      } catch (structureError) {
        const structureReason = summarizeMiMoFailure(structureError);
        const fallback = await analyzeSample(
          createMockAiProvider(),
          groundedAnalyzeInput,
        );
        return tagStructure(
          attachVideoUnderstandingGrounding(fallback, understanding),
          "mock",
          [textFallbackReason, structureReason].filter(Boolean).join("; "),
        );
      }
    } catch (error) {
      const reason = summarizeMiMoFailure(error);

      try {
        const textResult = await runTextBasedAnalysis(analyzeInput);
        if (textResult.source !== "mock") {
          return tagStructure(
            textResult.structure,
            textResult.source,
            `视频解析不可用，已改用文本辅助解析：${reason}`,
          );
        }
      } catch (textError) {
        const textReason = summarizeTextAnalysisFailure(textError);
        const fallback = await analyzeSample(
          createMockAiProvider(),
          analyzeInput,
        );
        return tagStructure(fallback, "mock", `${reason}; ${textReason}`);
      }

      const fallback = await analyzeSample(
        createMockAiProvider(),
        analyzeInput,
      );
      return tagStructure(fallback, "mock", reason);
    }
  }

  try {
    const textResult = await runTextBasedAnalysis(analyzeInput);
    if (textResult.source === "mock") {
      return tagStructure(
        textResult.structure,
        "mock",
        mockFallbackReason(input.uploadedFileName),
      );
    }
    return tagStructure(
      textResult.structure,
      textResult.source,
      !isMiMoConfigured()
        ? "真实视频解析未配置，已使用文本辅助解析"
        : undefined,
    );
  } catch (error) {
    const reason = summarizeTextAnalysisFailure(error);
    const fallback = await analyzeSample(createMockAiProvider(), analyzeInput);
    return tagStructure(fallback, "mock", reason);
  }
}
