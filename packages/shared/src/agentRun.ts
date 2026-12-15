import { z } from "zod";
import { AgentInputSchema, AgentTraceSchema } from "./agent";
import { GapDecisionSchema } from "./agentEvaluation";
import { ProviderCheckpointSchema } from "./workflowQueue";

export const AgentRunStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "fallback",
  "failed",
]);
export type AgentRunStatus = z.infer<typeof AgentRunStatusSchema>;

export const AgentRunResultSchema = z.object({
  answer: z.string().min(1),
  gapDecision: GapDecisionSchema.optional(),
  fallbackReason: z.string().optional(),
});
export type AgentRunResult = z.infer<typeof AgentRunResultSchema>;

// 独立 AgentRun：runId、owner、版本（CAS）、执行权（token+lease）、
// 已消耗预算（round）、下一状态（status）与已完成观察（observations）。
export const AgentRunRecordSchema = z.object({
  runId: z.string().min(1),
  ownerId: z.string().min(1),
  version: z.number().int().nonnegative(),
  token: z.string(),
  lease: z.object({ key: z.string(), token: z.string() }).optional(),
  status: AgentRunStatusSchema,
  round: z.number().int().min(0).max(4),
  input: AgentInputSchema,
  observations: z.array(AgentTraceSchema),
  paidActions: z.record(z.string(), ProviderCheckpointSchema).default({}),
  result: AgentRunResultSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AgentRunRecord = z.infer<typeof AgentRunRecordSchema>;
