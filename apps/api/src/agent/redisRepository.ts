import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import {
  AgentRunRecordSchema,
  AgentTraceSchema,
  ProviderCheckpointSchema,
  type AgentParsedInput,
  type AgentRunRecord,
  type AgentRunResult,
  type AgentRunStatus,
  type AgentTrace,
  type ProviderCheckpoint,
} from "@bod/shared";
import type { AgentLease, AgentRunRepository } from "./repository";

const mutateScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {'missing'} end
local record = cjson.decode(raw)
if record.status == 'completed' or record.status == 'fallback' or record.status == 'failed' then
  return {'terminal'}
end
if tostring(record.version) ~= ARGV[1] then return {'version'} end
local action = ARGV[2]
if action == 'claim' then
  local next = cjson.decode(ARGV[4])
  if next.lease and redis.call('GET', next.lease.key) ~= next.lease.token then return {'lease'} end
elseif action == 'reconcile' then
  if record.lease and redis.call('GET', record.lease.key) == record.lease.token then return {'lease'} end
else
  if record.token ~= ARGV[3] then return {'fenced'} end
  if record.lease and redis.call('GET', record.lease.key) ~= record.lease.token then return {'lease'} end
end
redis.call('SET', KEYS[1], ARGV[4])
return {'ok', ARGV[4]}
`;

export class AgentRunRepositoryError extends Error {
  constructor(
    message: string,
    readonly statusCode = 503,
    readonly code = "AGENT_RUN_UNAVAILABLE",
  ) {
    super(message);
  }
}

export class RedisAgentRunRepository implements AgentRunRepository {
  constructor(
    readonly redis: Redis,
    readonly config: { prefix: string; retentionSeconds: number },
  ) {}

  key(suffix: string): string {
    return `${this.config.prefix}:${suffix}`;
  }

  private unavailable(error: unknown): never {
    const failure = new AgentRunRepositoryError("Agent run storage unavailable");
    failure.cause = error;
    throw failure;
  }

  private decode(raw: string): AgentRunRecord {
    return AgentRunRecordSchema.parse(JSON.parse(raw));
  }

  async submit(
    input: AgentParsedInput,
    ownerId: string,
  ): Promise<AgentRunRecord> {
    const runId = `run-${randomUUID()}`;
    const now = new Date().toISOString();
    const record = AgentRunRecordSchema.parse({
      runId,
      ownerId,
      version: 0,
      token: "",
      status: "queued",
      round: 0,
      input,
      observations: [],
      createdAt: now,
      updatedAt: now,
    });
    await this.redis
      .set(this.key(`run:${runId}`), JSON.stringify(record))
      .catch((error: unknown) => this.unavailable(error));
    await this.redis
      .sadd(this.key("outbox"), runId)
      .catch((error: unknown) => this.unavailable(error));
    await this.redis
      .sadd(this.key("active"), runId)
      .catch((error: unknown) => this.unavailable(error));
    return record;
  }

  async read(runId: string): Promise<AgentRunRecord | undefined> {
    const raw = await this.redis
      .get(this.key(`run:${runId}`))
      .catch((error: unknown) => this.unavailable(error));
    return raw ? this.decode(raw) : undefined;
  }

  async get(runId: string, ownerId: string) {
    const record = await this.read(runId);
    return record?.ownerId === ownerId ? record : undefined;
  }

  outstanding(): Promise<number> {
    return this.redis.scard(this.key("active"));
  }
  pending(): Promise<string[]> {
    return this.redis.smembers(this.key("outbox"));
  }
  published(runId: string): Promise<number> {
    return this.redis.srem(this.key("outbox"), runId);
  }
  active(): Promise<string[]> {
    return this.redis.smembers(this.key("active"));
  }

  private async mutate(
    runId: string,
    token: string,
    action: string,
    patch: (record: AgentRunRecord) => AgentRunRecord,
  ): Promise<AgentRunRecord> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const record = await this.read(runId);
      if (!record) throw new AgentRunRepositoryError("Agent run missing", 404);
      const next = patch(structuredClone(record));
      next.version += 1;
      next.updatedAt = new Date().toISOString();
      const encoded = JSON.stringify(next);
      const result = (await this.redis
        .eval(
          mutateScript,
          1,
          this.key(`run:${runId}`),
          record.version,
          action,
          token,
          encoded,
        )
        .catch((error: unknown) => this.unavailable(error))) as string[];
      if (result[0] === "version") continue;
      if (result[0] !== "ok") {
        throw new AgentRunRepositoryError(
          `Agent run ${result[0]}`,
          409,
          `AGENT_RUN_${result[0].toUpperCase()}`,
        );
      }
      const updated = this.decode(result[1]);
      if (["completed", "fallback", "failed"].includes(updated.status)) {
        await this.redis.srem(this.key("active"), runId).catch(() => undefined);
        await this.redis
          .expire(this.key(`run:${runId}`), this.config.retentionSeconds)
          .catch(() => undefined);
      }
      return updated;
    }
    throw new AgentRunRepositoryError("Agent run update contention", 409);
  }

  claim(runId: string, token: string, lease: AgentLease) {
    return this.mutate(runId, token, "claim", (record) => ({
      ...record,
      token,
      lease,
      status: "running",
    }));
  }

  observe(runId: string, token: string, observation: AgentTrace, round: number) {
    return this.mutate(runId, token, "observe", (record) => ({
      ...record,
      observations: [...record.observations, AgentTraceSchema.parse(observation)],
      round,
    }));
  }

  savePaidAction(
    runId: string,
    token: string,
    actionId: string,
    checkpoint: ProviderCheckpoint,
  ) {
    return this.mutate(runId, token, "paid", (record) => ({
      ...record,
      paidActions: {
        ...record.paidActions,
        [actionId]: ProviderCheckpointSchema.parse(checkpoint),
      },
    }));
  }

  finish(
    runId: string,
    token: string,
    result: AgentRunResult,
    status: Extract<AgentRunStatus, "completed" | "fallback" | "failed">,
  ) {
    return this.mutate(runId, token, "finish", (record) => ({
      ...record,
      status,
      result,
      round: record.round,
    }));
  }

  failUnleased(runId: string, reason: string) {
    return this.mutate(runId, "", "reconcile", (record) => ({
      ...record,
      status: "failed",
      result: { answer: reason, fallbackReason: reason },
    }));
  }
}
