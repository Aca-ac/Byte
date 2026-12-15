import { traceCount, traceStage } from "./diagnostics";
import { performance } from "node:perf_hooks";

const operations = new Map<
  string,
  {
    success: number;
    failure: number;
    duration: number;
    count: number;
    buckets: number[];
  }
>();
const counters = new Map<string, number>();
const queues = new Map<string, () => { running: number; waiting: number }>();
export function registerQueueMetrics(
  name: "io" | "render" | "workflow" | "durable-workflow" | "durable-planning",
  read: () => { running: number; waiting: number },
): void {
  queues.set(name, read);
}
const boundaries = [0.1, 0.5, 1, 5, 30, 120];
const allowedOperations = new Set([
  "planning-run",
  "agent-run",
  "transfer-planning",
  "material-understanding",
  "scene-routes",
  "llm-json",
  "llm-stream",
  "mimo",
  "workflow",
  "render",
  "sampleVideoUnderstanding",
  "structureAnalysis",
  "materialUnderstanding",
  "transferPlanning",
  "other",
  "queue-wait-io",
  "queue-wait-render",
  "queue-wait-workflow",
]);

export function incrementMetric(
  name: "retries" | "fallbacks" | "overload" | "input_tokens" | "output_tokens",
  amount = 1,
): void {
  if (name === "retries") traceCount("retries", amount);
  counters.set(name, (counters.get(name) ?? 0) + amount);
}

export function recordUsage(usage: unknown): void {
  if (!usage || typeof usage !== "object") return;
  const values = usage as Record<string, unknown>;
  for (const [key, field] of [
    ["input_tokens", "prompt_tokens"],
    ["output_tokens", "completion_tokens"],
  ] as const) {
    const amount = values[field] ?? values[key];
    if (typeof amount === "number" && Number.isFinite(amount) && amount >= 0) {
      incrementMetric(key, amount);
      traceCount(key === "input_tokens" ? "inputTokens" : "outputTokens", amount);
    }
  }
}

export function beginOperation(
  operation: string,
): (succeeded: boolean, error?: unknown) => void {
  const label = allowedOperations.has(operation) ? operation : "other";
  const entry = operations.get(label) ?? {
    success: 0,
    failure: 0,
    duration: 0,
    count: 0,
    buckets: boundaries.map(() => 0),
  };
  operations.set(label, entry);
  const start = performance.now();
  let completed = false;
  return (succeeded, error) => {
    if (completed) return;
    completed = true;
    if (succeeded) entry.success += 1;
    else entry.failure += 1;
    const seconds = (performance.now() - start) / 1000;
    traceStage(label, seconds * 1000, error);
    entry.duration += seconds;
    entry.count += 1;
    boundaries.forEach((boundary, index) => {
      if (seconds <= boundary) entry.buckets[index] += 1;
    });
  };
}

export async function measureOperation<Result>(
  operation: string,
  run: () => Promise<Result>,
): Promise<Result> {
  const finish = beginOperation(operation);
  try {
    const result = await run();
    finish(true);
    return result;
  } catch (error) {
    finish(false, error);
    throw error;
  }
}

export function metricsText(): string {
  const lines = [
    "# TYPE bod_operations_total counter",
    "# TYPE bod_operation_duration_seconds histogram",
  ];
  lines.push(
    "# TYPE bod_queue_running gauge",
    "# TYPE bod_queue_waiting gauge",
  );
  for (const [name, read] of queues) {
    const state = read();
    lines.push(
      `bod_queue_running{pool="${name}"} ${state.running}`,
      `bod_queue_waiting{pool="${name}"} ${state.waiting}`,
    );
  }
  for (const [operation, entry] of operations) {
    for (const outcome of ["success", "failure"] as const)
      lines.push(
        `bod_operations_total{operation="${operation}",outcome="${outcome}"} ${entry[outcome]}`,
      );
    boundaries.forEach((boundary, index) =>
      lines.push(
        `bod_operation_duration_seconds_bucket{operation="${operation}",le="${boundary}"} ${entry.buckets[index]}`,
      ),
    );
    lines.push(
      `bod_operation_duration_seconds_bucket{operation="${operation}",le="+Inf"} ${entry.count}`,
    );
    lines.push(
      `bod_operation_duration_seconds_sum{operation="${operation}"} ${entry.duration}`,
    );
    lines.push(
      `bod_operation_duration_seconds_count{operation="${operation}"} ${entry.count}`,
    );
  }
  for (const name of ["retries", "fallbacks", "overload"])
    lines.push(
      `# TYPE bod_${name}_total counter`,
      `bod_${name}_total ${counters.get(name) ?? 0}`,
    );
  lines.push("# TYPE bod_llm_tokens_total counter");
  lines.push(
    `bod_llm_tokens_total{kind="input"} ${counters.get("input_tokens") ?? 0}`,
    `bod_llm_tokens_total{kind="output"} ${counters.get("output_tokens") ?? 0}`,
  );
  return `${lines.join("\n")}\n`;
}

export function resetMetrics(): void {
  operations.clear();
  counters.clear();
}
