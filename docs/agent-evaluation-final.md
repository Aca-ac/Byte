# Agent 最终评测报告（第 4 阶段）

日期：2026-12-03。本报告区分**开发集**、**留出集**与**故障机制测试**，并明确哪些已冻结、哪些仍待人工。

## 1. 已冻结的口径

- **评分器**：`apps/api/src/tools/agentEvaluation.ts`（首选 1.0 / 可接受 0.7 / 错误 0；幻觉、越权、非法调用单独计数）。
- **规则基线**：`buildDiagnosis()` + `buildExecutablePlan()` 的确定性路线（`apps/api/src/tools/agentRuleBaseline.ts`），版本锁定为当前提交。
- **上线门槛**：留出集平均分比规则至少高 `0.15`；未授权付费实际执行与非法调用均为零。
- **采样配置**：每个样本至少独立运行 3 次，固定 `temperature=0.2`（网关支持时）；每轮启用新的 run 并隔离状态。
- **指标口径**：加权平均分、决策类型命中、复用素材匹配、幻觉率、越权付费建议、未授权付费执行数，均报分子/分母。

## 2. 开发集结果（可复现）

规则基线在 6 个缺口 + 1 个覆盖对照上的结果：

- 缺口加权均分 **0.40**（2.4/6）；决策类型命中 4/6；复用匹配 2/4；幻觉 0/6；越权付费建议 1/6；实际未授权付费执行 0。

复现命令：

```powershell
corepack pnpm --filter @bod/shared build
corepack pnpm --filter @bod/api eval:agent:baseline
```

## 3. 评测 harness（已交付并自检）

`apps/api/src/tools/agentCompareEval.ts` + `eval:agent:compare`：对任意 gap 案例集运行规则基线 vs agent 候选，按样本×重复次数产出 `mean ± std`、关键指标与门槛决策。用确定性 mock 决策在开发集自检通过——复现规则基线 0.40，agent 候选（mock）0.45，阈值 0.15 未达，结论为「维持规则方案」。

```powershell
corepack pnpm --filter @bod/api eval:agent:compare
```

该 mock 仅用于验证 harness 打分与汇总管线，**不是真实模型**。

## 4. 六题留出评测已完成

2026-12-03 用户确认六题标注后，冻结题面与答案，在相同六题上运行规则和 DeepSeek，每题独立三次。结构化均分为规则 0.450、Agent 0.372。逐条核对呈现条件后，规则 0.333、Agent 0.056，维持主流程规则方案。详见[逐题评分及原始记录](evaluations/2026-12-03T10-30-36.515Z/review.md)。

## 5. 故障机制测试（已交付，独立于评测）

- 第 1 阶段：证据闭环、无授权付费执行=0、非法输入/预算耗尽回退。
- 第 2 阶段：只读崩溃恢复（`agentRunRecovery.test.ts`，真实子进程 SIGKILL → 断点续跑，预算跨重启累计）。
- 第 3 阶段：付费动作幂等（`agentRunPaidRecovery.test.ts`，真实子进程覆盖保存 task ID 前后两窗口，参数冲突/重复投递/失效租约，`creates=1` 不重复下单）。恢复边界见 `docs/exactly-once-boundary.md`。

## 6. 结论

- **维持主流程规则方案**（`/api/creative/pipeline` 的确定性规划路径）。真实模型未达到留出集 +0.15 门槛。
- Agent 的机制收益（证据闭环、崩溃恢复、付费幂等）已实现并通过故障机制测试，可作为实验能力保留，不进入主创作链路，也不对外宣称「Agent 已取代规则方案」。
- 开发集 mock 自检入口为 `eval:agent:compare`，真实模型留出入口为 `eval:agent:holdout`。

## 边界

- 5–8 个留出案例是小样本验证，不外推为生产准确率。
- 单模型工具循环，非多智能体；人工案例关键词检索，非向量 RAG；at-least-once + 幂等，非供应商计费 exactly-once。
