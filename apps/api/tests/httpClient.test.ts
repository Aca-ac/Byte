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
});
