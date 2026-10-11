import { describe, expect, it } from "vitest";
import {
  measureOperation,
  metricsText,
  recordUsage,
  resetMetrics,
} from "../src/services/observability";

describe("operational metrics", () => {
  it("records real duration, failures and provider usage without user labels", async () => {
    resetMetrics();
    await measureOperation("transfer-planning", async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    await expect(
      measureOperation("transfer-planning", async () => {
        throw new Error("private prompt");
      }),
    ).rejects.toThrow();
    recordUsage({ prompt_tokens: 12, completion_tokens: 7 });
    const output = metricsText();
    expect(output).toContain(
      'bod_operations_total{operation="transfer-planning",outcome="success"} 1',
    );
    expect(output).toContain(
      'bod_operations_total{operation="transfer-planning",outcome="failure"} 1',
    );
    expect(output).toContain('bod_llm_tokens_total{kind="input"} 12');
    expect(output).not.toContain("private prompt");
    const duration = Number(
      output.match(
        /bod_operation_duration_seconds_sum\{operation="transfer-planning"\} ([\d.]+)/,
      )?.[1],
    );
    expect(duration).toBeGreaterThan(0.008);
  });
});
