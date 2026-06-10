import { join } from "node:path";
import { TemplateIdSchema, ViralStructureSchema } from "@bod/shared";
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
import type { AiProvider, AnalyzeSampleInput } from "../providers/types";
import { buildPublicMediaUrl } from "../utils/mediaUrl";

const UPLOAD_DIR = join(process.cwd(), "uploads");

export interface AnalyzeSampleRouteInput {
  sampleName: string;
  templateId: string;
  durationSeconds?: number;
  uploadedFileName?: string;
}

type AnalysisSource = NonNullable<ViralStructure["analysisSource"]>;

function sourceNote(source: AnalysisSource): string {
  switch (source) {
    case "mimo":
      return "分析来源：MiMo 真实视频理解";
    case "deepseek":
      return "分析来源：DeepSeek 文本推理（基于视频元数据与本地分析）";
    case "openai-compatible":
      return "分析来源：OpenAI 兼容模型";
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
    return "MiMo 与 DeepSeek API key 均未配置";
  }
  if (!isMiMoConfigured() && isDeepSeekConfigured() && uploadedFileName) {
    return "仅配置 DeepSeek：已尝试文本推理（无 MiMo 多模态视频理解）";
  }
  if (!isMiMoConfigured()) {
    return "MiMo API key 未配置";
  }
  return "AI 分析失败，已回退示例模板";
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
  };

  const mimo = getMiMoProviderIfConfigured();
  if (mimo && input.uploadedFileName) {
    const videoUrl = buildPublicMediaUrl(input.uploadedFileName);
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

      const structure = await mimo.analyzeStructure({
        videoUnderstanding: understanding,
        templateId,
        sampleName: input.sampleName,
        durationSeconds: analyzeInput.durationSeconds,
      });

      return tagStructure(structure, "mimo");
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "MiMo analysis failed";

      try {
        const textResult = await runTextBasedAnalysis(analyzeInput);
        if (textResult.source !== "mock") {
          return tagStructure(
            textResult.structure,
            textResult.source,
            `MiMo 不可用，已改用 ${textResult.source === "deepseek" ? "DeepSeek" : "备用模型"}：${reason}`,
          );
        }
      } catch (textError) {
        const textReason =
          textError instanceof Error ? textError.message : "Text analysis failed";
        const fallback = await analyzeSample(createMockAiProvider(), analyzeInput);
        return tagStructure(fallback, "mock", `${reason}; ${textReason}`);
      }

      const fallback = await analyzeSample(createMockAiProvider(), analyzeInput);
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
      !isMiMoConfigured() ? "MiMo API key 未配置，已使用文本模型分析" : undefined,
    );
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "Video analysis failed";
    const fallback = await analyzeSample(createMockAiProvider(), analyzeInput);
    return tagStructure(fallback, "mock", reason);
  }
}
