import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { afterEach, describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import {
  PlanningRunRepositoryError,
  RedisPlanningRunRepository,
} from "../src/planning/redisRepository";

const redisUrl = process.env.TEST_REDIS_URL;
const clients: Redis[] = [];
const prefixes: string[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) {
    for (const prefix of prefixes) {
      const keys = await client.keys(`${prefix}:*`);
      if (keys.length) await client.del(...keys);
    }
    await client.quit();
  }
  prefixes.length = 0;
});

function repository(capacity = 10, burst = 20) {
  const client = new Redis(redisUrl!, { maxRetriesPerRequest: 1 });
  clients.push(client);
  const prefix = `bod:{planning-test-${randomUUID()}}`;
  prefixes.push(prefix);
  return new RedisPlanningRunRepository(client, {
    prefix,
    capacity,
    burst,
    refillPerSecond: 1,
    retentionSeconds: 3600,
  });
}

function input() {
  return {
    structure: demoCases[0].structure,
    brief: demoCases[0].brief,
    materials: demoCases[0].materials,
  };
}

const stageEvent = {
  type: "stage" as const,
  payload: "material-understanding" as const,
};

describe.skipIf(!redisUrl)("real Redis planning repository", () => {
  it("submits, claims and appends events with CAS and lease fencing", async () => {
    const store = repository();
    const run = await store.submit(input(), "alice");
    expect(run.status).toBe("queued");
    expect(await store.get(run.runId, "alice")).toEqual(run);
    expect(await store.get(run.runId, "bob")).toBeUndefined();

    const lease = { key: store.key(`planning:${run.runId}:lock`), token: "bull" };
    await store.redis.set(lease.key, lease.token);
    const claimed = await store.claim(run.runId, "worker", lease);
    expect(claimed.status).toBe("running");
    expect(claimed.token).toBe("worker");

    const withEvent = await store.appendEvent(run.runId, "worker", stageEvent);
    expect(withEvent.events).toHaveLength(1);
    expect(withEvent.sequence).toBe(1);

    // 租约丢失后，迟到写入必须被拒绝。
    await store.redis.del(lease.key);
    await expect(
      store.appendEvent(run.runId, "worker", stageEvent),
    ).rejects.toThrow(/lease/i);
    await expect(
      store.claim(run.runId, "replacement", lease),
    ).rejects.toThrow(/lease/i);
  });

  it("reconciles a stalled run only after the lease is gone", async () => {
    const store = repository();
    const run = await store.submit(input(), "alice");
    const lease = { key: store.key(`planning:${run.runId}:lock`), token: "bull" };
    await store.redis.set(lease.key, lease.token);
    await store.claim(run.runId, "worker", lease);
    await expect(store.failUnleased(run.runId, "stalled")).rejects.toThrow(
      /lease/i,
    );
    await store.redis.del(lease.key);
    const failed = await store.failUnleased(run.runId, "stalled");
    expect(failed.status).toBe("failed");
    expect(await store.outstanding()).toBe(0);
  });

  it("enforces capacity, rate and idempotency on submit", async () => {
    const store = repository(2, 20);
    await store.submit(input(), "alice");
    await store.submit(input(), "alice");
    await expect(store.submit(input(), "alice")).rejects.toMatchObject({
      code: "CAPACITY_EXCEEDED",
    });

    const limited = repository(10, 1);
    await limited.submit(input(), "alice");
    await expect(limited.submit(input(), "alice")).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });

    const idem = repository(10, 20);
    const first = await idem.submit(input(), "alice", "one-key");
    const replay = await idem.submit(input(), "alice", "one-key");
    expect(replay.runId).toBe(first.runId);
  });

  it("throws typed errors for missing runs", async () => {
    const store = repository();
    await expect(store.read("plan-missing")).resolves.toBeUndefined();
    await expect(
      store.claim("plan-missing", "t", { key: "k", token: "v" }),
    ).rejects.toBeInstanceOf(PlanningRunRepositoryError);
  });
});
