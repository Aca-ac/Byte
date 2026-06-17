import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { MaterialAssetSchema, ViralStructureSchema } from "@bod/shared";
import { analyzeMaterials } from "../analysis/materialAnalysis";

const genericBodySchema = {
  type: "object",
  additionalProperties: true,
} as const;

/**
 * Material analysis route. Advances uploaded assets from "pending" to "ready"
 * with a lightweight deterministic analysis (see analyzeMaterials). Accepts an
 * optional reference structure so assets can be mapped to slots, which powers
 * the brief checklist and the material diagnosis downstream.
 */
export async function materialRoutes(app: FastifyInstance) {
  app.post(
    "/api/materials/analyze",
    { schema: { body: genericBodySchema } },
    async (request, reply) => {
      try {
        const body = request.body as { assets?: unknown[]; structure?: unknown };
        const assets = Array.isArray(body.assets)
          ? body.assets.map((asset) => MaterialAssetSchema.parse(asset))
          : [];
        const structure = body.structure
          ? ViralStructureSchema.parse(body.structure)
          : undefined;
        return { assets: analyzeMaterials(assets, structure) };
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.status(400).send({
            error: "Request validation failed",
            code: "ZOD_VALIDATION_ERROR",
            details: error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          });
        }
        throw error;
      }
    },
  );
}
