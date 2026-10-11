import { z } from "zod";
import { KnowledgeCaseMatchSchema, VideoMetadataSchema } from "./schemas";

export const AgentInputSchema = z.object({
  objective: z.string().min(1).max(4000),
  allowVideoGeneration: z.boolean().default(false),
});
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
    name: z.literal("call_seedance"),
    arguments: z
      .object({
        prompt: z.string().min(2).max(2000),
        durationSeconds: z.number().int().min(4).max(12).default(5),
      })
      .strict(),
  }),
]);
export const AgentDecisionSchema = z.union([
  AgentToolSchema.and(z.object({ type: z.literal("tool") })),
  z
    .object({ type: z.literal("finish"), answer: z.string().min(1).max(8000) })
    .strict(),
]);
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
    name: z.literal("call_seedance"),
    jobId: z.string().min(1),
    status: z.enum(["queued", "running", "succeeded", "failed", "fallback"]),
  }),
]);
export const AgentTraceSchema = z.object({
  decision: AgentToolSchema,
  result: AgentObservationSchema,
});
export const AgentResultSchema = z.object({
  status: z.enum(["completed", "budget-exhausted"]),
  answer: z.string(),
  trace: z.array(AgentTraceSchema).max(4),
});
export type AgentTool = z.infer<typeof AgentToolSchema>;
export type AgentInput = z.input<typeof AgentInputSchema>;
export type AgentTrace = z.infer<typeof AgentTraceSchema>;
