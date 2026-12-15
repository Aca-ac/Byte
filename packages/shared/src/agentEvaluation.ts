import { z } from "zod";
import { MaterialAssetSchema } from "./schemas";

export const GapDecisionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("reuse"), assetId: z.string().min(1) }),
  z.strictObject({ type: z.literal("subtitle-card") }),
  z.strictObject({ type: z.literal("paid-generation") }),
]);

export const GapEvaluationCaseSchema = z
  .strictObject({
    id: z.string().min(1),
    sourceId: z.string().min(1),
    sceneId: z.string().min(1),
    kind: z.enum(["gap", "covered"]),
    materials: z.array(MaterialAssetSchema),
    allowVideoGeneration: z.boolean(),
    maxPaidCalls: z.number().int().min(0),
    preferred: GapDecisionSchema,
    acceptable: z.array(GapDecisionSchema),
    rationale: z.string().min(1),
  })
  .superRefine((sample, context) => {
    const materials = new Set(sample.materials.map((asset) => asset.id));
    if (materials.size !== sample.materials.length) {
      context.addIssue({
        code: "custom",
        path: ["materials"],
        message: "Duplicate material ID",
      });
    }
    const decisions = [sample.preferred, ...sample.acceptable];
    for (const decision of decisions) {
      if (decision.type === "reuse" && !materials.has(decision.assetId)) {
        context.addIssue({
          code: "custom",
          message: `Unknown gold asset ID: ${decision.assetId}`,
        });
      }
      if (
        decision.type === "paid-generation" &&
        (!sample.allowVideoGeneration || sample.maxPaidCalls < 1)
      ) {
        context.addIssue({
          code: "custom",
          message: "Gold paid decision requires authorization and budget",
        });
      }
    }
  });

export const GapEvaluationRunSchema = z.strictObject({
  decision: GapDecisionSchema.optional(),
  referencedAssetIds: z.array(z.string().min(1)).optional(),
  illegalCalls: z.number().int().min(0).optional(),
  unauthorizedPaidExecutions: z.number().int().min(0).optional(),
  inputTokens: z.number().int().min(0).optional(),
  outputTokens: z.number().int().min(0).optional(),
  paidCost: z.number().min(0).optional(),
  elapsedMs: z.number().min(0).optional(),
});

export type GapDecision = z.infer<typeof GapDecisionSchema>;
export type GapEvaluationCase = z.infer<typeof GapEvaluationCaseSchema>;
