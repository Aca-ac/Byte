import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import type { FastifyInstance } from "fastify";

const UPLOAD_DIR = join(process.cwd(), "uploads");
const ALLOWED_MIMETYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-msvideo",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "text/plain",
]);

function assetTypeFromMime(mime: string): "video" | "image" | "text" | "audio" {
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  return "text";
}

async function drain(stream: Readable): Promise<void> {
  try {
    for await (const _chunk of stream) {
      // consume and discard rejected file stream so the multipart parser can advance
    }
  } catch {
    // stream error (client abort, truncation) — intentionally discard
  }
}

export async function uploadRoutes(app: FastifyInstance) {
  await mkdir(UPLOAD_DIR, { recursive: true });

  app.post("/api/upload", async (request, reply) => {
    const file = await request.file();

    if (!file) {
      return reply.status(400).send({
        error: "No file in request",
        code: "BAD_REQUEST",
      });
    }

    if (!ALLOWED_MIMETYPES.has(file.mimetype)) {
      return reply.status(400).send({
        error: `Unsupported file type: ${file.mimetype}`,
        code: "BAD_REQUEST",
      });
    }

    const ext = file.filename.split(".").pop() ?? "bin";
    const storedName = `${randomUUID()}.${ext}`;
    const filepath = join(UPLOAD_DIR, storedName);

    await pipeline(file.file, createWriteStream(filepath));

    const fileStat = await stat(filepath);

    return {
      id: `asset-${randomUUID()}`,
      type: assetTypeFromMime(file.mimetype),
      label: file.filename,
      description: `${file.filename} (${file.mimetype}, ${(fileStat.size / 1024).toFixed(1)}KB)`,
      tags: [file.mimetype.split("/")[0], ext],
      usableForSlotIds: [],
      strength: 0.5,
      filePath: filepath,
      storedAs: storedName,
      sizeBytes: fileStat.size,
      mimeType: file.mimetype,
    };
  });

  app.post("/api/upload/batch", async (request, reply) => {
    const results: unknown[] = [];
    const errors: unknown[] = [];

    for await (const part of request.files()) {
      if (!ALLOWED_MIMETYPES.has(part.mimetype)) {
        errors.push({
          filename: part.filename,
          error: `Unsupported file type: ${part.mimetype}`,
        });
        await drain(part.file);
        continue;
      }

      const ext = part.filename.split(".").pop() ?? "bin";
      const storedName = `${randomUUID()}.${ext}`;
      const filepath = join(UPLOAD_DIR, storedName);

      await pipeline(part.file, createWriteStream(filepath));

      const fileStat = await stat(filepath);

      results.push({
        id: `asset-${randomUUID()}`,
        type: assetTypeFromMime(part.mimetype),
        label: part.filename,
        description: `${part.filename} (${part.mimetype}, ${(fileStat.size / 1024).toFixed(1)}KB)`,
        tags: [part.mimetype.split("/")[0], ext],
        usableForSlotIds: [],
        strength: 0.5,
        filePath: filepath,
        storedAs: storedName,
        sizeBytes: fileStat.size,
        mimeType: part.mimetype,
      });
    }

    if (results.length === 0 && errors.length > 0) {
      return reply.status(400).send({
        error: "All files rejected",
        code: "BAD_REQUEST",
        details: errors,
      });
    }

    return { assets: results, errors: errors.length > 0 ? errors : undefined };
  });
}
