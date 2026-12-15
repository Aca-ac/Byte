import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import {
  DurableWorkflowRecordSchema,
  ProviderCheckpointSchema,
  WorkflowJobSchema,
  JobStatusSchema,
  WorkflowArtifactSchema,
  type WorkflowJob,
  type ProviderCheckpoint,
  type DurableWorkflowRecord,
} from "@bod/shared";
import { contentHash } from "../services/contentHash";

const admitScript = `
local old = redis.call('GET', KEYS[4])
if old then
  local idem = cjson.decode(old)
  if idem.hash ~= ARGV[2] then return {'conflict'} end
  local existing = redis.call('GET', ARGV[9] .. idem.jobId)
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
redis.call('SET', KEYS[4], cjson.encode({hash=ARGV[2],jobId=ARGV[6]}))
return {'ok', ARGV[1]}
`;

const mutateScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {'missing'} end
local record = cjson.decode(raw)
local status = record.job.status.status
if status == 'succeeded' or status == 'failed' or status == 'fallback' then return {'terminal'} end
if tostring(record.version) ~= ARGV[3] then return {'version'} end
if ARGV[1] == 'reconcile' then
  if redis.call('EXISTS', KEYS[3]) == 1 or not redis.call('ZSCORE', KEYS[4], record.job.jobId) then return {'lease'} end
elseif ARGV[1] == 'claim' then
  local next = cjson.decode(ARGV[4])
  if next.lease and redis.call('GET', next.lease.key) ~= next.lease.token then return {'lease'} end
else
  if record.token ~= ARGV[2] then return {'fenced'} end
  if record.lease and redis.call('GET', record.lease.key) ~= record.lease.token then return {'lease'} end
end
local encoded = ARGV[4]
redis.call('SET', KEYS[1], encoded)
local updated = cjson.decode(encoded).job.status.status
if updated == 'succeeded' or updated == 'failed' or updated == 'fallback' then
  redis.call('SREM', KEYS[2], record.job.jobId)
  redis.call('EXPIRE', KEYS[1], ARGV[7])
  if record.idempotencyKey then redis.call('EXPIRE', record.idempotencyKey, ARGV[7]) end
