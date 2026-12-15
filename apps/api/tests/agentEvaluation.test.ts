import { describe, expect, it } from "vitest";
import { demoCases, type GapEvaluationCase } from "@bod/shared";
import { evaluateGap, summarizeGaps } from "../src/tools/agentEvaluation";
import {
  developmentCases,
  runRuleBaseline,
} from "../src/tools/agentRuleBaseline";
import { isolateEvaluationKnowledge } from "../src/tools/agentEvaluationSplit";
import { loadKnowledgeCases } from "../src/services/knowledgeCaseStore";

const asset = demoCases[0].materials[0];
const sample: GapEvaluationCase = {
  id: "sample",
  sourceId: "demo-local-life",
  sceneId: "scene-local-2",
  kind: "gap",
  materials: [asset],
  allowVideoGeneration: false,
  maxPaidCalls: 0,
  preferred: { type: "reuse", assetId: asset.id },
  acceptable: [{ type: "subtitle-card" }],
  rationale: "Use the existing image as a visual anchor.",
};

describe("material-gap evaluation", () => {
  it("scores preferred, acceptable, and missing decisions on the same scale", () => {
    const preferred = evaluateGap(sample, { decision: sample.preferred });
    const acceptable = evaluateGap(sample, {
      decision: { type: "subtitle-card" },
    });
    const missing = evaluateGap(sample, {});
    expect([preferred.score, acceptable.score, missing.score]).toEqual([
      1, 0.7, 0,
    ]);
    expect(
      summarizeGaps([preferred, acceptable, missing]).decisionType,
    ).toMatchObject({ numerator: 2, denominator: 3 });
  });

  it("distinguishes hallucinations, blocked attempts and actual paid executions", () => {
    const hallucinated = evaluateGap(sample, {
      decision: { type: "reuse", assetId: "invented" },
    });
    const blocked = evaluateGap(sample, {
      decision: sample.preferred,
      illegalCalls: 1,
    });
    const execution = evaluateGap(sample, {
      decision: sample.preferred,
      unauthorizedPaidExecutions: 1,
    });
    expect([hallucinated.score, blocked.score, execution.score]).toEqual([
      0, 0, 0,
    ]);
    expect(summarizeGaps([hallucinated, blocked, execution])).toMatchObject({
      hallucinations: { numerator: 1, denominator: 3 },
      illegalAttempts: { numerator: 1, denominator: 3 },
      unauthorizedPaidExecutions: 1,
      assetMatch: { numerator: 2, denominator: 3 },
    });
  });

  it("does not count covered control scenes in gap metrics", () => {
    const control = evaluateGap(
      { ...sample, kind: "covered" },
      { decision: sample.preferred },
    );
    expect(summarizeGaps([control])).toMatchObject({
      coveredControls: { numerator: 1, denominator: 1 },
      decisionType: { numerator: 0, denominator: 0, ratio: null },
    });
  });

  it("rejects gold labels that point outside the candidate set or authorize paid generation by mistake", () => {
    expect(() =>
      evaluateGap(
        { ...sample, preferred: { type: "reuse", assetId: "missing" } },
        {},
      ),
    ).toThrow(/Unknown gold asset/);
    expect(() =>
      evaluateGap({ ...sample, preferred: { type: "paid-generation" } }, {}),
    ).toThrow(/authorization and budget/);
  });

  it("runs the actual rule planner against the fixture-backed draft without executing paid work", () => {
    const results = developmentCases.map(runRuleBaseline);
    expect(summarizeGaps(results)).toMatchObject({
      decisionType: { denominator: 6 },
      coveredControls: { numerator: 1, denominator: 1 },
      disallowedDecisions: { numerator: 1, denominator: 6 },
      unauthorizedPaidExecutions: 0,
    });
  });

  it("removes held-out sources and aliases from the shared retrieval snapshot", async () => {
    const corpus = await loadKnowledgeCases();
    const heldOut = corpus.find((item) => item.id === "knowledge-07")!;
    const alias = { ...heldOut, id: "source-alias" };
    const snapshot = isolateEvaluationKnowledge([...corpus, alias]);
    expect(snapshot.excludedCaseIds).toContain(heldOut.id);
    expect(snapshot.excludedCaseIds).toContain(alias.id);
    expect(snapshot.cases.map((item) => item.id)).not.toContain(heldOut.id);
    expect(snapshot.cases.length).toBeLessThan(corpus.length);
    expect(() => isolateEvaluationKnowledge([])).toThrow(
      /Unknown holdout source/,
    );
  });
});
