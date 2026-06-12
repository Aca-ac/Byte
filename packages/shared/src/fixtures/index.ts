import sampleVideo from "./sample-video.json";
import videoUnderstanding from "./video-understanding.json";
import materialUnderstanding from "./material-understanding.json";
import pipelineRun from "./pipeline-run.json";
import videoGenerationJob from "./video-generation-job.json";
import workflowProtocol from "./workflow-protocol.json";

// ── Pipeline Fixtures ──────────────────────────────────────────
// 完整的 AI 视频流水线 Fixture 数据，用于：
// 1. contract tests — 校验 schema 合法性
// 2. 开发 — 前端/后端端到端开发验证
// 3. Demo — 展示完整流水线数据流

export const fixtures = {
  sampleVideo,
  videoUnderstanding,
  materialUnderstanding,
  pipelineRun,
  videoGenerationJob,
  workflowProtocol,
} as const;
