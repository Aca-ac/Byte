import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  AgentInputSchema,
  AgentTraceSchema,
  type AgentTrace,
} from "@bod/shared";
import {
  AgentRunRepositoryError,
  RedisAgentRunRepository,
} from "../src/agent/redisRepository";

function input() {
  return AgentInputSchema.parse({
    objective: "为情绪结尾选择可用素材",
    allowVideoGeneration: false,
    maxPaidCalls: 0,
    scene: {
      id: "scene-emotion-4",
      requiredAssetTypes: ["image"],
      visualNeed: "低密度字幕下的台灯或雨窗空镜",
    },
    candidateMaterials: [
      {
        id: "asset-rain-window",
        type: "image",
        label: "雨窗图",
        description: "雨天窗面特写",
        tags: ["雨"],
        strength: 0.8,
      },
    ],
  });
}

const observation: AgentTrace = AgentTraceSchema.parse({
  observationId: "obs-1",
  decision: { name: "list_candidate_materials", arguments: {} },
  result: {
    name: "list_candidate_materials",
    candidates: [
      {
        id: "asset-rain-window",
        type: "image",
        label: "雨窗图",
        description: "雨天窗面特写",
        strength: 0.8,
        tags: ["雨"],
      },
    ],
    requiredAssetTypes: ["image"],
    allowVideoGeneration: false,
    maxPaidCalls: 0,
  },
});

describe.skipIf(!process.env.TEST_REDIS_URL)("agent run repository", () => {
  const redis = new Redis(process.env.TEST_REDIS_URL!, {
    maxRetriesPerRequest: null,
  });
  const config = {
    prefix: `bod:{agent-repo-${randomUUID()}}`,
    retentionSeconds: 60,
  };
  const repository = new RedisAgentRunRepository(redis, config);

  beforeEach(async () => {
    const keys = await redis.keys(`${config.prefix}:*`);
    if (keys.length) await redis.del(...keys);
  });
  afterAll(async () => {
    await redis.quit();
  });

  it("submits a queued run and round-trips it", async () => {
    const record = await repository.submit(input(), "alice");
    expect(record.status).toBe("queued");
    expect(record.round).toBe(0);
    expect(record.observations).toHaveLength(0);
    expect(await repository.read(record.runId)).toEqual(record);
    expect(await repository.get(record.runId, "alice")).toEqual(record);
    expect(await repository.get(record.runId, "bob")).toBeUndefined();
  });

  it("claims, observes and finishes with CAS and lease fencing", async () => {
    const record = await repository.submit(input(), "alice");
    const token = "worker-token";
    const lease = { key: repository.key(`agent:${record.runId}:lock`), token: "bull-token" };
    await redis.set(lease.key, lease.token);

    const claimed = await repository.claim(record.runId, token, lease);
    expect(claimed.status).toBe("running");
    expect(claimed.token).toBe(token);

    const observed = await repository.observe(record.runId, token, observation, 1);
    expect(observed.round).toBe(1);
    expect(observed.observations).toHaveLength(1);

    // 租约丢失后，旧 token 的写入必须被拒绝。
    await redis.del(lease.key);
    await expect(
      repository.finish(record.runId, token, { answer: "完成" }, "completed"),
    ).rejects.toThrow(/lease/i);

    // 恢复租约后即可写入终态。
    await redis.set(lease.key, lease.token);
    const finished = await repository.finish(
      record.runId,
      token,
      { answer: "复用雨窗图", gapDecision: { type: "reuse", assetId: "asset-rain-window" } },
      "completed",
    );
    expect(finished.status).toBe("completed");
    expect(finished.result?.gapDecision).toEqual({
      type: "reuse",
      assetId: "asset-rain-window",
    });
    expect(await repository.outstanding()).toBe(0);
  });

  it("rejects late writes from a fenced token", async () => {
    const record = await repository.submit(input(), "alice");
    const lease = { key: repository.key(`agent:${record.runId}:lock`), token: "t1" };
    await redis.set(lease.key, lease.token);
    await repository.claim(record.runId, "token-a", lease);
    await expect(
      repository.observe(record.runId, "token-b", observation, 1),
    ).rejects.toThrow(/fenced/i);
  });

  it("reconciles only when the lease is no longer held", async () => {
    const record = await repository.submit(input(), "alice");
    const lease = { key: repository.key(`agent:${record.runId}:lock`), token: "t1" };
    await redis.set(lease.key, lease.token);
    await repository.claim(record.runId, "token-a", lease);
    // 租约仍有效时，reconcile 不得接管。
    await expect(
      repository.failUnleased(record.runId, "stalled"),
    ).rejects.toThrow(/lease/i);
    // 租约失效后即可标记失败。
    await redis.del(lease.key);
    const failed = await repository.failUnleased(record.runId, "stalled");
    expect(failed.status).toBe("failed");
    expect(failed.result?.fallbackReason).toBe("stalled");
  });

  it("throws a typed error for unknown runs", async () => {
    await expect(repository.read("run-missing")).resolves.toBeUndefined();
    await expect(repository.claim("run-missing", "t", { key: "k", token: "v" }))
      .rejects.toBeInstanceOf(AgentRunRepositoryError);
  });
});
