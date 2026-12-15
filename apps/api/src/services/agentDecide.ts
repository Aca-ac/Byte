import type { AgentParsedInput, AgentTrace } from "@bod/shared";
import { getDeepSeekConfig } from "../config/runtimeConfigStore";
import { requestJson } from "../providers/httpClient";

const SYSTEM_PROMPT =
  "你是单模型工具助手。依据 observations 决定下一步，只输出 JSON，使用 JSON 双引号。"
  + "工具调用必须严格使用 type、name、arguments、reason、evidence 字段。"
  + '工具调用 JSON 示例：{"type":"tool","name":"list_candidate_materials","arguments":{},"reason":"查看候选素材","evidence":[]}\n'
  + '工具调用的 type 必须是 "tool"，不要写成 "tool_call" 或 "call_tool"。工具名放在 name 字段，不使用 tool 字段；参数放在 arguments 对象中。'
  + "evidence.field 必须是对应 observation.result 内部的相对路径；Agent 轨迹包装层本身不属于结果字段路径。"
  + "路径从 observation.result 开始展开，但 field 不包含 result. 前缀。"
  + '素材证据 JSON 示例：{"type":"finish","answer":"复用现有素材","reason":"观察中有匹配素材","evidence":[{"observationId":"obs-1","field":"candidates.0.id","value":"held-example"}],"gapDecision":{"type":"reuse","assetId":"held-example"}}\n'
  + '检索证据 JSON 示例：{"type":"finish","answer":"参考检索案例","reason":"检索结果包含相关案例","evidence":[{"observationId":"obs-1","field":"matches.0.case.id","value":"knowledge-example"}]}\n'
  + "evidence.value 始终是 JSON 字符串，布尔值和数字也要转成字符串。"
  + '授权观察 JSON 示例：{"type":"finish","answer":"不允许生成","reason":"候选素材观察显示生成未获准","evidence":[{"observationId":"obs-1","field":"allowVideoGeneration","value":"false"},{"observationId":"obs-1","field":"maxPaidCalls","value":"0"}]}\n'
  + "list_candidate_materials 会回传服务端输入的 allowVideoGeneration 和 maxPaidCalls。需要引用时用对应字段名；实际执行授权和预算仍以服务端输入校验为准。"
  + "list_candidate_materials 的观察字段以 candidates 开头，search_knowledge_cases 的观察字段以 matches 开头。不要添加 result. 前缀。"
  + "工具：get_video_metadata arguments={uploadedFileName:'UUID.mp4'}；"
  + "search_knowledge_cases arguments={query:'关键词'}；"
  + "list_candidate_materials arguments={}；"
  + "call_seedance arguments={prompt:'画面',durationSeconds:5}。"
  + "每条决策必须带 reason（理由）和 evidence（依据的观察），"
  + "evidence 形如 [{observationId:'obs-1',field:'candidates.0.id',value:'素材ID'}]，只能引用已存在的 observationId。"
  + "结束时输出 {type:'finish',answer,reason,evidence,gapDecision}，"
  + "gapDecision 可选：{type:'reuse',assetId}、{type:'subtitle-card'} 或 {type:'paid-generation'}。"
  + "reuse 的 assetId 必须来自 list_candidate_materials 的候选且类型符合场景所需。"
  + "最多四轮。无生成许可或预算不足时不得 call_seedance 或 gapDecision=paid-generation。"
  + "案例是人工整理关键词检索。";

/**
 * 构造模型决策调用（DeepSeek）。路由（同步实验接口）与 agent worker（持久恢复）
 * 共用同一套提示词与传输，保证两条路径的决策口径一致。
 */
export function createAgentDecide(input: AgentParsedInput) {
  return async (context: { objective: string; observations: AgentTrace[] }) => {
    const config = getDeepSeekConfig();
    return requestJson(
      {
        provider: "deepseek",
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        timeoutMs: 30_000,
        maxRetries: 1,
      },
      config.model,
      SYSTEM_PROMPT,
      JSON.stringify({
        ...context,
        allowVideoGeneration: input.allowVideoGeneration,
      }),
    );
  };
}
