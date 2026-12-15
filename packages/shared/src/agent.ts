import { z } from "zod";
import {
  AssetTypeSchema,
  KnowledgeCaseMatchSchema,
  MaterialAssetSchema,
  VideoMetadataSchema,
} from "./schemas";
import { GapDecisionSchema } from "./agentEvaluation";

// ── 工具能力分级 ──────────────────────────────────────────────
// read-only：可安全重放，无副作用。
// idempotent：可重放，但需要持久 actionId 去重（第 3 阶段）。
// side-effect-cost：会产生供应商费用，必须先通过授权闸门。
export const AgentToolCapabilitySchema = z.enum([
  "read-only",
  "idempotent",
  "side-effect-cost",
]);
export type AgentToolCapability = z.infer<typeof AgentToolCapabilitySchema>;

// ── 证据引用 ──────────────────────────────────────────────────
// 每条决策必须注明它依据了哪次工具观察（observationId）的哪个字段、期望值是什么。
// 服务端校验器会解析字段路径并与实际观察值比对。
export const AgentEvidenceSchema = z.object({
  observationId: z.string().min(1).max(64),
  field: z.string().min(1).max(200),
  value: z.string().min(1).max(500),
});
export type AgentEvidence = z.infer<typeof AgentEvidenceSchema>;

// ── 输入 ──────────────────────────────────────────────────────
export const AgentInputSchema = z.object({
  objective: z.string().min(1).max(4000),
  allowVideoGeneration: z.boolean().default(false),
  maxPaidCalls: z.number().int().min(0).max(8).default(0),
  scene: z
    .object({
      id: z.string().min(1),
      requiredAssetTypes: z.array(AssetTypeSchema).min(1),
      visualNeed: z.string().min(1).max(1000),
    })
    .optional(),
  candidateMaterials: z.array(MaterialAssetSchema).max(50).default([]),
});
export type AgentInput = z.input<typeof AgentInputSchema>;
/** 解析后（默认值已填充）的输入形态，供执行器/校验器/回退使用。 */
export type AgentParsedInput = z.infer<typeof AgentInputSchema>;

// ── 只读候选素材（不向模型泄露 filePath/publicUrl）────────────
export const AgentCandidateMaterialSchema = MaterialAssetSchema.pick({
  id: true,
  type: true,
  label: true,
  description: true,
  strength: true,
  tags: true,
});
export type AgentCandidateMaterial = z.infer<
  typeof AgentCandidateMaterialSchema
>;

// ── 工具 ──────────────────────────────────────────────────────
export const AgentToolSchema = z.discriminatedUnion("name", [
  z.object({
    name: z.literal("get_video_metadata"),
    arguments: z
      .object({
        uploadedFileName: z
          .string()
          .regex(/^[0-9a-f-]{36}\.(mp4|mov|webm|avi)$/i),
      })
      .strict(),
  }),
  z.object({
    name: z.literal("search_knowledge_cases"),
    arguments: z.object({ query: z.string().min(1).max(500) }).strict(),
  }),
  z.object({
    name: z.literal("list_candidate_materials"),
    arguments: z.object({}).strict(),
  }),
  z.object({
    name: z.literal("call_seedance"),
    arguments: z
      .object({
        prompt: z.string().min(2).max(2000),
        durationSeconds: z.number().int().min(4).max(12).default(5),
      })
      .strict(),
  }),
]);
export type AgentTool = z.infer<typeof AgentToolSchema>;

// ── 决策（带理由 + 证据）──────────────────────────────────────
const decisionMeta = z.object({
  reason: z.string().min(1).max(2000),
  evidence: z.array(AgentEvidenceSchema).max(8),
});

export const AgentDecisionSchema = z.union([
  AgentToolSchema.and(decisionMeta).and(
    z.object({ type: z.literal("tool") }),
  ),
  z
    .object({
      type: z.literal("finish"),
      answer: z.string().min(1).max(8000),
      reason: z.string().min(1).max(2000),
      evidence: z.array(AgentEvidenceSchema).max(8),
      gapDecision: GapDecisionSchema.optional(),
    })
    .strict(),
]);
export type AgentDecision = z.infer<typeof AgentDecisionSchema>;

// ── 观察 ──────────────────────────────────────────────────────
export const AgentObservationSchema = z.discriminatedUnion("name", [
  z.object({
    name: z.literal("get_video_metadata"),
    metadata: VideoMetadataSchema,
  }),
  z.object({
    name: z.literal("search_knowledge_cases"),
    matches: z.array(KnowledgeCaseMatchSchema).max(3),
  }),
  z.object({
    name: z.literal("list_candidate_materials"),
    candidates: z.array(AgentCandidateMaterialSchema).max(50),
    requiredAssetTypes: z.array(AssetTypeSchema),
    allowVideoGeneration: z.boolean(),
    maxPaidCalls: z.number().int().min(0),
  }),
  z.object({
    name: z.literal("call_seedance"),
    jobId: z.string().min(1),
    status: z.enum(["queued", "running", "succeeded", "failed", "fallback"]),
  }),
]);
export type AgentObservation = z.infer<typeof AgentObservationSchema>;

// ── 轨迹 ──────────────────────────────────────────────────────
// observationId 由执行引擎分配，模型不能伪造；证据引用据此定位观察。
export const AgentTraceSchema = z.object({
  observationId: z.string().min(1).max(64),
  decision: AgentToolSchema,
  result: AgentObservationSchema,
});
export type AgentTrace = z.infer<typeof AgentTraceSchema>;

// ── 结果 ──────────────────────────────────────────────────────
export const AgentResultSchema = z.object({
  status: z.enum(["completed", "fallback"]),
  answer: z.string(),
  trace: z.array(AgentTraceSchema).max(4),
  gapDecision: GapDecisionSchema.optional(),
  fallbackReason: z.string().optional(),
});
export type AgentResult = z.infer<typeof AgentResultSchema>;
