import { join } from "node:path";
import {
  AgentCandidateMaterialSchema,
  rankKnowledgeCases,
  type AgentObservation,
  type AgentParsedInput,
  type AgentTool,
  type AgentToolCapability,
} from "@bod/shared";
import { getVideoMetadata } from "../analysis/ffprobe";
import { canAccessMedia } from "./mediaAccess";
import { loadKnowledgeCases } from "./knowledgeCaseStore";
import { resolveUploadDir } from "../utils/storagePaths";

export const AGENT_TOOL_CAPABILITIES: Record<
  AgentTool["name"],
  AgentToolCapability
> = {
  get_video_metadata: "read-only",
  search_knowledge_cases: "read-only",
  list_candidate_materials: "read-only",
  call_seedance: "side-effect-cost",
};

export const AGENT_TOOL_REPLAY: Record<
  AgentTool["name"],
  "safe" | "needs-action-id"
> = {
  get_video_metadata: "safe",
  search_knowledge_cases: "safe",
  list_candidate_materials: "safe",
  call_seedance: "needs-action-id",
};

export type AgentVideoJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "fallback";

export interface AgentSubmitVideoResult {
  jobId: string;
  status: AgentVideoJobStatus;
}

export interface AgentToolContext {
  input: AgentParsedInput;
  owner: string;
  signal: AbortSignal;
  requestId: string;
  submitVideo: (args: {
    prompt: string;
    durationSeconds: number;
  }) => Promise<AgentSubmitVideoResult>;
}

export function createAgentToolExecutor(ctx: AgentToolContext) {
  return {
    capability(name: AgentTool["name"]): AgentToolCapability {
      return AGENT_TOOL_CAPABILITIES[name];
    },
    async execute(tool: AgentTool): Promise<AgentObservation> {
      if (tool.name === "get_video_metadata") {
        const filepath = join(resolveUploadDir(), tool.arguments.uploadedFileName);
        if (!(await canAccessMedia(filepath, ctx.owner)))
          throw new Error("Media not found");
        return {
          name: tool.name,
          metadata: await getVideoMetadata(filepath, ctx.signal),
        };
      }
      if (tool.name === "search_knowledge_cases") {
        return {
          name: tool.name,
          matches: rankKnowledgeCases(await loadKnowledgeCases(), {
            contentTags: [tool.arguments.query],
            goal: tool.arguments.query,
            materialTypes: [],
            limit: 3,
          }),
        };
      }
      if (tool.name === "list_candidate_materials") {
        return {
          name: tool.name,
          candidates: ctx.input.candidateMaterials.map((asset) =>
            AgentCandidateMaterialSchema.parse(asset),
          ),
          requiredAssetTypes: ctx.input.scene?.requiredAssetTypes ?? [],
          allowVideoGeneration: ctx.input.allowVideoGeneration,
          maxPaidCalls: ctx.input.maxPaidCalls,
        };
      }
      // call_seedance：付费副作用，必须在授权与预算闸门之后才到达这里。
      if (!ctx.input.allowVideoGeneration || ctx.input.maxPaidCalls < 1) {
        throw new Error("Video generation is not authorized");
      }
      const submitted = await ctx.submitVideo(tool.arguments);
      return {
        name: tool.name,
        jobId: submitted.jobId,
        status: submitted.status,
      };
    },
  };
}
