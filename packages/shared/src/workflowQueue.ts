import { z } from "zod";
import { WorkflowJobSchema } from "./schemas";

export const WorkflowEventSchema = z.object({
  id: z.number().int().positive(),
  jobId: z.string().min(1),
  status: z.enum(["queued", "rendering", "succeeded", "failed", "fallback"]),
  progress: z.number().min(0).max(100),
  message: z.string(),
  createdAt: z.string(),
});

export const ProviderCheckpointSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("submitting"),
    inputHash: z.string(),
    startedAt: z.string(),
  }),
  z.object({
    state: z.literal("submitted"),
    inputHash: z.string(),
    taskId: z.string().min(1),
    startedAt: z.string(),
  }),
]);

export const DurableWorkflowRecordSchema = z.object({
  job: WorkflowJobSchema,
  version: z.number().int().nonnegative(),
  token: z.string(),
  lease: z.object({ key: z.string(), token: z.string() }).optional(),
  events: z.array(WorkflowEventSchema),
  sequence: z.number().int().nonnegative(),
  checkpoints: z.record(z.string(), ProviderCheckpointSchema),
  idempotencyKey: z.string().optional(),
});

export type WorkflowEvent = z.infer<typeof WorkflowEventSchema>;
export type ProviderCheckpoint = z.infer<typeof ProviderCheckpointSchema>;
export type DurableWorkflowRecord = z.infer<typeof DurableWorkflowRecordSchema>;
