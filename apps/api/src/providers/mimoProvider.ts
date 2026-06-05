import { ViralStructureSchema } from "@bod/shared";
import type { ViralStructure } from "@bod/shared";
import { getMiMoConfig } from "../config/runtimeConfigStore";
import {
  requestJson,
  type HttpClientConfig,
} from "./httpClient";
import type {
  MiMoProvider,
  StructureAnalysisInput,
  VideoUnderstandingInput,
  VideoUnderstandingOutput,
} from "./types";
import { VideoUnderstandingOutputSchema } from "./types";

// ── MiMo Provider（真实 API）────────────────────────────────────
// 调用 Volcengine MiMo API（OpenAI-compatible 格式）进行视频理解。
// API key 从 runtimeConfigStore 读取（支持运行时动态配置）。

const SYSTEM_PROMPT =
  "You are a video understanding engine specializing in short-video structure analysis. Return strict JSON only. Do not claim rendered video output.";


function buildVideoUnderstandingPrompt(input: VideoUnderstandingInput): string {
  const lines = [
    "Analyze this video and return a detailed VideoUnderstanding JSON object.",
    "",
    `Sample name: ${input.sampleName}`,
    `Template type: ${input.templateId}`,
    `Duration: ${input.durationSeconds ?? input.videoMetadata?.durationSeconds ?? "unknown"} seconds`,
  ];

  if (input.videoMetadata) {
    const m = input.videoMetadata;
    lines.push(
      "",
      "Video metadata from ffprobe:",
      `- Resolution: ${m.width}x${m.height}`,
      `- FPS: ${m.fps}`,
      `- Codec: ${m.codec}`,
      `- Format: ${m.format}`,
      `- Duration: ${m.durationSeconds}s`,
    );
  }

  lines.push(
    "",
    "Required output fields:",
    "- id: unique string",
    "- sampleName: same as input",
    "- analyzedAt: ISO timestamp string",
    "- durationSeconds: number",
    "- scenes: array of { sceneIndex (int), startTimeSeconds, endTimeSeconds, description, objects (string[]), actions (string[]), onScreenText (string[]), shotType (enum: wide|medium|close_up|detail|motion|static|fast_cut) }",
    "- overallSummary: detailed paragraph describing the video's content, style, and flow",
    "- styleNotes: string[] of observations about visual style, pacing, tone",
    "- detectedStructure: { estimatedPhases (string[]), rhythmPattern (enum: fast_cut|slow_build|balanced|irregular), dominantShotTypes (string[]) }",
    "- processingNotes: string[] of processing metadata",
    "",
    `Identify the scenes based on the template type "${input.templateId}".`,
    `For "local-life-record": look for location-based storytelling with personal narration.`,
    `For "emotional-minimal": look for quiet, reflective moments with minimal text.`,
    `For "knowledge-explainer": look for question-driven openings, contrast/reversal, and step-by-step breakdowns.`,
  );

  return lines.join("\n");
}

function buildStructureAnalysisPrompt(input: StructureAnalysisInput): string {
  const vu = input.videoUnderstanding;
  const lines = [
    "Based on the following video understanding analysis, produce a ViralStructure JSON object.",
    "",
    `Sample name: ${input.sampleName}`,
    `Template type: ${input.templateId}`,
    `Duration: ${input.durationSeconds ?? vu.durationSeconds}s`,
    "",
    "Video understanding summary:",
    vu.overallSummary,
    "",
    `Detected rhythm pattern: ${vu.detectedStructure.rhythmPattern}`,
    `Estimated phases: ${vu.detectedStructure.estimatedPhases.join(", ")}`,
    `Dominant shot types: ${vu.detectedStructure.dominantShotTypes.join(", ")}`,
    "",
    `Scene count: ${vu.scenes.length}`,
    "",
    "Required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots[], pacing{ averageShotSeconds, rhythmCurve[] }, style{ toneKeywords[], subtitleDensity, packagingTags[] }, explainabilityNotes[].",
  ];

  return lines.join("\n");
}

// ── 请求封装 ────────────────────────────────────────────────────

function buildConfig(): { http: HttpClientConfig; model: string } {
  const config = getMiMoConfig();
  return {
    http: {
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      timeoutMs: 60_000,
      maxRetries: 3,
    },
    model: config.model,
  };
}

// ── MiMo Provider 工厂 ──────────────────────────────────────────

export function createMiMoProvider(): MiMoProvider {
  return {
    name: "mimo",

    async understandVideo(
      input: VideoUnderstandingInput,
    ): Promise<VideoUnderstandingOutput> {
      const { http, model } = buildConfig();

      if (!http.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      const prompt = buildVideoUnderstandingPrompt(input);
      const result = await requestJson(http, model, SYSTEM_PROMPT, prompt);
      return VideoUnderstandingOutputSchema.parse(result);
    },

    async analyzeStructure(
      input: StructureAnalysisInput,
    ): Promise<ViralStructure> {
      const { http, model } = buildConfig();

      if (!http.apiKey) {
        throw new Error(
          "MIMO_API_KEY is required for real MiMo provider. Set it in .env or via Admin API.",
        );
      }

      const prompt = buildStructureAnalysisPrompt(input);
      const result = await requestJson(http, model, SYSTEM_PROMPT, prompt);
      return ViralStructureSchema.parse(result);
    },
  };
}
