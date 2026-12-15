import { developmentCases, runRuleBaseline } from "./agentRuleBaseline";
import { summarizeGaps } from "./agentEvaluation";
import {
  holdoutCandidateSources,
  isolateEvaluationKnowledge,
} from "./agentEvaluationSplit";
import { loadKnowledgeCases } from "../services/knowledgeCaseStore";
import { contentHash } from "../services/contentHash";

const results = developmentCases.map(runRuleBaseline);
const snapshot = isolateEvaluationKnowledge(await loadKnowledgeCases());
console.log(
  JSON.stringify(
    {
      dataset: "development-draft-v1",
      datasetHash: contentHash(developmentCases),
      annotationStatus: "pending-human-review",
      retrievalSnapshot: {
        sourceCount: snapshot.cases.length,
        reservedSources: holdoutCandidateSources,
        excludedCaseIds: snapshot.excludedCaseIds,
        snapshotHash: snapshot.snapshotHash,
        usedByBaseline: false,
      },
      measurements: "local rule decision only; no provider calls",
      metrics: summarizeGaps(results),
      results,
    },
    null,
    2,
  ),
);
