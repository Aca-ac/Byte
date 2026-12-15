import { describe, expect, it } from "vitest";
import { BoundedQueue } from "../src/services/workQueue";
import { metricsText, resetMetrics } from "../src/services/observability";

describe("bounded execution", () => {
  it("reports workflow backlog and records actual queue wait time", async () => {
    resetMetrics();
    const queue = new BoundedQueue(1, 1, "workflow");
    const release = await queue.acquire();
    const waiting = queue.run(async () => "completed");
    expect(metricsText()).toContain('bod_queue_waiting{pool="workflow"} 1');
    await new Promise((resolve) => setTimeout(resolve, 15));
    release();
    await waiting;
    const duration = Number(
      metricsText().match(
        /bod_operation_duration_seconds_sum\{operation="queue-wait-workflow"\} ([\d.]+)/,
      )?.[1],
    );
    expect(duration).toBeGreaterThan(0.01);
  });
  it("limits running work, rejects overflow and drains queued work", async () => {
    const queue = new BoundedQueue(1, 1);
    let release!: () => void;
    let active = 0;
    let maximum = 0;
    const first = queue.run(async () => {
      active += 1;
      maximum = Math.max(maximum, active);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      active -= 1;
      return "first";
    });
    const second = queue.run(async () => {
      active += 1;
      maximum = Math.max(maximum, active);
      active -= 1;
      return "second";
    });
    await expect(queue.run(async () => "overflow")).rejects.toMatchObject({
      statusCode: 503,
    });
    release();
    expect(await Promise.all([first, second])).toEqual(["first", "second"]);
    expect(maximum).toBe(1);
    expect(queue.stats()).toEqual({ running: 0, waiting: 0 });
  });

  it("rejects waiting work when closed", async () => {
    const queue = new BoundedQueue(1, 2);
    let release!: () => void;
    const first = queue.run(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const waiting = queue.run(async () => "unused");
    queue.close();
    await expect(waiting).rejects.toMatchObject({ statusCode: 503 });
    release();
    await first;
  });
  it("removes cancelled waiting work and never starts its operation", async () => {
    const queue = new BoundedQueue(1, 1);
    const release = await queue.acquire();
    const controller = new AbortController();
    let started = false;
    const queued = queue.run(async () => {
      started = true;
    }, controller.signal);
    controller.abort(new Error("cancelled in queue"));
    await expect(queued).rejects.toThrow("cancelled in queue");
    expect(queue.stats().waiting).toBe(0);
    release();
    expect(started).toBe(false);
  });
});
