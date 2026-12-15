import type {
  AgentParsedInput,
  AgentRunRecord,
  AgentRunResult,
  AgentRunStatus,
  AgentTrace,
  ProviderCheckpoint,
} from "@bod/shared";

export interface AgentLease {
  key: string;
  token: string;
}

export interface AgentRunRepository {
  submit(input: AgentParsedInput, ownerId: string): Promise<AgentRunRecord>;
  read(runId: string): Promise<AgentRunRecord | undefined>;
  get(runId: string, ownerId: string): Promise<AgentRunRecord | undefined>;
  claim(
    runId: string,
    token: string,
    lease: AgentLease,
  ): Promise<AgentRunRecord>;
  observe(
    runId: string,
    token: string,
    observation: AgentTrace,
    round: number,
  ): Promise<AgentRunRecord>;
  savePaidAction(
    runId: string,
    token: string,
    actionId: string,
    checkpoint: ProviderCheckpoint,
  ): Promise<AgentRunRecord>;
  finish(
    runId: string,
    token: string,
    result: AgentRunResult,
    status: Extract<AgentRunStatus, "completed" | "fallback" | "failed">,
  ): Promise<AgentRunRecord>;
  failUnleased(runId: string, reason: string): Promise<AgentRunRecord>;
}
