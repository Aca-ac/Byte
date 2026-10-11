import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithRetry } from "../src/providers/httpClient";

const config = {
  baseUrl: "https://provider.test",
  apiKey: "test",
  timeoutMs: 100,
  maxRetries: 0,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("HTTP request reliability", () => {
  it("keeps the deadline active until the response body is consumed", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response(new ReadableStream({ start() {} })),
    );
    const response = await fetchWithRetry(
      config.baseUrl,
      {},
      { ...config, timeoutMs: 15 },
    );
    await expect(response.text()).rejects.toThrow(/timeout|timed out/i);
  });

  it("propagates caller cancellation during body reading", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response(new ReadableStream({ start() {} })),
    );
    const controller = new AbortController();
    const response = await fetchWithRetry(
      config.baseUrl,
      { signal: controller.signal },
      config,
    );
    const reading = response.text();
    controller.abort(new Error("caller cancelled"));
    await expect(reading).rejects.toThrow("caller cancelled");
  });

  it("does not send a request that was already cancelled", async () => {
    let requests = 0;
    vi.stubGlobal("fetch", async () => {
      requests += 1;
      return new Response("ok");
    });
    await expect(
      fetchWithRetry(config.baseUrl, { signal: AbortSignal.abort() }, config),
    ).rejects.toThrow();
    expect(requests).toBe(0);
  });

  it("honors Retry-After before retrying a rate limit", async () => {
    vi.useFakeTimers();
    let requests = 0;
    vi.stubGlobal("fetch", async () => {
      requests += 1;
      return requests === 1
        ? new Response("busy", { status: 429, headers: { "retry-after": "2" } })
        : new Response("ok");
    });
    const pending = fetchWithRetry(
      config.baseUrl,
      {},
      { ...config, timeoutMs: 5000, maxRetries: 1 },
    );
    await vi.advanceTimersByTimeAsync(1999);
    expect(requests).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await (await pending).text()).toBe("ok");
  });

  it("cancels waiting retries when the caller disconnects", async () => {
    const controller = new AbortController();
    let requests = 0;
    vi.stubGlobal("fetch", async () => {
      requests += 1;
      return new Response("busy", {
        status: 503,
        headers: { "retry-after": "10" },
      });
    });
    const pending = fetchWithRetry(
      config.baseUrl,
      { signal: controller.signal },
      { ...config, maxRetries: 1 },
    );
    setTimeout(() => controller.abort(new Error("stop")), 5);
    await expect(pending).rejects.toThrow("stop");
    expect(requests).toBe(1);
  });

  it("uses full jitter across exponential retry windows", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0.25)
      .mockReturnValueOnce(0.75);
    let requests = 0;
    vi.stubGlobal("fetch", async () => {
      requests += 1;
      return requests <= 2
        ? new Response("busy", { status: 503 })
        : new Response("ok");
    });
    const onRetry = vi.fn();
    const pending = fetchWithRetry(
      config.baseUrl,
      {},
      {
        ...config,
        timeoutMs: 5000,
        maxRetries: 2,
        onRetry,
      },
    );
    await vi.advanceTimersByTimeAsync(249);
    expect(requests).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(requests).toBe(2);
    await vi.advanceTimersByTimeAsync(1499);
    expect(requests).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await (await pending).text()).toBe("ok");
    expect(onRetry.mock.calls.map(([event]) => event.delayMs)).toEqual([
      250, 1500,
    ]);
  });

  it("honors an HTTP-date Retry-After and rejects waits beyond the total budget", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-11T00:00:00Z"));
    let requests = 0;
    vi.stubGlobal("fetch", async () => {
      requests += 1;
      return requests === 1
        ? new Response("busy", {
            status: 429,
            headers: { "retry-after": "Sun, 11 Oct 2026 00:00:02 GMT" },
          })
        : new Response("ok");
    });
    const pending = fetchWithRetry(
      config.baseUrl,
      {},
      {
        ...config,
        timeoutMs: 5000,
        maxRetries: 1,
      },
    );
    await vi.advanceTimersByTimeAsync(1999);
    expect(requests).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await (await pending).text()).toBe("ok");
    const fetchStub = vi.fn(
      async () =>
        new Response("busy", {
          status: 429,
          headers: { "retry-after": "10" },
        }),
    );
    vi.stubGlobal("fetch", fetchStub);
    await expect(
      fetchWithRetry(
        config.baseUrl,
        {},
        {
          ...config,
          maxRetries: 1,
          totalTimeoutMs: 1000,
        },
      ),
    ).rejects.toThrow("Retry exceeds request total timeout");
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it("resets the idle deadline on each received body chunk", async () => {
    vi.useFakeTimers();
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              upstream = controller;
            },
          }),
        ),
    );
    const response = await fetchWithRetry(
      config.baseUrl,
      {},
      {
        ...config,
        timeoutMs: 5000,
        idleTimeoutMs: 100,
      },
    );
    const reading = response.text();
    let settled = false;
    void reading.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    for (let index = 0; index < 3; index += 1) {
      await vi.advanceTimersByTimeAsync(80);
      upstream.enqueue(new TextEncoder().encode("chunk"));
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
    }
    upstream.close();
    expect(await reading).toBe("chunkchunkchunk");
  });
});
