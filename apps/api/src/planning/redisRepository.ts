import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import {
  CreativePipelineResultSchema,
  CreativeStreamEventSchema,
  PlanningRunRecordSchema,
  type CreativePipelineResult,
  type CreativeStreamEvent,
  type PlanningRunInput,
  type PlanningRunRecord,
} from "@bod/shared";
import { contentHash } from "../services/contentHash";
import type { PlanningLease, PlanningRunRepository } from "./repository";

const admitScript = `
local old = redis.call('GET', KEYS[4])
if old then
  local idem = cjson.decode(old)
  if idem.hash ~= ARGV[2] then return {'conflict'} end
  local existing = redis.call('GET', ARGV[9] .. idem.runId)
  if existing then return {'ok', existing} end
  redis.call('DEL', KEYS[4])
end
if redis.call('SCARD', KEYS[2]) >= tonumber(ARGV[3]) then return {'capacity'} end
local clock = redis.call('TIME')
local now = tonumber(clock[1]) + tonumber(clock[2]) / 1000000
local bucketRaw = redis.call('GET', KEYS[5])
local tokens = tonumber(ARGV[4])
if bucketRaw then
  local bucket = cjson.decode(bucketRaw)
  tokens = math.min(tokens, bucket.tokens + math.max(0, now - bucket.time) * tonumber(ARGV[5]))
end
if tokens < 1 then return {'rate', tostring(math.ceil((1-tokens)/tonumber(ARGV[5])))} end
redis.call('SET', KEYS[5], cjson.encode({tokens=tokens-1,time=now}), 'EX', math.ceil(tonumber(ARGV[4])/tonumber(ARGV[5]))+1)
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SADD', KEYS[2], ARGV[6])
redis.call('SADD', KEYS[3], ARGV[6])
redis.call('SET', KEYS[4], cjson.encode({hash=ARGV[2],runId=ARGV[6]}))
return {'ok', ARGV[1]}
`;

const mutateScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {'missing'} end
local record = cjson.decode(raw)
if record.status == 'succeeded' or record.status == 'fallback' or record.status == 'failed' then return {'terminal'} end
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
local updated = cjson.decode(ARGV[4]).status
if updated == 'succeeded' or updated == 'fallback' or updated == 'failed' then
  redis.call('SREM', KEYS[2], record.runId)
  redis.call('EXPIRE', KEYS[1], ARGV[5])
  if record.idempotencyKey then redis.call('EXPIRE', record.idempotencyKey, ARGV[5]) end
end
return {'ok', ARGV[4]}
`;

export class PlanningRunRepositoryError extends Error {
  constructor(
    message: string,
    readonly statusCode = 503,
    readonly code = "PLANNING_UNAVAILABLE",
    readonly retryAfter = 1,
  ) {
    super(message);
  }
}

export class RedisPlanningRunRepository implements PlanningRunRepository {
  constructor(
    readonly redis: Redis,
    readonly config: {
      prefix: string;
      capacity: number;
      burst: number;
      refillPerSecond: number;
      retentionSeconds: number;
    },
  ) {}

  key(suffix: string): string {
    return `${this.config.prefix}:${suffix}`;
  }

  private unavailable(error: unknown): never {
    const failure = new PlanningRunRepositoryError("Planning storage unavailable");
    failure.cause = error;
    throw failure;
  }

  private decode(raw: string): PlanningRunRecord {
    const value = JSON.parse(raw);
    if (!Array.isArray(value.events)) value.events = [];
    return PlanningRunRecordSchema.parse(value);
  }

  async submit(
    input: PlanningRunInput,
    ownerId: string,
    idempotencyKey?: string,
  ): Promise<PlanningRunRecord> {
    const now = new Date().toISOString();
    const runId = `plan-${randomUUID()}`;
    const identity = contentHash({ ownerId, key: idempotencyKey ?? randomUUID() });
    const record = PlanningRunRecordSchema.parse({
      runId,
      ownerId,
      version: 0,
      token: "",
      status: "queued",
      input,
      events: [],
      sequence: 0,
      createdAt: now,
      updatedAt: now,
      idempotencyKey: this.key(`idem:${identity}`),
    });
    const result = (await this.redis
      .eval(
        admitScript,
        5,
        this.key(`run:${runId}`),
        this.key("active"),
        this.key("outbox"),
        this.key(`idem:${identity}`),
        this.key(`bucket:${contentHash(ownerId)}`),
        JSON.stringify(record),
        contentHash(input),
        this.config.capacity,
        this.config.burst,
        this.config.refillPerSecond,
        runId,
        this.config.retentionSeconds,
        now,
        this.key("run:"),
      )
      .catch((error: unknown) => this.unavailable(error))) as string[];
    if (result[0] === "conflict")
      throw new PlanningRunRepositoryError(
        "Idempotency key conflicts with input",
        409,
        "IDEMPOTENCY_CONFLICT",
      );
    if (result[0] === "capacity")
      throw new PlanningRunRepositoryError(
        "Planning backlog capacity reached",
        503,
        "CAPACITY_EXCEEDED",
      );
    if (result[0] === "rate")
      throw new PlanningRunRepositoryError(
        "Planning submission rate exceeded",
        429,
        "RATE_LIMITED",
        Number(result[1]),
      );
    return this.decode(result[1]);
  }

  async read(runId: string): Promise<PlanningRunRecord | undefined> {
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
    patch: (record: PlanningRunRecord) => PlanningRunRecord,
  ): Promise<PlanningRunRecord> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const record = await this.read(runId);
      if (!record) throw new PlanningRunRepositoryError("Planning run missing", 404);
      const next = patch(structuredClone(record));
      next.version += 1;
      next.updatedAt = new Date().toISOString();
      const encoded = JSON.stringify(next);
      const result = (await this.redis
        .eval(
          mutateScript,
          2,
          this.key(`run:${runId}`),
          this.key("active"),
          record.version,
          action,
          token,
          encoded,
          this.config.retentionSeconds,
        )
        .catch((error: unknown) => this.unavailable(error))) as string[];
      if (result[0] === "version") continue;
      if (result[0] !== "ok")
        throw new PlanningRunRepositoryError(
          `Planning run ${result[0]}`,
          409,
          `PLANNING_${result[0].toUpperCase()}`,
        );
      return this.decode(result[1]);
    }
    throw new PlanningRunRepositoryError("Planning run update contention", 409);
  }

  claim(runId: string, token: string, lease: PlanningLease) {
    return this.mutate(runId, token, "claim", (record) => ({
      ...record,
      token,
      lease,
      status: "running",
    }));
  }

  appendEvent(runId: string, token: string, event: CreativeStreamEvent) {
    return this.mutate(runId, token, "event", (record) => ({
      ...record,
      events: [
        ...record.events,
        CreativeStreamEventSchema.parse(event),
      ].slice(-1000),
      sequence: record.sequence + 1,
    }));
  }

  finish(
    runId: string,
    token: string,
    result: CreativePipelineResult,
    status: "succeeded" | "fallback",
  ) {
    return this.mutate(runId, token, "finish", (record) => ({
      ...record,
      status,
      result: CreativePipelineResultSchema.parse(result),
    }));
  }

  failUnleased(runId: string, reason: string) {
    return this.mutate(runId, "", "reconcile", (record) => ({
      ...record,
      status: "failed",
      events: [
        ...record.events,
        { type: "error" as const, payload: reason },
      ].slice(-1000),
    }));
  }
}
