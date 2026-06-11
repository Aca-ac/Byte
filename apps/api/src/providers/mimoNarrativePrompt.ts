import type { TemplateId } from "@bod/shared";
import type { VideoUnderstandingInput } from "./types";

/** 与小米官方文档一致：先让 MiMo 用自然语言描述视频，而非强制 JSON schema */
export const MIMO_NARRATIVE_SYSTEM_PROMPT =
  "You are MiMo, a video understanding assistant developed by Xiaomi. Watch the attached video carefully and describe what you see in clear, detailed Chinese.";

export function buildMiMoNarrativeVideoPrompt(input: VideoUnderstandingInput): string {
  const duration =
    input.durationSeconds ?? input.videoMetadata?.durationSeconds ?? "未知";

  const lines = [
    "请详细描述这段视频的内容，包括：",
    "- 画面主体与场景变化",
    "- 镜头类型与节奏",
    "- 字幕/包装元素（如有）",
    "- 整体风格与可能的结构分段（开场/展开/证明/收尾）",
    "",
    `样本文件名：${input.sampleName}`,
    `模板类型：${input.templateId}`,
    `时长：约 ${duration} 秒`,
  ];

  if (input.videoUrl) {
    lines.push("", `视频公网地址：${input.videoUrl}`);
  }

  lines.push("", "请用中文输出一段完整、具体的分析描述，不要只回复占位符或空内容。");

  return lines.join("\n");
}

export function templateLabel(templateId: TemplateId): string {
  switch (templateId) {
    case "local-life-record":
      return "生活探店/记录";
    case "emotional-minimal":
      return "情感极简";
    case "knowledge-explainer":
      return "知识科普";
    default:
      return templateId;
  }
}
