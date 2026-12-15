import type { ProviderCheckpoint } from "@bod/shared";
import type { SeedanceProvider } from "../providers/types";
import { contentHash } from "../services/contentHash";
import { providerRequestContext } from "../providers/requestContext";
import { VideoQuotaError } from "../services/videoQuota";

export class AmbiguousSubmissionError extends Error {
  constructor() {
    super(
      "Ambiguous supplier submission; reconciliation is required before resubmitting",
    );
  }
}

export function checkpointedSeedance(
  provider: SeedanceProvider,
  callbacks: {
    read: (sceneId: string) => Promise<ProviderCheckpoint | undefined>;
    save: (sceneId: string, checkpoint: ProviderCheckpoint) => Promise<unknown>;
  },
): SeedanceProvider {
  return {
    name: provider.name,
    cacheIdentity: provider.cacheIdentity,
    pollTask: (taskId) => provider.pollTask(taskId),
    async createTask(input) {
      const inputHash = contentHash({
        provider: provider.cacheIdentity ?? provider.name,
        input,
      });
      const previous = await callbacks.read(input.sceneId);
      if (previous) {
        if (previous.inputHash !== inputHash || previous.state === "submitting")
          throw new AmbiguousSubmissionError();
        return provider.pollTask(previous.taskId);
      }
      const startedAt = new Date().toISOString();
      await callbacks.save(input.sceneId, {
        state: "submitting",
        inputHash,
        startedAt,
      });
      const parent = providerRequestContext.getStore();
      try {
        const result = await providerRequestContext.run(
          {
            signal: parent?.signal ?? new AbortController().signal,
            ownerId: parent?.ownerId,
            disableRetries: true,
          },
          () => provider.createTask(input),
        );
        await callbacks.save(input.sceneId, {
          state: "submitted",
          inputHash,
          taskId: result.taskId,
          startedAt,
        });
        return result;
      } catch (error) {
        if (error instanceof VideoQuotaError) throw error;
        throw new AmbiguousSubmissionError();
      }
    },
  };
}
