# ADR: 恢复边界与计费边界（exactly-once boundary）

状态：已采纳（2026-12-03）。适用范围：agent 付费工具（`call_seedance`）与视频工作流的供应商任务提交。

## 结论（一句话）

投递是 **at-least-once**，付费**创建意图**通过持久回执 + 租约 fencing 做到「同一逻辑动作至多一次提交」，但**不构成供应商侧 exactly-once 计费**——结果不明的窗口必须人工核对供应商记录。

## 决策

### 1. at-least-once 投递

- BullMQ 队列可重复投递；仓库层用 CAS（版本号）+ 租约 fencing 拒绝迟到写入，终态不可回退。
- 重投不重做已完成的副作用：已保存的观察/检查点被复用，只重放未完成动作。

### 2. 持久回执（operation receipt）

- 每次逻辑付费动作分配稳定 `actionId`，保存参数哈希（`contentHash(provider, input)`）。
- 首次提交前，先原子写入 `submitting { inputHash, startedAt }`；供应商返回后写 `submitted { inputHash, taskId, startedAt }`。

### 3. 恢复规则（resume rules）

| 已保存回执 | 行为 |
|-----------|------|
| 无 | 写 `submitting` → 提交（付费创建禁用 HTTP 自动重试）→ 写 `submitted(taskId)` |
| `submitted` 且哈希一致 | 复用已知 `taskId` 查询，不重复创建 |
| `submitting` | 结果不明 → 标记 `needs-reconciliation`，停止自动重提或付费回退 |
| 同 `actionId` 不同参数哈希 | 拒绝执行（冲突） |

### 4. 租约与 fencing

- 执行权来自 BullMQ lock + 仓库 `lease`；每次状态/回执写入原子比较版本、执行 token 与真实 lock。
- 失效 worker 的迟到写入被拒绝（`fenced`/`lease`/`version`）。

### 5. 计费边界

- 以上保证的是「每个 `actionId` 至多一次**创建提交**」的意图，不是供应商侧 exactly-once 计费。
- 若供应商已收到创建请求但响应丢失，任务可能已在供应商侧存在；此时回执停在 `submitting`，必须人工核对任务/账户后再决策，不盲目重建。
- 付费创建的传输层禁用自动重试，避免「响应丢失但请求已送达」被重试成重复下单。

## 后果

- 无法对用户宣称「供应商计费 exactly-once」；对外表述为「at-least-once 投递 + 幂等创建 + 结果不明需人工核对」。
- 结果不明的窗口需要人工核对路径，不能自动恢复。
- 未实现供应商原生幂等参数；若供应商后续提供，可在 `submitted` 回执中补记供应商幂等键。

## 相关

- 视频工作流的同源实现：`apps/api/src/workflows/durableSeedance.ts`（`checkpointedSeedance`）。
- Agent 付费工具：`apps/api/src/agent/worker.ts` + `apps/api/src/agent/runtime.ts`。
