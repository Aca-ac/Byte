import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { ZodError } from "zod";
import {
  getMaskedAiConfig,
  getMiMoConfig,
  getDeepSeekConfig,
  getSeedanceConfig,
  setMiMoConfig,
  setDeepSeekConfig,
  setSeedanceConfig,
} from "../config/runtimeConfigStore";

// ── Admin 认证中间件 ──────────────────────────────────────────────────
// 所有 /api/admin/* 端点要求 Bearer <ADMIN_TOKEN>。
// ADMIN_TOKEN 由环境变量提供，Demo 默认值为 "demo-admin-token"。

function getAdminToken(): string {
  return process.env.ADMIN_TOKEN ?? "demo-admin-token";
}

function verifyAdminToken(token: string | undefined): boolean {
  const expected = getAdminToken();
  if (!expected) return true; // 未设置 ADMIN_TOKEN 则放行（仅开发环境）
  return token != null && token.length > 0 && token === expected;
}

function extractBearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1];
}

async function adminAuthGuard(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const token = extractBearerToken(request);
  if (!verifyAdminToken(token)) {
    void reply.status(401).send({
      error: "Unauthorized: invalid or missing admin token",
      code: "UNAUTHORIZED",
    });
  }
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

// ── 路由注册 ─────────────────────────────────────────────────────────

export async function adminConfigRoutes(app: FastifyInstance) {
  // 所有 admin 路由添加认证守卫
  app.addHook("onRequest", async (request, reply) => {
    if (request.url.startsWith("/api/admin")) {
      await adminAuthGuard(request, reply);
    }
  });

  // ── GET /api/admin/config ─────────────────────────────────────────
  // 返回所有 AI provider 配置，API key 脱敏

  app.get("/api/admin/config", async () => {
    return getMaskedAiConfig();
  });

  // ── PUT /api/admin/config/mimo ────────────────────────────────────

  app.put("/api/admin/config/mimo", async (request, reply) => {
    try {
      const updated = setMiMoConfig(request.body);
      // 返回脱敏后的 key
      return {
        ...updated,
        apiKey:
          updated.apiKey.length > 8
            ? updated.apiKey.slice(0, 4) + "****" + updated.apiKey.slice(-4)
            : "****",
      };
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  // ── PUT /api/admin/config/deepseek ────────────────────────────────

  app.put("/api/admin/config/deepseek", async (request, reply) => {
    try {
      const updated = setDeepSeekConfig(request.body);
      return {
        ...updated,
        apiKey:
          updated.apiKey.length > 8
            ? updated.apiKey.slice(0, 4) + "****" + updated.apiKey.slice(-4)
            : "****",
      };
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  // ── PUT /api/admin/config/seedance ────────────────────────────────

  app.put("/api/admin/config/seedance", async (request, reply) => {
    try {
      const updated = setSeedanceConfig(request.body);
      return {
        ...updated,
        apiKey:
          updated.apiKey.length > 8
            ? updated.apiKey.slice(0, 4) + "****" + updated.apiKey.slice(-4)
            : "****",
      };
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  // ── POST /api/admin/config/test-connection ────────────────────────
  // 测试各提供者连接。使用配置的 baseUrl 发送请求，返回连接状态。
  // 错误信息安全脱敏，不暴露内部细节。

  async function testProviderConnection(
    provider: string,
    baseUrl: string,
    apiKey: string,
  ): Promise<{ ok: boolean; message: string }> {
    if (!apiKey || apiKey.length === 0) {
      return { ok: false, message: "API key not configured" };
    }

    if (!baseUrl) {
      return { ok: false, message: "Base URL not configured" };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);

      const response = await fetch(`${baseUrl}/models`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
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
      // 安全脱敏：不暴露 URL 中的 key 或详细网络错误
      if (msg.includes("abort")) {
        return { ok: false, message: `${provider} connection timed out` };
      }
      return { ok: false, message: `${provider} connection failed` };
    }
  }

  app.post("/api/admin/config/test-connection", async (request, reply) => {
    const body = request.body as { provider?: string } | undefined;
    const target = body?.provider ?? "all";

    const results: Record<string, { ok: boolean; message: string }> = {};

    if (target === "all" || target === "mimo") {
      const config = getMiMoConfig();
      results.mimo = await testProviderConnection(
        "MiMo",
        config.baseUrl,
        config.apiKey,
      );
    }

    if (target === "all" || target === "deepseek") {
      const config = getDeepSeekConfig();
      results.deepseek = await testProviderConnection(
        "DeepSeek",
        config.baseUrl,
        config.apiKey,
      );
    }

    if (target === "all" || target === "seedance") {
      const config = getSeedanceConfig();
      results.seedance = await testProviderConnection(
        "Seedance",
        config.baseUrl,
        config.apiKey,
      );
    }

    if (Object.keys(results).length === 0) {
      return reply.status(400).send({
        error: `Unknown provider: ${target}`,
        code: "BAD_REQUEST",
      });
    }

    return results;
  });
}
