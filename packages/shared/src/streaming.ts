import { z } from "zod";
import {
  CreativeRunSchema,
  ExecutablePlanSchema,
  GapReportSchema,
  GeneratedTimelineSchema,
  MaterialDiagnosisSchema,
  StoryboardDraftSchema,
  TimelineSceneSchema,
} from "./schemas";

export const CreativePipelineResultSchema = z.object({
  storyboard: StoryboardDraftSchema,
  diagnosis: MaterialDiagnosisSchema,
  executablePlan: ExecutablePlanSchema,
  run: CreativeRunSchema,
});
export const PlanStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gapReport"), payload: GapReportSchema }),
  z.object({ type: z.literal("scene"), payload: TimelineSceneSchema }),
  z.object({ type: z.literal("timeline"), payload: GeneratedTimelineSchema }),
  z.object({ type: z.literal("done") }),
]);
export const CreativeStreamEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("stage"),
    payload: z.enum([
      "material-understanding",
      "transfer-planning",
      "scene-routes",
    ]),
  }),
  z.object({ type: z.literal("scene"), payload: TimelineSceneSchema }),
  z.object({
    type: z.literal("result"),
    payload: CreativePipelineResultSchema,
  }),
  z.object({ type: z.literal("error"), payload: z.string() }),
  z.object({ type: z.literal("done") }),
]);
export type PlanStreamEvent = z.infer<typeof PlanStreamEventSchema>;
export type CreativeStreamEvent = z.infer<typeof CreativeStreamEventSchema>;
export type CreativePipelineResult = z.infer<
  typeof CreativePipelineResultSchema
>;
