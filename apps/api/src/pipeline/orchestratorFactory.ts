import type {
  MiMoProvider,
  DeepSeekProvider,
  OrchestratorInput,
  OrchestratorOutput,
} from "../providers/types";
import { createMockMiMoProvider } from "../providers/mockMimoProvider";
import { createMockDeepSeekProvider } from "../providers/mockDeepseekProvider";
import { createMiMoProvider } from "../providers/mimoProvider";
import { createDeepSeekProvider } from "../providers/deepseekProvider";
import { runOrchestrator } from "./orchestrator";

// ── Orchestrator Factory ────────────────────────────────────────
// 根据模式创建配置好的编排器实例。
//
// - "mock": 使用确定性 mock provider，不需要任何 API key。
// - "real": 使用真实 MiMo/DeepSeek API，需要配置 API key。
//
// 返回的对象与 runOrchestrator 签名兼容，但预绑定了 provider 实例。

export type OrchestratorMode = "mock" | "real";

export interface Orchestrator {
  run(input: OrchestratorInput): Promise<OrchestratorOutput>;
}

export function createOrchestrator(mode: OrchestratorMode): Orchestrator {
  let mimo: MiMoProvider;
  let deepseek: DeepSeekProvider;

  if (mode === "real") {
    mimo = createMiMoProvider();
    deepseek = createDeepSeekProvider();
  } else {
    mimo = createMockMiMoProvider();
    deepseek = createMockDeepSeekProvider();
  }

  return {
    async run(input: OrchestratorInput): Promise<OrchestratorOutput> {
      return runOrchestrator({ mimo, deepseek, input });
    },
  };
}
