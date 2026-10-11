import { describe, expect, it } from "vitest";
import { InMemoryStore } from "../src/services/localStore";

describe("local store atomic revision updates", () => {
  it("rejects a competing stale revision and prevents ABA after deletion", () => {
    const store = new InMemoryStore<{ status: string }>();
    store.set("job", { status: "queued" });
    const initial = store.read("job")!;
    expect(
      store.compareAndSwap("job", initial.version, { status: "succeeded" }),
    ).toBe(true);
    expect(
      store.compareAndSwap("job", initial.version, { status: "failed" }),
    ).toBe(false);
    expect(store.get("job")?.status).toBe("succeeded");
    const completed = store.read("job")!;
    store.delete("job");
    store.set("job", { status: "queued" });
    expect(
      store.compareAndSwap("job", completed.version, { status: "failed" }),
    ).toBe(false);
  });
});
