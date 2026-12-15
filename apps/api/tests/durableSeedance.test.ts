import { describe, expect, it, vi } from "vitest";
import type { ProviderCheckpoint } from "@bod/shared";
import { checkpointedSeedance } from "../src/workflows/durableSeedance";

describe("paid submission recovery", () => {
  const input = {
    sceneId: "scene",
    prompt: "城市画面",
    durationSeconds: 5,
    ratio: "16:9",
  };
  it("resumes a saved provider task without creating another", async () => {
    let checkpoint: ProviderCheckpoint | undefined;
    const now = new Date().toISOString();
    const provider = {
      name: "test",
      createTask: vi.fn(async () => ({
        taskId: "saved",
        status: "queued" as const,
        createdAt: now,
        updatedAt: now,
      })),
      pollTask: vi.fn(async () => ({
        taskId: "saved",
        status: "queued" as const,
        createdAt: now,
        updatedAt: now,
      })),
    };
    const callbacks = {
      read: async () => checkpoint,
      save: async (_scene: string, value: ProviderCheckpoint) => {
        checkpoint = value;
      },
    };
    await checkpointedSeedance(provider, callbacks).createTask(input);
    await checkpointedSeedance(provider, callbacks).createTask(input);
    expect(provider.createTask).toHaveBeenCalledTimes(1);
    expect(provider.pollTask).toHaveBeenCalledWith("saved");
  });
  it("stops uncertain submissions instead of repeating a possibly billed request", async () => {
    let checkpoint: ProviderCheckpoint | undefined;
    const provider = {
      name: "test",
      createTask: vi.fn(async () => {
        throw new Error("connection lost after send");
      }),
      pollTask: vi.fn(),
    };
    const safe = checkpointedSeedance(provider, {
      read: async () => checkpoint,
      save: async (_scene, value) => {
        checkpoint = value;
      },
    });
    await expect(safe.createTask(input)).rejects.toThrow(/ambiguous/i);
    await expect(safe.createTask(input)).rejects.toThrow(/ambiguous/i);
    expect(provider.createTask).toHaveBeenCalledTimes(1);
  });
});
