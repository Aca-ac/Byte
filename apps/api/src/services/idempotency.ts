import type { FastifyInstance, FastifyRequest } from "fastify";
import { contentHash } from "./contentHash";
import { requestOwner } from "./ownership";
import { durableMode } from "../workflows/config";

interface CachedResponse {
  status: number;
  body: string;
}
interface Entry {
  hash: string;
  expiresAt: number;
  response: Promise<CachedResponse>;
  resolve: (response: CachedResponse) => void;
}

export function registerIdempotency(app: FastifyInstance): void {
  const entries = new Map<string, Entry>();
  const requests = new WeakMap<FastifyRequest, { key: string; entry: Entry }>();
  const routes = new Set([
    "/api/video/workflows",
    "/api/video/generate",
    "/api/creative/pipeline",
  ]);
  app.addHook("preHandler", async (request, reply) => {
    if (request.method !== "POST" || !routes.has(request.url)) return;
    if (request.url === "/api/video/workflows" && durableMode()) return;
    const token = request.headers["idempotency-key"];
    if (token === undefined) return;
    if (typeof token !== "string" || !/^[\w-]{1,128}$/.test(token)) {
      return reply
        .code(400)
        .send({ error: "Invalid idempotency key", code: "BAD_REQUEST" });
    }
    const now = Date.now();
    for (const [key, entry] of entries)
      if (entry.expiresAt < now) entries.delete(key);
    const key = `${requestOwner(request)}:${request.url}:${token}`;
    const hash = contentHash(request.body);
    const existing = entries.get(key);
    if (existing) {
      if (existing.hash !== hash)
        return reply.code(409).send({
          error: "Idempotency key was used with different input",
          code: "IDEMPOTENCY_CONFLICT",
        });
      const response = await existing.response;
      return reply
        .code(response.status)
        .type("application/json")
        .send(response.body);
    }
    if (entries.size >= 1000)
      return reply
        .code(503)
        .send({ error: "Request capacity reached", code: "CAPACITY_EXCEEDED" });
    let resolve!: Entry["resolve"];
    const response = new Promise<CachedResponse>((complete) => {
      resolve = complete;
    });
    const entry = {
      hash,
      expiresAt: Number.POSITIVE_INFINITY,
      response,
      resolve,
    };
    entries.set(key, entry);
    requests.set(request, { key, entry });
  });
  app.addHook("onSend", async (request, reply, payload) => {
    const record = requests.get(request);
    if (record) {
      const body =
        typeof payload === "string"
          ? payload
          : JSON.stringify({
              error: "Unsupported response",
              code: "INTERNAL_ERROR",
            });
      record.entry.resolve({ status: reply.statusCode, body });
      record.entry.expiresAt = Date.now() + 60 * 60 * 1000;
      if (reply.statusCode >= 500) entries.delete(record.key);
      requests.delete(request);
    }
    return payload;
  });
  app.addHook("preClose", async () => {
    for (const entry of entries.values())
      entry.resolve({
        status: 503,
        body: JSON.stringify({ error: "Server closed", code: "SERVER_CLOSED" }),
      });
    entries.clear();
  });
}
