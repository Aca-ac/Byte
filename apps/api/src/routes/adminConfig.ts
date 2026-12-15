import type { FastifyInstance, FastifyRequest } from "fastify";
import { timingSafeEqual } from "node:crypto";
import { protectedMode } from "../services/session";
import { ZodError } from "zod";
import {
  getMaskedAiConfig,
  getMiMoConfig,
  getDeepSeekConfig,
  getSeedanceConfig,
  maskKey,
  setMiMoConfig,
  setDeepSeekConfig,
  setPublicBaseUrl,
  setSeedanceConfig,
} from "../config/runtimeConfigStore";
import {
  activatePromptVersion,
  createPromptVersion,
  getPromptTemplate,
  listPromptTemplates,
  rollbackPromptTemplate,
} from "../config/promptOverrideStore";

// ── Admin 认证 ────────────────────────────────────────────────────────
// Demo 环境可使用默认 token；受保护模式只接受显式的强管理员 token。

function getAdminToken(): string | undefined {
  const configured = process.env.ADMIN_TOKEN?.trim();
  if (!protectedMode()) return configured || "demo-admin-token";
  if (configured && configured.length >= 32 && configured !== "demo-admin-token")
    return configured;
}

function extractBearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1];
}

// ── 错误响应格式 ─────────────────────────────────────────────────────

function formatZodError(error: ZodError) {
  return {
    error: "Request validation failed",
    code: "ZOD_VALIDATION_ERROR",
    details: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  };
}

const promptVersionBodySchema = {
  type: "object",
  required: ["systemPrompt", "userPromptTemplate", "changelog"],
  additionalProperties: false,
  properties: {
    systemPrompt: { type: "string" },
    userPromptTemplate: { type: "string" },
    changelog: { type: "string" },
  },
} as const;

const activeVersionBodySchema = {
  type: "object",
  required: ["version"],
  additionalProperties: false,
  properties: {
    version: { type: "string", minLength: 1 },
  },
} as const;

function promptNotFound(id: string) {
  return { error: `Prompt template ${id} not found`, code: "NOT_FOUND" };
}

// ── 路由注册 ─────────────────────────────────────────────────────────
// 使用 Fastify scoped plugin：addHook 只影响本 scope 内的路由，
// 不会污染其他业务路由。

