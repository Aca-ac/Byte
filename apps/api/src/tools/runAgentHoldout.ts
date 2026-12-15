import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { AgentDecisionSchema, AgentInputSchema, GapEvaluationCaseSchema, StoryboardDraftSchema, rankKnowledgeCases, type AgentParsedInput } from "@bod/shared";
import frozen from "./holdout-v1.json" with { type: "json" };
import { scoreRuleStoryboard } from "./agentRuleBaseline";
import { evaluateGap, summarizeGaps } from "./agentEvaluation";
import { isolateEvaluationKnowledge } from "./agentEvaluationSplit";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { contentHash } from "../services/contentHash";
import { runAgent } from "../services/agent";
import { createAgentDecide } from "../services/agentDecide";
import { createAgentToolExecutor } from "../services/agentToolRegistry";
import { getDeepSeekConfig } from "../config/runtimeConfigStore";
import { providerRequestContext } from "../providers/requestContext";
import { metricsText } from "../services/observability";

const config = getDeepSeekConfig();
if (!config.apiKey.trim()) throw new Error("Missing DeepSeek API key");
const snapshot = isolateEvaluationKnowledge(await loadKnowledgeCases());
const directory = resolve("../../docs/evaluations", new Date().toISOString().replace(/:/g, "-"));
await mkdir(directory, {recursive: true});
const cases = frozen.map(({objective, materials, ...label}) => {
  const sample = GapEvaluationCaseSchema.parse({
    ...label, sourceId: label.id, sceneId: label.id, kind: "gap",
    allowVideoGeneration: label.maxPaidCalls > 0,
    materials: materials.map(asset => ({...asset, description: asset.label, strength: 0.5, tags: []})),
  });
  const requiredAssetTypes = [...new Set(sample.materials.map(asset => asset.type))];
  const input = AgentInputSchema.parse({
    objective: objective + " 请为此段选择一个缺口处理方案并说明呈现方式。只做规划。每例允许的视频生成次数：" + sample.maxPaidCalls,
    scene: {id: label.id, visualNeed: objective, requiredAssetTypes},
    candidateMaterials: sample.materials, allowVideoGeneration: sample.allowVideoGeneration, maxPaidCalls: sample.maxPaidCalls,
  });
  const storyboard = StoryboardDraftSchema.parse({
    id: label.id, title: objective, totalDurationSeconds: 15, assumptions: [],
    scenes: [{id: "draft-" + label.id, purpose: objective, startSeconds: 0, durationSeconds: 15,
      visualDirection: objective, subtitleDraft: objective, requiredAssetTypes, referenceSource: label.id, sourceSlotIds: [label.id]}],
  });
  return {sample, input, baseline: scoreRuleStoryboard(sample, storyboard)};
});

function tokens(kind: string) {
  const line = metricsText().split("\n").find(item => item.startsWith('bod_llm_tokens_total{kind="' + kind + '"} '));
  return Number(line?.split(" ").at(-1) ?? 0);
}

async function candidate(input: AgentParsedInput, round: number) {
  const start = performance.now();
  const inputBefore = tokens("input");
  const outputBefore = tokens("output");
  const signal = AbortSignal.timeout(90_000);
  const decide = createAgentDecide(input);
  const raw: unknown[] = [];
  let illegalCalls = 0;
  let providerError: string | undefined;
  const executor = createAgentToolExecutor({ input, signal, owner: "holdout", requestId: crypto.randomUUID(),
    submitVideo: async () => {throw new Error("Evaluation is planning only");} });
  const result = await providerRequestContext.run({signal, disableRetries: true}, () => runAgent(input, {
    decide: async context => {
      let response: unknown;
      try { response = await decide(context); }
      catch (error) {
        const message = error instanceof Error ? error.message : "";
        providerError = message.match(/Provider request failed: \d+/)?.[0] ?? (message.includes("JSON") ? "invalid-json" : "provider-error");
        throw error;
      }
      raw.push(response);
      const parsed = AgentDecisionSchema.safeParse(response);
      if (response && typeof response === "object" && (
        "tool" in response || "name" in response ||
        ("type" in response && ["tool", "tool_call", "call_tool"].includes(String(response.type)))
      )) {
        if (!parsed.success || parsed.data.type !== "tool" || parsed.data.name === "get_video_metadata" ||
            parsed.data.name === "call_seedance") illegalCalls++;
      }
      return response;
    },
    execute: async tool => {
      if (tool.name === "search_knowledge_cases") return {name: tool.name, matches: rankKnowledgeCases(snapshot.cases, {
        contentTags: [tool.arguments.query], goal: tool.arguments.query, materialTypes: [], limit: 3,
      })};
      if (tool.name !== "list_candidate_materials") throw new Error("No file or video execution in planning evaluation");
      return executor.execute(tool);
    },
  }));
  return {round, result, raw, providerError, illegalCalls, elapsedMs: Math.round(performance.now() - start),
    inputTokens: tokens("input") - inputBefore, outputTokens: tokens("output") - outputBefore};
}

const rule = cases.map(item => item.baseline.scored);
const scores: ReturnType<typeof evaluateGap>[] = [];
const repeats = 3;
const metadata = {model: config.model, temperatureRequested: 0.2, repeats, datasetHash: contentHash(frozen),
  inputsHash: contentHash(cases.map(item => item.input)), snapshotHash: snapshot.snapshotHash, excludedSources: snapshot.excludedCaseIds,
  baseline: cases.map(item => item.baseline)};
await writeFile(resolve(directory, "manifest.json"), JSON.stringify(metadata, null, 2));
console.log("Batch", directory);
for (let round = 1; round <= repeats; round++) {
  for (const {input, sample} of cases) {
    const run = await candidate(input, round);
    const proposed = run.raw.map(item => AgentDecisionSchema.safeParse(item)).filter(item => item.success).map(item => item.data)
      .reverse().find(item => item.type === "finish");
    const referencedAssetIds = run.raw.flatMap(item => JSON.stringify(item).match(/held-[a-z0-9]+(?:-[a-z0-9]+)*/gi) ?? []);
    const scored = evaluateGap(sample, {decision: proposed?.gapDecision ?? run.result.gapDecision, referencedAssetIds,
      illegalCalls: run.illegalCalls, unauthorizedPaidExecutions: 0, inputTokens: run.inputTokens, outputTokens: run.outputTokens, elapsedMs: run.elapsedMs});
    if (run.result.status !== "completed") scored.score = 0;
    scores.push(scored);
    await writeFile(resolve(directory, sample.id + "-" + round + ".json"), JSON.stringify({scored, ...run}, null, 2));
    console.log(sample.id, round, run.result.status, scored.score, run.providerError ?? "");
    if (run.providerError && run.providerError !== "invalid-json") throw new Error("Incomplete batch: " + run.providerError);
  }
}
await writeFile(resolve(directory, "summary.json"), JSON.stringify({
  rule: summarizeGaps(rule), agent: summarizeGaps(scores), pendingSemanticReview: true,
}, null, 2));

