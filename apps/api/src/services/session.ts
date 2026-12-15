import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { normalizeProjectUsername } from "./projectStore";

const cookie = "bod_session";
const lifetime = 8 * 60 * 60;
const sessionSchema = z.object({
  owner: z.string(),
  expires: z.number().int(),
});
const credentialsSchema = z.object({
  username: z.string().min(1).max(64),
  credential: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();

export function protectedMode(): boolean {
  const mode = process.env.BOD_AUTH_MODE;
  if (mode !== undefined && mode !== "protected" && mode !== "demo")
    throw new Error("Invalid BOD_AUTH_MODE");
  if (process.env.NODE_ENV === "production" && mode === "demo")
    throw new Error("Demo identity is unavailable in production");
  return mode === "protected" || process.env.NODE_ENV === "production";
}

function equal(left: string, right: string): boolean {
  const actual = Buffer.from(left);
  const expected = Buffer.from(right);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function sessionToken(request: FastifyRequest): string | undefined {
  return request.headers.cookie?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(cookie + "="))?.slice(cookie.length + 1);
}

export function registerSession(app: FastifyInstance): void {
  const enabled = protectedMode();
  const accounts = new Map<string, string>();
  const secret = process.env.BOD_SESSION_SECRET ?? "";
  if (enabled) {
    if (Buffer.byteLength(secret) < 32)
      throw new Error("BOD_SESSION_SECRET requires at least 32 bytes");
    if (Buffer.byteLength(process.env.MEDIA_SIGNING_SECRET ?? "") < 32)
      throw new Error("MEDIA_SIGNING_SECRET requires at least 32 bytes");
    const entries = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/))
      .parse(JSON.parse(process.env.BOD_ACCOUNTS_JSON ?? "{}"));
    for (const [username, digest] of Object.entries(entries)) {
      const owner = normalizeProjectUsername(username);
      if (owner.toLowerCase() === "demo" || accounts.has(owner))
        throw new Error("Invalid or duplicate configured account");
      accounts.set(owner, digest);
    }
    if (!accounts.size) throw new Error("BOD_ACCOUNTS_JSON requires an account");
  }

  function signature(payload: string, digest: string): string {
    return createHmac("sha256", secret).update(digest).update(".").update(payload).digest("base64url");
  }

  const cookieFlags = "Path=/; HttpOnly; SameSite=Strict" +
    (process.env.NODE_ENV === "production" ? "; Secure" : "");
  app.decorateRequest("verifiedOwner", null);
  app.addHook("onRequest", async (request, reply) => {
    if (!enabled) return;
    const token = sessionToken(request);
    if (token && token.length < 512) {
      const [payload, supplied, extra] = token.split(".");
      if (payload && supplied && extra === undefined) {
        try {
          const session = sessionSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
          const digest = accounts.get(session.owner);
          if (digest && session.expires > Date.now() && equal(supplied, signature(payload, digest)))
            request.verifiedOwner = session.owner;
        } catch {
          request.verifiedOwner = null;
        }
      }
    }

    const path = request.routeOptions.url;
    if (path === "/api/session" || path === "/health" || path === "/ready" ||
        (path === "/metrics" && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.raw.socket.remoteAddress ?? "")) ||
        path?.startsWith("/api/admin/") || !path ||
        request.method === "OPTIONS" ||
        (["GET", "HEAD"].includes(request.method) &&
          ["/api/templates", "/media/:filename", "/api/renders/:filename", "/api/generated-videos/:filename"].includes(path)))
      return;
    if (!request.verifiedOwner)
      return reply.code(401).send({ error: "请先登录", code: "UNAUTHORIZED" });
  });

  app.get("/api/session", async (request, reply) => {
    reply.header("cache-control", "no-store");
    return { protected: enabled, username: request.verifiedOwner };
  });
  app.post("/api/session", {
    schema: { body: {
      type: "object", required: ["username"], additionalProperties: false,
      properties: {
        username: { type: "string", minLength: 1, maxLength: 64 },
        credential: { type: "string", pattern: "^[a-f0-9]{64}$" },
      },
    } },
  }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    const input = credentialsSchema.parse(request.body);
    let owner: string;
    try {
      owner = normalizeProjectUsername(input.username);
    } catch {
      return reply.code(400).send({ error: "用户名格式无效", code: "BAD_REQUEST" });
    }
    if (enabled) {
      const digest = accounts.get(owner);
      const received = createHash("sha256").update(input.credential ?? "").digest("hex");
      if (!equal(received, digest ?? "0".repeat(64)) || !digest)
        return reply.code(401).send({ error: "用户名或访问凭证不正确", code: "UNAUTHORIZED" });
      const payload = Buffer.from(JSON.stringify({ owner, expires: Date.now() + lifetime * 1000 })).toString("base64url");
      reply.header("set-cookie", `${cookie}=${payload}.${signature(payload, digest)}; ${cookieFlags}; Max-Age=${lifetime}`);
    }
    return { protected: enabled, username: owner };
  });
  app.delete("/api/session", async (_request, reply) => {
    return reply.header("set-cookie", `${cookie}=; ${cookieFlags}; Max-Age=0`).code(204).send();
  });
}

declare module "fastify" {
  interface FastifyRequest {
    verifiedOwner: string | null;
  }
}
