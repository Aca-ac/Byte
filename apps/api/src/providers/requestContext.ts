import { AsyncLocalStorage } from "node:async_hooks";

export const providerRequestContext = new AsyncLocalStorage<{
  signal: AbortSignal;
  ownerId?: string;
  disableRetries?: boolean;
}>();
