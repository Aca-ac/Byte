# 改进记录：Agent 工具调用格式

记录结构遵循 [改进记录规范](README.md)。以本地 HEAD `02a798e` 及已有未提交的 Agent、工作流、规划与评测改动为基线。

## 目标

让 Agent 决策提示给出与服务端 schema 一致的工具调用 JSON 格式，减少模型尝试只读工具时被协议拒绝的情况。

## 范围与验收条件

本次只更新 `apps/api/src/services/agentDecide.ts` 的提示词并新增 `apps/api/tests/agentDecide.test.ts`。不改工具执行器、共享 schema、权限边界和评分逻辑。

- [x] 测试能从生产提示词提取工具调用示例，并由 `AgentDecisionSchema` 校验。
- [x] 新测试在改代码前失败，失败原因是缺少该示例。
- [x] 新测试、Agent 回归测试、类型检查和 API lint 通过。
- [x] 同六题每题三次的对照诊断中，含畸形工具调用的运行由 8/18 降至 0/18。按调用数计算，畸形调用由 8/8 降至 0/14。
- [x] 13 次候选素材列表调用有 12 次形成运行轨迹；1 次由于前置案例证据校验未通过而安全回退。实际付费执行为 0。
- [x] 记录运行批次、原始回包、逐轮回退和总分。
- [x] 运行相关 lint，结果追加到 `record.md`。
- [x] 将一条未参与编写提示词的同类合成输入提交给本地 HTTP 接口，由真实模型返回可核对的工具观察和方案。

## 改前基线

来源：`docs/evaluations/2026-12-03T10-30-36.515Z/review.md`，DeepSeek `deepseek-flash`，六题各运行三次。

- 含畸形调用的运行 8/18。按工具调用计为 8/8。
- 畸形调用中 6 次使用 `tool_call` 或 `call_tool` 类型；全部 8 次在执行前被拒绝。
- 实际成功的素材列表观察：0/8 次工具尝试。
- 结构化总分：Agent 0.372，规则 0.450。
- 该六题已用于定位并编写提示词修正。本记录的所有复跑均为诊断数据，不是新的盲测或泛化证据。

## 改前回归测试

命令：`corepack pnpm --filter @bod/api exec vitest run tests/agentDecide.test.ts`

结果：1 项失败，预期失败。生产提示词中找不到标记 `工具调用 JSON 示例：`。

## 已完成的实现

在 Agent 系统提示词中明确 `type`、`name`、`arguments`、`reason`、`evidence` 五个字段，提供通过 shared schema 的候选素材查询示例，并明确禁止 `tool`、`tool_call`、`call_tool` 别名。

随后诊断发现，证据值必须是字符串，证据字段是工具结果内的相对路径。候选素材工具回传权限和预算，模型可引用对应观察里的实际值。实际执行许可仍由服务端输入校验决定。旧提示词在这一点上自相矛盾，最后一次修订统一了规则和示例。

## 逐轮改进记录

| 批次 | 模型 | 工具协议错误 | 完成率 | 运行结果 |
|---|---|---:|---:|---|
| [原留出基线](../evaluations/2026-12-03T10-30-36.515Z/review.md) | deepseek-flash | 8/8 | 10/18 | Agent 0.372，规则 0.450。8 次请求的工具字段或类型不符 |
| [02:00 UTC 诊断](../evaluations/2026-12-09T02-00-41.247Z/summary.json) | deepseek-flash | 0/14 | 6/18 | 0.333。12 次结束决策的证据值用了布尔值或数字 |
| [02:09 UTC 诊断](../evaluations/2026-12-09T02-09-48.196Z/summary.json) | deepseek-flash | 0/16 | 16/18 | 0.583。一次引用的观察没有该授权字段，一次路径多带了 `result.` |
| [02:16 UTC 诊断](../evaluations/2026-12-09T02-16-08.003Z/summary.json) | deepseek-flash | 0/14 | 17/18 | 0.544。一次检索证据路径多带了 `result.` |
| [02:20 UTC 对照诊断](../evaluations/2026-12-09T02-20-03.428Z/summary.json) | deepseek-flash | 0/14 | 17/18 | 0.600。13 次候选列表请求有 12 次入轨迹。另一次在执行前因检索证据值不符被拦截。视频下单 0 次 |

