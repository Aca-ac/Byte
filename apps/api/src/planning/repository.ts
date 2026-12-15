import type {
  CreativePipelineResult,
  CreativeStreamEvent,
  PlanningRunInput,
  PlanningRunRecord,
} from "@bod/shared";

export interface PlanningLease {
  key: string;
  token: string;
}

export interface PlanningRunRepository {
  submit(
    input: PlanningRunInput,
    ownerId: string,
    idempotencyKey?: string,
  ): Promise<PlanningRunRecord>;
  read(runId: string): Promise<PlanningRunRecord | undefined>;
  get(runId: string, ownerId: string): Promise<PlanningRunRecord | undefined>;
  claim(
    runId: string,
    token: string,
    lease: PlanningLease,
  ): Promise<PlanningRunRecord>;
  appendEvent(
    runId: string,
    token: string,
    event: CreativeStreamEvent,
  ): Promise<PlanningRunRecord>;
  finish(
    runId: string,
    token: string,
    result: CreativePipelineResult,
    status: "succeeded" | "fallback",
  ): Promise<PlanningRunRecord>;
  failUnleased(runId: string, reason: string): Promise<PlanningRunRecord>;
}
