import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import {
  normalizeProjectUsername,
  projectRepository,
} from "../services/projectStore";

function badRequest(error: string) {
  return { error, code: "BAD_REQUEST" };
}

function notFound(error: string) {
  return { error, code: "NOT_FOUND" };
}

const projectBodyJsonSchema = {
  type: "object",
  required: ["project"],
  additionalProperties: false,
  properties: {
    project: { type: "object" },
  },
} as const;

function readParams(request: { params: unknown }) {
  const params = request.params as { username?: string; projectId?: string };
  return {
    username: normalizeProjectUsername(params.username ?? ""),
    projectId: params.projectId,
  };
}

export async function projectRoutes(app: FastifyInstance) {
  app.get("/api/users/:username/projects", async (request, reply) => {
    try {
      const { username } = readParams(request);
      return { username, projects: await projectRepository.list(username) };
    } catch (error) {
      return reply
        .status(400)
        .send(
          badRequest(
            error instanceof Error ? error.message : "Invalid username",
          ),
        );
    }
  });

  app.get(
    "/api/users/:username/projects/:projectId",
    async (request, reply) => {
      try {
        const { username, projectId } = readParams(request);
        const project = await projectRepository.get(username, projectId ?? "");
        if (!project) {
          return reply.status(404).send(notFound("Project not found"));
        }
        return { username, project };
      } catch (error) {
        return reply
          .status(400)
          .send(
            badRequest(
              error instanceof Error ? error.message : "Invalid username",
            ),
          );
      }
    },
  );

  app.post(
    "/api/users/:username/projects",
    { schema: { body: projectBodyJsonSchema } },
    async (request, reply) => {
      try {
        const { username } = readParams(request);
        const body = request.body as { project?: unknown };
        const project = await projectRepository.upsert(username, body.project);
        return reply.status(201).send({ username, project });
      } catch (error) {
        if (error instanceof ZodError) throw error;
        return reply
          .status(400)
          .send(
            badRequest(
              error instanceof Error ? error.message : "Invalid project",
            ),
          );
      }
    },
  );

  app.put(
    "/api/users/:username/projects/:projectId",
    { schema: { body: projectBodyJsonSchema } },
    async (request, reply) => {
      try {
        const { username, projectId } = readParams(request);
        const body = request.body as { project?: { id?: string } };
        if (!projectId || body.project?.id !== projectId) {
          return reply
            .status(400)
            .send(badRequest("Project id in body must match route id"));
        }
        const project = await projectRepository.upsert(username, body.project);
        return { username, project };
      } catch (error) {
        if (error instanceof ZodError) throw error;
        return reply
          .status(400)
          .send(
            badRequest(
              error instanceof Error ? error.message : "Invalid project",
            ),
          );
      }
    },
  );

  app.delete(
    "/api/users/:username/projects/:projectId",
    async (request, reply) => {
      try {
        const { username, projectId } = readParams(request);
        const deleted = await projectRepository.delete(
          username,
          projectId ?? "",
        );
        if (!deleted) {
          return reply.status(404).send(notFound("Project not found"));
        }
        return { username, projectId, deleted: true };
      } catch (error) {
        return reply
          .status(400)
          .send(
            badRequest(
              error instanceof Error ? error.message : "Invalid username",
            ),
          );
      }
    },
  );
}
