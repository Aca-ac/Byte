import { z } from "zod";
import {
  ContentBriefSchema,
  MaterialAssetSchema,
  PlanningMemorySchema,
  ViralStructureSchema,
} from "./schemas";
import {
  CreativePipelineResultSchema,
  CreativeStreamEventSchema,
} from "./streaming";

export const PlanningRunStatusSchema = z.enum([
  "queued",
  "running",
  "succeeded",
  "fallback",
  "failed",
]);
export type PlanningRunStatus = z.infer<typeof PlanningRunStatusSchema>;

export const PlanningRunInputSchema = z.object({
  structure: ViralStructureSchema,
  brief: ContentBriefSchema,
  materials: z.array(MaterialAssetSchema).default([]),
  memory: PlanningMemorySchema.optional(),
});
export type PlanningRunInput = z.infer<typeof PlanningRunInputSchema>;

export const PlanningRunRecordSchema = z.object({
  runId: z.string().min(1),
  ownerId: z.string().min(1),
  version: z.number().int().nonnegative(),
  token: z.string(),
  lease: z.object({ key: z.string(), token: z.string() }).optional(),
  status: PlanningRunStatusSchema,
  input: PlanningRunInputSchema,
  events: z.array(CreativeStreamEventSchema),
  sequence: z.number().int().nonnegative(),
  result: CreativePipelineResultSchema.optional(),
  idempotencyKey: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PlanningRunRecord = z.infer<typeof PlanningRunRecordSchema>;
