import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import type { FastifyInstance } from "fastify";
import { buildPublicMediaUrl } from "../utils/mediaUrl";
import { resolveUploadDir } from "../utils/storagePaths";
import { registerMediaOwner, mediaCapability } from "../services/mediaAccess";
import { requestOwner } from "../services/ownership";

const UPLOAD_DIR = resolveUploadDir();

/** Per-file size limit: 200 MB (matches @fastify/multipart limit) */
const MAX_FILE_SIZE = 200 * 1024 * 1024;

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
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/webm",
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

    // Buffered size check — @fastify/multipart catches oversized files
    // before they reach the handler, but this provides a clear error for
    // streams that slip past (edge case with certain multipart parsers).
    const ext = file.filename.split(".").pop()?.toLowerCase() ?? "bin";
    const storedName = `${randomUUID()}.${ext}`;
    const filepath = join(UPLOAD_DIR, storedName);

    await pipeline(file.file, createWriteStream(filepath));

    const fileStat = await stat(filepath);

    if (fileStat.size > MAX_FILE_SIZE) {
      await unlink(filepath).catch(() => {});
      return reply.status(413).send({
        error: `File too large: ${(fileStat.size / 1024 / 1024).toFixed(1)}MB exceeds ${MAX_FILE_SIZE / 1024 / 1024}MB limit`,
        code: "FILE_TOO_LARGE",
      });
    }

    await registerMediaOwner(filepath, requestOwner(request));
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
      publicUrl: mediaCapability(
        buildPublicMediaUrl(storedName),
        requestOwner(request),
      ),
      analysisStatus: "pending",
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

      const ext = part.filename.split(".").pop()?.toLowerCase() ?? "bin";
      const storedName = `${randomUUID()}.${ext}`;
      const filepath = join(UPLOAD_DIR, storedName);

      await pipeline(part.file, createWriteStream(filepath));

      const fileStat = await stat(filepath);

      if (fileStat.size > MAX_FILE_SIZE) {
        await unlink(filepath).catch(() => {});
        errors.push({
          filename: part.filename,
          error: `File too large: ${(fileStat.size / 1024 / 1024).toFixed(1)}MB exceeds ${MAX_FILE_SIZE / 1024 / 1024}MB limit`,
        });
        continue;
      }

      await registerMediaOwner(filepath, requestOwner(request));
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
        publicUrl: mediaCapability(
          buildPublicMediaUrl(storedName),
          requestOwner(request),
        ),
        analysisStatus: "pending",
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