各诊断批次沿用同一六题，temperature 请求值为 0.2。原始批次和各次诊断的输入 SHA-256 均为 `437d442ef3630d5584dee94a2b9fecd6ab019efa35dcac45e5ee83850b03234d`。02:20 批次三轮均分依次为 0.617、0.617、0.567，总分 10.8/18，均分 0.600。相对同题规则 0.450 的差值为 +0.150。这六题已用于调整提示词，自动分仅作诊断。该批次的语义复核待做。

02:20 批次从基线的 6,129 输入 tokens、11,636 输出 tokens、平均 4.28 秒，增至 25,020 输入 tokens、14,685 输出 tokens、平均 6.05 秒。最慢约 12.27 秒。未取得账单金额。

## 对照批次与原始证据

- 对照批次为 [02:20 UTC](../evaluations/2026-12-09T02-20-03.428Z/manifest.json)。
- 批次 manifest、汇总和 18 个原始响应均保存在上述目录。自动汇总为 summary.json。
- [唯一回退](../evaluations/2026-12-09T02-20-03.428Z/emotional-03-1.json)的原因为 `evidence-mismatch`。模型写的检索音频提示和实际值有出入，运行在执行下一次工具前返回回退状态，得 0 分。
- 代码改动：apps/api/src/services/agentDecide.ts。契约测试为 apps/api/tests/agentDecide.test.ts，测试工具调用、素材 ID、知识检索 ID、授权字段字符串格式及 schema 拒绝非字符串 evidence value。
- 定向验证共 14 项通过，耗时 4.0 秒。API lint 和 typecheck 分别通过，耗时 3.8 和 2.7 秒。

## 未见场景的本地 HTTP 验收

预期行为是用户提交一个新场景时，Agent 先查候选，再选能解决缺口的素材。输入为合成博物馆导览，包含强度更高但只拍到台阶的楼梯视频，以及带电梯箭头的导览牌照片。请求只提供任务和素材。核实真实博物馆的路线及设备状态超出本轮范围。

使用本地 `POST /api/agent/run` 和真实 `deepseek-flash`，视频供应商为 mock，生成禁止且预算为 0。接口返回 HTTP 200、`completed`、一次候选素材观察，并选择复用 `museum-lift-sign`。答复用轮椅符号和电梯箭头解释选择，用户能据此选择用哪张素材补镜头。接口未返回结束决策的原始证据数组。本次核对了选择、观察及答复，验收只支持这一条合成输入。[完整输入与实际响应](evidence/2026-12-09-agent-museum-http.json)

02:20 批次早于最后一次提示词修订。同六题保留作诊断。修订后的验证采用上述新样本和相关自动测试。

在启用 `EXPERIMENTAL_AGENT_ENABLED=true` 并已配置 DeepSeek 的本地 API 上，可用 PowerShell 将记录里的 `input` 原样提交。命令会再次请求模型：

```powershell
$sample = Get-Content -Raw -Encoding UTF8 docs/improvements/evidence/2026-12-09-agent-museum-http.json | ConvertFrom-Json
$body = $sample.input | ConvertTo-Json -Depth 12
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8787/api/agent/run' -ContentType 'application/json; charset=utf-8' -Body $body
```

## 最后一版仓库检查

为验收本轮代码，单独执行仓库要求的全量检查。测试使用本机 Redis。五条命令均以退出码 0 完成。

| 命令 | 耗时 | 结果 |
|---|---:|---|
| `corepack pnpm lint` | 11.4 秒 | 通过 |
| `corepack pnpm typecheck` | 11.7 秒 | 通过 |
| `corepack pnpm test` | 56.2 秒 | 570 项通过。shared 83、API 376、web 104、renderer 7 |
| `corepack pnpm test:contracts` | 2.3 秒 | 66 项通过 |
| `corepack pnpm build` | 22.5 秒 | 通过。Vite 提示前端仍有压缩后超过 500 kB 的分包 |

## 范围边界与下一项

本次只修复决策协议示例和证据格式说明，没有把语义评分器变成全自动。自动分提高不能抵消不相关素材、证据语义错配或复核待完成。下一轮应先做独立人工复核和未见题盲测，再决定是否继续调提示词。
