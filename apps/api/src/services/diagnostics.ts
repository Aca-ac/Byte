import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

type Run = {
  runId: string;
  requestId?: string;
  kind: string;
  outcome: "success" | "failure" | "fallback";
  code?: string;
  stages: { stage: string; ms: number; code?: string }[];
  models: { provider: string; model: string; promptHash: string }[];
  retries: number;
  inputTokens?: number;
  outputTokens?: number;
};

const runs = new AsyncLocalStorage<Run>();

function classify(error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  if (/timeout|timed out|deadline/i.test(reason)) return "timeout";
  if (error instanceof SyntaxError || (error instanceof Error && error.name === "ZodError") ||
      /json|schema|scenes to repair|incomplete planning|unparseable/i.test(reason)) return "schema";
  if (/ambiguous|needs-reconciliation/i.test(reason)) return "needs-reconciliation";
  if (/not configured/i.test(reason)) return "unconfigured";
  if (/quota/i.test(reason)) return "quota";
  if (/lease|fenced/i.test(reason)) return "lease";
  if (/evidence/i.test(reason)) return "evidence";
  if (/budget/i.test(reason)) return "budget";
  if (/abort|disconnect/i.test(reason)) return "aborted";
  return "other";
}

export function traceFallback(error: unknown) {
  const run = runs.getStore();
  if (!run) return;
  run.outcome = "fallback";
  run.code = classify(error);
}

export function traceModel(provider: string, model: string, systemPrompt: string) {
  const run = runs.getStore();
  if (!run || run.models.length >= 64) return;
  run.models.push({
    provider,
    model: /^[\w./:-]{1,100}$/.test(model) && !/^sk-/i.test(model) ? model : "custom",
    promptHash: createHash("sha256").update(systemPrompt).digest("hex"),
  });
}

export function traceCount(key: "inputTokens" | "outputTokens" | "retries", amount: number) {
  const run = runs.getStore();
  if (run) run[key] = (run[key] ?? 0) + amount;
}

export function traceStage(stage: string, ms: number, error?: unknown) {
  const run = runs.getStore();
  if (!run || run.stages.length >= 128) return;
  run.stages.push({ stage, ms: Math.round(ms), code: error === undefined ? undefined : classify(error) });
}

export function linkRun(runId: string) {
  const run = runs.getStore();
  if (run && run.requestId) run.runId = runId;
}

export function emitRun(run: Run & { ms: number }) {
  if (process.env.NODE_ENV !== "test")
    console.info(JSON.stringify({ event: "bod.run", ...run }));
}

export async function traceRun<T>(
  kind: string,
  runId: string,
  work: () => Promise<T>,
  sink = emitRun,
  requestId?: string,
): Promise<T> {
  const run: Run = { kind, runId, requestId, stages: [], models: [], retries: 0, outcome: "success" };
  const start = performance.now();
  return runs.run(run, async () => {
    try {
      return await work();
    } catch (error) {
      run.outcome = "failure";
      run.code = classify(error);
      throw error;
    } finally {
      sink({ ...run, ms: Math.round(performance.now() - start) });
    }
  });
}