export async function adminConfigRoutes(app: FastifyInstance) {
  void app.register(async function adminScope(admin) {
    // ── 认证守卫：只对此 scope 内的路由生效 ──────────────────────
    admin.addHook("onRequest", async (request, reply) => {
      const token = extractBearerToken(request);
      const expected = getAdminToken();

      if (!expected) {
        return reply.status(503).send({
          error: "Admin access is not configured",
          code: "ADMIN_DISABLED",
        });
      }
      const received = Buffer.from(token ?? "");
      const configured = Buffer.from(expected);
      if (received.length !== configured.length || !timingSafeEqual(received, configured)) {
        // 使用 return 停止生命周期，防止 handler 继续执行
        return reply.status(401).send({
          error: "Unauthorized: invalid or missing admin token",
          code: "UNAUTHORIZED",
        });
      }
    });

    // ── GET /api/admin/config ─────────────────────────────────────
    // 返回所有 AI provider 配置，API key 脱敏

    admin.get("/api/admin/config", async () => {
      return getMaskedAiConfig();
    });

    // ── Prompt template management ──────────────────────────────

    admin.get("/api/admin/prompts", async () => {
      return { templates: await listPromptTemplates() };
    });

    admin.get("/api/admin/prompts/:id", async (request, reply) => {
      const { id } = request.params as { id: string };
      const template = await getPromptTemplate(id);
      if (!template) return reply.status(404).send(promptNotFound(id));
      return { template };
    });

    admin.post(
      "/api/admin/prompts/:id/versions",
      { schema: { body: promptVersionBodySchema } },
      async (request, reply) => {
        const { id } = request.params as { id: string };
        try {
          const template = await createPromptVersion(id, request.body);
          return reply.status(201).send({ template });
        } catch (error) {
          if (error instanceof ZodError) {
            return reply.status(400).send(formatZodError(error));
          }
          if (error instanceof Error && error.message.includes("not found")) {
            return reply.status(404).send(promptNotFound(id));
          }
          throw error;
        }
      },
    );

    admin.put(
      "/api/admin/prompts/:id/active-version",
      { schema: { body: activeVersionBodySchema } },
      async (request, reply) => {
        const { id } = request.params as { id: string };
        const body = request.body as { version?: string };
        try {
          const template = await activatePromptVersion(id, body.version ?? "");
          return { template };
        } catch (error) {
          if (error instanceof Error && error.message.includes("not found")) {
            return reply.status(404).send(promptNotFound(id));
          }
          return reply.status(400).send({
            error: error instanceof Error ? error.message : "Invalid prompt version",
            code: "BAD_REQUEST",
          });
        }
      },
    );

    admin.post("/api/admin/prompts/:id/rollback", async (request, reply) => {
      const { id } = request.params as { id: string };
      try {
        return { template: await rollbackPromptTemplate(id) };
      } catch (error) {
        if (error instanceof Error && error.message.includes("not found")) {
          return reply.status(404).send(promptNotFound(id));
        }
        return reply.status(400).send({
          error: error instanceof Error ? error.message : "Prompt rollback failed",
          code: "BAD_REQUEST",
        });
      }
    });

    // ── PUT /api/admin/config/mimo ────────────────────────────────

    admin.put("/api/admin/config/mimo", async (request, reply) => {
      try {
        const updated = setMiMoConfig(request.body);
        return { ...updated, apiKey: maskKey(updated.apiKey) };
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.status(400).send(formatZodError(error));
        }
        throw error;
      }
    });

    // ── PUT /api/admin/config/deepseek ────────────────────────────

    admin.put("/api/admin/config/deepseek", async (request, reply) => {
      try {
        const updated = setDeepSeekConfig(request.body);
        return { ...updated, apiKey: maskKey(updated.apiKey) };
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.status(400).send(formatZodError(error));
        }
        throw error;
      }
    });

    // ── PUT /api/admin/config/seedance ────────────────────────────

    admin.put("/api/admin/config/seedance", async (request, reply) => {
      try {
        const updated = setSeedanceConfig(request.body);
        return { ...updated, apiKey: maskKey(updated.apiKey) };
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.status(400).send(formatZodError(error));
        }
        throw error;
      }
    });

    // ── PUT /api/admin/config/public-base-url ───────────────────────

    admin.put("/api/admin/config/public-base-url", async (request, reply) => {
      try {
        const publicBaseUrl = setPublicBaseUrl(request.body);
        return { publicBaseUrl };
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.status(400).send(formatZodError(error));
        }
        throw error;
      }
    });

    // ── POST /api/admin/config/test-connection ────────────────────
    // 测试各提供者连接。使用配置的 baseUrl 发送请求，返回连接状态。
    // 错误信息安全脱敏，不暴露内部细节。

    async function testProviderConnection(
      provider: string,
      baseUrl: string,
      apiKey: string,
      authMode: "bearer" | "api-key" = "bearer",
    ): Promise<{ ok: boolean; message: string }> {
      if (!apiKey || apiKey.length === 0) {
        return { ok: false, message: "API key not configured" };
      }

      if (!baseUrl) {
        return { ok: false, message: "Base URL not configured" };
      }

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5_000);

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (authMode === "api-key") {
          headers["api-key"] = apiKey;
        } else {
          headers.Authorization = `Bearer ${apiKey}`;
        }

        const response = await fetch(`${baseUrl}/models`, {
          headers,
          signal: controller.signal,
        });

        clearTimeout(timeout);

        if (response.ok || response.status === 404) {
          // 404 on /models is still a valid connection (endpoint reached)
          return { ok: true, message: `${provider} connection successful` };
        }

        if (response.status === 401 || response.status === 403) {
          return {
            ok: false,
            message: `${provider} authentication failed — check API key`,
          };
        }

        return {
          ok: false,
          message: `${provider} returned status ${response.status}`,
        };
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Unknown error";
        // 安全脱敏：不暴露 URL 或详细网络错误
        if (msg.includes("abort") || msg.includes("AbortError")) {
          return { ok: false, message: `${provider} connection timed out` };
        }
        return { ok: false, message: `${provider} connection failed` };
      }
    }

    admin.post("/api/admin/config/test-connection", async (request, reply) => {
      const body = request.body as { provider?: string } | undefined;
      const target = body?.provider ?? "all";

      const results: Record<string, { ok: boolean; message: string }> = {};
      const probes: Promise<void>[] = [];

      if (target === "all" || target === "mimo") {
        const config = getMiMoConfig();
        probes.push(
          testProviderConnection(
            "MiMo",
            config.baseUrl,
            config.apiKey,
            "api-key",
          ).then((r) => {
            results.mimo = r;
          }),
        );
      }

      if (target === "all" || target === "deepseek") {
        const config = getDeepSeekConfig();
        probes.push(
          testProviderConnection(
            "DeepSeek",
            config.baseUrl,
            config.apiKey,
          ).then((r) => {
            results.deepseek = r;
          }),
        );
      }

      if (target === "all" || target === "seedance") {
        const config = getSeedanceConfig();
        probes.push(
          testProviderConnection(
            "Seedance",
            config.baseUrl,
            config.apiKey,
          ).then((r) => {
            results.seedance = r;
          }),
        );
      }

      await Promise.all(probes);

      if (Object.keys(results).length === 0) {
        return reply.status(400).send({
          error: `Unknown provider: ${target}`,
          code: "BAD_REQUEST",
        });
      }

      return results;
    });
  });
}
