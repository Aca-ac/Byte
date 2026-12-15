import type { FastifyInstance } from "fastify";
import { normalizeProjectUsername } from "./projectStore";
import { join, resolve, relative, isAbsolute } from "node:path";
import { resolveUploadDir } from "../utils/storagePaths";
import { canAccessMedia } from "./mediaAccess";
import { generatedVideoDir } from "./generatedVideoStore";
import { getPublicBaseUrl } from "../config/runtimeConfigStore";
import { protectedMode } from "./session";

export function requestOwner(request: {
  headers: Record<string, unknown>;
  verifiedOwner?: string | null;
}): string {
  if (protectedMode()) return request.verifiedOwner ?? "";
  const value = request.headers["x-user-id"];
  if (value === undefined) return "demo";
  if (typeof value !== "string")
    throw Object.assign(new Error("Invalid user identity"), {
      statusCode: 400,
    });
  try {
    return normalizeProjectUsername(decodeURIComponent(value));
  } catch {
    throw Object.assign(new Error("Invalid user identity"), {
      statusCode: 400,
    });
  }
}

export function registerOwnership(app: FastifyInstance): void {
  app.addHook("preHandler", async (request, reply) => {
    const owner = requestOwner(request);
    const params = request.params as { username?: string };
    if (params.username) {
      let username: string;
      try {
        username = normalizeProjectUsername(params.username);
      } catch {
        return reply
          .code(400)
          .send({ error: "Invalid username", code: "BAD_REQUEST" });
      }
      if (username !== owner)
        return reply
          .code(404)
          .send({ error: "Project not found", code: "NOT_FOUND" });
    }
    const body = request.body as { uploadedFileName?: unknown } | undefined;
    if (body?.uploadedFileName !== undefined) {
      if (
        typeof body.uploadedFileName !== "string" ||
        !/^[0-9a-f-]{36}\.[a-z0-9]+$/i.test(body.uploadedFileName)
      )
        return reply.code(400).send({ error: "Invalid upload filename" });
      if (
        !(await canAccessMedia(
          join(resolveUploadDir(), body.uploadedFileName),
          owner,
        ))
      )
        return reply.code(404).send({ error: "Media not found" });
    }
    const files = new Set<string>();
    const inspect = (value: unknown, key = "", depth = 0): void => {
      if (depth > 30)
        throw Object.assign(new Error("Request nesting too deep"), {
          statusCode: 400,
        });
      if (Array.isArray(value)) {
        for (const entry of value) inspect(entry, key, depth + 1);
      } else if (value && typeof value === "object") {
        for (const [name, entry] of Object.entries(value))
          inspect(entry, name, depth + 1);
      } else if (typeof value === "string") {
        if (key === "filePath") {
          const filepath = resolve(value);
          const location = relative(resolve(resolveUploadDir()), filepath);
          if (location.startsWith("..") || isAbsolute(location) || !location)
            throw Object.assign(new Error("Invalid material path"), {
              statusCode: 400,
            });
          files.add(filepath);
        }
        if (/^(publicUrl|imageUrl|mediaUrl|videoUrl|url)$/.test(key)) {
          const url = new URL(value, "http://local");
          const publicBase = getPublicBaseUrl();
          if (
            /^https?:\/\//i.test(value) &&
            url.origin !== new URL(publicBase || "http://local").origin &&
            !["localhost", "127.0.0.1"].includes(url.hostname)
          )
            return;
          const pathname = url.pathname;
          const match =
            /^\/(media|api\/renders|api\/generated-videos)\/([^/]+)$/.exec(
              pathname,
            );
          if (match) {
            if (!/^(?:(job|clip)-)?[0-9a-f-]{36}\.[a-z0-9]+$/i.test(match[2]))
              throw Object.assign(new Error("Invalid media reference"), {
                statusCode: 400,
              });
            const directory =
              match[1] === "media"
                ? resolveUploadDir()
                : match[1] === "api/renders"
                  ? join(process.cwd(), "renders")
                  : generatedVideoDir();
            files.add(join(directory, match[2]));
          }
        }
      }
    };
    inspect(request.body);
    for (const filepath of files)
      if (!(await canAccessMedia(filepath, owner)))
        return reply
          .code(404)
          .send({ error: "Media not found", code: "NOT_FOUND" });
  });
}
