import { join } from "node:path";
import { TemplateIdSchema, ViralStructureSchema } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { analyzeVideo } from "../analysis";
import { analyzeSample } from "./generate";
import {
  getMiMoProviderIfConfigured,
  resolveAiProvider,
} from "../providers/resolveProviders";
import type { AnalyzeSampleInput } from "../providers/types";
import { buildPublicMediaUrl } from "../utils/mediaUrl";

const UPLOAD_DIR = join(process.cwd(), "uploads");

export interface AnalyzeSampleRouteInput {
  sampleName: string;
  templateId: string;
  durationSeconds?: number;
  uploadedFileName?: string;
}

function tagStructure(
  structure: ViralStructure,
  source: ViralStructure["analysisSource"],
  fallbackReason?: string,
): ViralStructure {
  return ViralStructureSchema.parse({
    ...structure,
    analysisSource: source,
    fallbackReason,
    explainabilityNotes: [
      source === "mimo"
        ? "分析来源：MiMo 真实视频理解"
        : source === "openai-compatible"
          ? "分析来源：OpenAI 兼容模型"
          : "分析来源：示例模板（AI 未配置或调用失败）",
      ...structure.explainabilityNotes,
    ],
  });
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
    try {
      const understanding = await mimo.understandVideo({
        sampleName: input.sampleName,
        templateId,
        videoFilePath: join(UPLOAD_DIR, input.uploadedFileName),
        videoUrl: videoUrl.startsWith("http") ? videoUrl : undefined,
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
      const provider = resolveAiProvider();
      const fallback = await analyzeSample(provider, analyzeInput);
      return tagStructure(
        fallback,
        provider.name === "openai-compatible" ? "openai-compatible" : "mock",
        reason,
      );
    }
  }

  const provider = resolveAiProvider();
  const structure = await analyzeSample(provider, analyzeInput);
  return tagStructure(
    structure,
    provider.name === "openai-compatible" ? "openai-compatible" : "mock",
    mimo ? undefined : "MiMo API key 未配置",
  );
}