end
return {'ok', encoded}
`;

export class WorkflowRepositoryError extends Error {
  constructor(
    message: string,
    readonly statusCode = 503,
    readonly code = "WORKFLOW_UNAVAILABLE",
    readonly retryAfter = 1,
  ) {
    super(message);
  }
}

export class RedisWorkflowRepository {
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
    const failure = new WorkflowRepositoryError(
      "Workflow storage unavailable",
      503,
      "WORKFLOW_UNAVAILABLE",
    );
    failure.cause = error;
    throw failure;
  }

  private decode(raw: string): DurableWorkflowRecord {
    const value = JSON.parse(raw);
    if (!Array.isArray(value.events)) value.events = [];
    if (!Array.isArray(value.job.artifacts)) value.job.artifacts = [];
    if (Array.isArray(value.checkpoints)) value.checkpoints = {};
    return DurableWorkflowRecordSchema.parse(value);
  }

  async submit(
    input: Pick<WorkflowJob, "planId" | "mode" | "scenePlans"> &
      Partial<Pick<WorkflowJob, "targetSceneId" | "versionVariant">>,
    ownerId: string,
    idempotencyKey?: string,
  ): Promise<WorkflowJob> {
    const now = new Date().toISOString();
    const job = WorkflowJobSchema.parse({
      ...input,
      ownerId,
      jobId: `job-${randomUUID()}`,
      status: { status: "queued", progress: 0, updatedAt: now },
      artifacts: [],
      createdAt: now,
      updatedAt: now,
    });
    const identity = contentHash({
      ownerId,
      key: idempotencyKey ?? randomUUID(),
    });
    const record = DurableWorkflowRecordSchema.parse({
      job,
      version: 0,
      token: "",
      sequence: 1,
      checkpoints: {},
      idempotencyKey: this.key(`idem:${identity}`),
      events: [
        {
          id: 1,
          jobId: job.jobId,
          status: "queued",
          progress: 0,
          message: "已进入持久队列",
          createdAt: now,
        },
      ],
    });
    const result = (await this.redis
      .eval(
        admitScript,
        5,
        this.key(`job:${job.jobId}`),
        this.key("active"),
        this.key("outbox"),
        this.key(`idem:${identity}`),
        this.key(`bucket:${contentHash(ownerId)}`),
        JSON.stringify(record),
        contentHash(input),
        this.config.capacity,
        this.config.burst,
        this.config.refillPerSecond,
        job.jobId,
        this.config.retentionSeconds,
        now,
        this.key("job:"),
      )
      .catch((error: unknown) => this.unavailable(error))) as string[];
    if (result[0] === "conflict")
      throw new WorkflowRepositoryError(
        "Idempotency key conflicts with input",
        409,
        "IDEMPOTENCY_CONFLICT",
      );
    if (result[0] === "capacity")
      throw new WorkflowRepositoryError(
        "Workflow backlog capacity reached",
        503,
        "CAPACITY_EXCEEDED",
      );
    if (result[0] === "rate")
      throw new WorkflowRepositoryError(
        "Workflow submission rate exceeded",
        429,
        "RATE_LIMITED",
        Number(result[1]),
      );
    return this.decode(result[1]).job;
  }

  async read(id: string): Promise<DurableWorkflowRecord | undefined> {
    const raw = await this.redis
      .get(this.key(`job:${id}`))
      .catch((error: unknown) => this.unavailable(error));
    return raw ? this.decode(raw) : undefined;
  }
  async get(id: string, ownerId: string) {
    const record = await this.read(id);
    return record?.job.ownerId === ownerId ? record.job : undefined;
  }
  async events(id: string, ownerId: string, after = 0) {
    const record = await this.read(id);
    return record?.job.ownerId === ownerId
      ? record.events.filter((event) => event.id > after)
      : [];
  }
  outstanding() {
    return this.redis.scard(this.key("active"));
  }
  pending() {
    return this.redis.smembers(this.key("outbox"));
  }
  published(id: string) {
    return this.redis.srem(this.key("outbox"), id);
  }
  active() {
    return this.redis.smembers(this.key("active"));
  }

  private async mutate(
    id: string,
    token: string,
    action: string,
    patch: unknown,
    message: string,
    sceneId = "",
    lease?: { key: string; token: string },
  ) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const record = await this.read(id);
      if (!record) throw new WorkflowRepositoryError("Workflow missing", 404);
      const now = new Date().toISOString();
      const next = structuredClone(record);
      next.version += 1;
      if (action === "claim") {
        next.token = token;
        next.lease = lease;
      }
      if (action === "checkpoint")
        next.checkpoints[sceneId] = ProviderCheckpointSchema.parse(patch);
      else {
        next.job = WorkflowJobSchema.parse({
          ...next.job,
          ...(patch as object),
          updatedAt: now,
        });
        next.sequence += 1;
        next.events.push({
          id: next.sequence,
          jobId: id,
          status: next.job.status.status,
          progress: next.job.status.progress ?? 0,
          message,
          createdAt: now,
        });
        next.events = next.events.slice(-1000);
      }
      const result = (await this.redis.eval(
        mutateScript,
        4,
        this.key(`job:${id}`),
        this.key("active"),
        this.key(`video:${id}:lock`),
        this.key("video:failed"),
        action,
        token,
        record.version,
        JSON.stringify(next),
        now,
        message,
        this.config.retentionSeconds,
      )) as string[];
      if (result[0] === "version") continue;
      if (result[0] !== "ok")
        throw new WorkflowRepositoryError(
          `Workflow ${result[0]}`,
          409,
          `WORKFLOW_${result[0].toUpperCase()}`,
        );
      return this.decode(result[1]);
    }
    throw new WorkflowRepositoryError("Workflow update contention");
  }
  claim(id: string, token: string, lease?: { key: string; token: string }) {
    return this.mutate(
      id,
      token,
      "claim",
      {
        status: {
          status: "rendering",
          progress: 5,
          updatedAt: new Date().toISOString(),
        },
      },
      "Worker 已接单",
      "",
      lease,
    );
  }
  failUnleased(id: string, reason: string) {
    return this.mutate(
      id,
      "",
      "reconcile",
      {
        status: {
          status: "failed",
          progress: 0,
          failureReason: reason,
          updatedAt: new Date().toISOString(),
        },
      },
      reason,
    );
  }
  update(
    id: string,
    token: string,
    patch: Partial<Pick<WorkflowJob, "status" | "artifacts">>,
    message: string,
  ) {
    if (patch.status)
      patch = { ...patch, status: JobStatusSchema.parse(patch.status) };
    if (patch.artifacts)
      patch = {
        ...patch,
        artifacts: patch.artifacts.map((artifact) =>
          WorkflowArtifactSchema.parse(artifact),
        ),
      };
    return this.mutate(id, token, "update", patch, message);
  }
  saveCheckpoint(
    id: string,
    token: string,
    sceneId: string,
    checkpoint: ProviderCheckpoint,
  ) {
    return this.mutate(
      id,
      token,
      "checkpoint",
      ProviderCheckpointSchema.parse(checkpoint),
      "",
      sceneId,
    );
  }
}
