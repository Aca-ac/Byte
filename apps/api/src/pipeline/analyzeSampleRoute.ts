import { join } from "node:path";
import { ZodError } from "zod";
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
import { resolveUploadDir } from "../utils/storagePaths";

const UPLOAD_DIR = resolveUploadDir();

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

function messageFromError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function truncateReason(message: string): string {
  const normalized = message.replace(/\s+/g, " ").trim();
  return normalized.length > 220
    ? `${normalized.slice(0, 217)}...`
    : normalized;
}

function summarizeMiMoFailure(error: unknown): string {
  if (error instanceof ZodError) {
    return "MiMo returned JSON that did not match the expected video understanding schema";
  }
  const message = messageFromError(error, "MiMo analysis failed");
  if (/Multimodal data is corrupted|cannot be processed/i.test(message)) {
    return "MiMo could not process the uploaded video. Try re-encoding it as MP4/H.264, or configure PUBLIC_BASE_URL so MiMo can fetch the original media URL.";
  }
  if (/MiMo request failed:\s*400/i.test(message)) {
    return "MiMo rejected the uploaded video request. Check the video format, public media URL, and model input limits.";
  }
  return truncateReason(message);
}

function summarizeTextAnalysisFailure(error: unknown): string {
  if (error instanceof ZodError) {
    return "backup text analysis returned invalid structure JSON";
  }
  const message = messageFromError(error, "backup text analysis failed");
  if (/invalid_type|invalid_value|Too small|Zod/i.test(message)) {
    return "backup text analysis returned invalid structure JSON";
  }
  return truncateReason(message);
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
      const reason = summarizeMiMoFailure(error);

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
        const textReason = summarizeTextAnalysisFailure(textError);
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
    const reason = summarizeTextAnalysisFailure(error);
    const fallback = await analyzeSample(createMockAiProvider(), analyzeInput);
    return tagStructure(fallback, "mock", reason);
  }
}
