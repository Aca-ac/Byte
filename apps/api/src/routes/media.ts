import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { resolveUploadDir } from "../utils/storagePaths";
import { canAccessMedia } from "../services/mediaAccess";
import { requestOwner } from "../services/ownership";

const UPLOAD_DIR = resolveUploadDir();

// UUID v4 pattern — rejects path traversal attempts
const UUID_FILENAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i;

const MIME_MAP: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".avi": "video/x-msvideo",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
};

export async function mediaRoutes(app: FastifyInstance) {
  app.get("/media/:filename", async (request, reply) => {
    const { filename } = request.params as { filename: string };

    // Reject non-UUID filenames (path traversal prevention)
    if (!UUID_FILENAME_RE.test(filename)) {
      return reply.status(400).send({
        error: "Invalid media filename",
        code: "BAD_REQUEST",
      });
    }

    const filepath = join(UPLOAD_DIR, filename);
    if (
      !(await canAccessMedia(
        filepath,
        requestOwner(request),
        (request.query as { access?: string }).access,
      ))
    )
      return reply
        .code(404)
        .send({ error: "Media not found", code: "NOT_FOUND" });

    try {
      const fileStat = await stat(filepath);

      if (!fileStat.isFile()) {
        return reply.status(404).send({
          error: "Media not found",
          code: "NOT_FOUND",
        });
      }

      const ext = filename.slice(filename.lastIndexOf(".")).toLowerCase();
      const contentType = MIME_MAP[ext] ?? "application/octet-stream";

      reply.type(contentType);
      reply.header("cache-control", "private, no-store");
      reply.header("x-content-type-options", "nosniff");
      if (contentType === "image/svg+xml")
        reply.header("content-security-policy", "sandbox; default-src 'none'");
      return reply.send(createReadStream(filepath));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return reply.status(404).send({
          error: "Media not found",
          code: "NOT_FOUND",
        });
      }
      throw err;
    }
  });
}
