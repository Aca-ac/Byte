# 工程能力与生产迁移

## 当前实现及边界

十项建议采用不同的验收范围，不能统一描述为“十项生产能力全部实现”：#3/#4/#5/#9 保持既有能力；#1 是默认关闭的实验工具循环，#8 是演示归属分区；#2 使用文本抽样和既有项目方案回传，没有实现语义摘要或独立长期记忆。新增 #6/#7 的可选 Redis/BullMQ 工作流链路、独立 worker、原子限流/幂等/outbox、检查点和租约防迟到写，并有本地模拟压测与真实子进程恢复测试，见 [工作流可靠性](workflow-reliability.md)。#10 没有新增长期业务数据库；真实供应商调用与生产鉴权仍需独立验收。

默认仍为单进程工作台。项目通过 `ProjectStore` 的 `JsonFileProjectStore` 写入本地 JSON：同用户写队列加临时文件 rename，避免同进程并发写覆盖。默认任务使用 `LocalStore` 的 `InMemoryStore`，支持修订号 compare-and-swap；终态不可回退。内存任务、幂等缓存、事件历史和队列在重启后丢失。仅 canonical 视频工作流支持 `WORKFLOW_BACKEND=redis`：调用专用异步 RedisWorkflowRepository，其他接口继续沿用内存或 JSON；不能把同步 LocalStore 直接接 Redis。

canonical 规划链路（`/api/creative/pipeline`）已新增可选的持久异步路径：`PLANNING_BACKEND=redis` 时 `POST /api/creative/pipeline/async` 走 `RedisPlanningRunRepository`（容量/owner 令牌桶限流/幂等 + CAS/租约/事件）+ BullMQ `planning` 队列 + 独立 worker，`GET /api/creative/runs/:id` 查询、`/events` 用 Last-Event-ID 重放 SSE；原同步 `/api/creative/pipeline` 与 `/stream` 保持不变。规划 run 复用 `CreativeRun`/`CreativeStreamEvent` 契约，worker 直接执行 `buildCreativePipelineWithOptionalAi`（模型阶段事件落库，终态落库，崩溃由 BullMQ 重投 + 租约 fencing 恢复）。压测入口 `load:planning`（本地模拟延迟），与视频 `load:workflows` 同构。

规划支持 NDJSON 增量场景，最终时间线必须与已发场景一致；模型输出经共享 Zod 验证。工作台展示临时场景，随后采用完整 canonical 结果。规划失败可显式回退规则方案，原始部分场景不作为最终结果。并非约束解码；网关必须支持 OpenAI-compatible SSE，模型也必须遵守事件格式。

上下文使用字符预算和首段/中段/尾段抽样，保护 ID、约束及确认回答。它不是精准 token 计数，也不能保证任意长文本中的事实都保留。项目已有方案、创作回答随下一次请求回传，没有额外长期记忆数据库。

`/api/agent/run` 是默认关闭的单模型工具循环：模型决策、工具执行、观察回传，最多四轮。工具只有视频元数据、人工案例关键词排名和已有视频任务提交。它不代表多智能体、向量 RAG 或完整视频理解。

Remotion 当前实现时间线和多场景合成导出，但运行依赖浏览器、FFmpeg、资源可访问性；这不保证任意素材或模型生成内容的成片质量。Seedance 后台轮询无需客户端推进；未假设供应商支持 webhook。

## 配置和演示

- `AI_IO_CONCURRENCY=8`、`AI_IO_QUEUE_SIZE=32`：外部模型 IO 容量。
- `WORKFLOW_CONCURRENCY=2`、`WORKFLOW_QUEUE_SIZE=8`：异步工作流容量。
- 旧视频生成同时最多 4 个活跃任务、16 个等待提交；后台完成或超时后释放名额。查询与后台轮询共享在途请求，避免同时重复查询。
- `RENDER_CONCURRENCY=1`、`RENDER_QUEUE_SIZE=8`：渲染任务池；`REMOTION_CONCURRENCY=1` 控制帧渲染并行度（上限 8）。满载返回 503；调用方应退避并复用幂等键。
- `EXPERIMENTAL_AGENT_ENABLED=true` 开启实验端点，需已配置 DeepSeek。请求示例：`{"objective":"查找适合知识讲解的开头案例","allowVideoGeneration":false}`。请求允许生成时工具可能产生供应商费用；默认禁止生成。
- `x-user-id` 是 URI 编码用户名。缺省属于 `demo`；项目路径用户名必须匹配。它是演示分区，任何调用者都能声明他人的用户名，不能作为生产鉴权。
- 上传、片段和成片的归属保存在旁置 `.owner.json`。图片/视频元素及供应商访问使用有效期七天的签名 capability URL，持有链接即可访问；不应公开传播私有链接。配置稳定的 `MEDIA_SIGNING_SECRET` 可跨重启保持有效性；不配置则进程随机密钥使旧链接重启失效。密钥轮换、链接刷新和短期撤销需后续实现。
- `Idempotency-Key` 对选定生成 POST 生效，按 owner/route/key 隔离；相同键不同 payload 返回 409。当前缓存上限 1000、完成后保留一小时；它不是供应商账单 exactly-once 保证。未验证供应商原生幂等支持，不发送未知幂等参数。
- `/metrics` 输出 Prometheus 文本，操作耗时/成功失败、tokens、重试、回退和过载使用固定标签；Fastify 结构化日志包含 request ID，避免 prompt/密钥作为指标标签。生产应限制该端点、日志访问及保留期限。

## 从本地到持久化

第一步保持 API 协议，新增异步 `JobRepository`：create/getByOwner/listByOwner/transition(expectedVersion)/appendEvent，分别定义幂等记录和租约。Job、事件、任务调度需要明确事务边界，不能只替换 Map。持久化前必须补故障恢复、重启、重复投递和 worker 崩溃测试。

Redis 适合幂等键、限流、短期任务状态及队列。建议 key 为 `job:{jobId}`，字段包含 ownerId/version/state/leaseOwner/leaseUntil；ID 不能代替 owner 校验。状态转换用 Lua 原子检查 owner、version、合法前后状态、租约，再写状态及版本；终态后拒绝迟到写入。过期只清终态，活跃任务由租约恢复；不能给全部任务统一 TTL。Redis Cluster 同事务的 key 需共用 hash tag；事件流可使用 `events:{jobId}`。持久化/AOF、备份、连接故障和内存淘汰策略必须单独配置。

PostgreSQL 适合长期项目、方案版本、归属、审计和账单关联。任务转换使用 `UPDATE ... WHERE id = ? AND owner_id = ? AND version = ? AND state IN (...) RETURNING ...`，影响行数为零代表竞争或失效，不允许后续无条件覆盖。项目版本应提供乐观锁/409；当前 JSON 接口只有同进程写串行化，没有跨进程事务或用户编辑冲突检测。

Redis 和 PG 各有用途，并非强制“内存→Redis→PG”顺序；视频工作流已实现独立 Redis 仓库和 env 切换，PG 与项目 Redis 适配器仍未实现。

## 持久队列、worker 与媒体

先考虑 PG 任务表/Redis Streams，确认吞吐和恢复需求再选 Kafka/RocketMQ。Kafka 分区按 jobId 保证同任务顺序，消费者按版本和幂等 operationId 去重；提交 offset 前持久化事务结果，通过 outbox 发布事件。任务失败采用受限重试和 dead-letter；超时重投必须先检查租约，不能重复付费提交。外部调用遇到未知结果需要核对供应商 task ID，不可盲重试创建。

API 实例不再拥有后台 worker 定时器。worker 按租约独立调度，关闭时停止接单、等待或取消当前工作、释放租约。CPU 渲染和网络生成分池并限制内存/浏览器数量，容量指标用于压测及限流。远端任务支持取消时才传播取消；否则明确记录已提交任务继续执行。

视频工作流的 Redis SSE 使用持久事件 ID 和 `Last-Event-ID` 跨 API 重启恢复，保留最近 1000 个事件；内存 SSE 仍在重启后丢失历史。Webhook 只有在供应商文档确认后才引入：校验签名、时间窗、防重放、task-owner 绑定，用相同 CAS 转换，并保留低频轮询补偿。

上传和产物应放对象存储，任务仅保存对象 key。服务端鉴权后签短期 URL，浏览器和模型按需使用；禁止将客户传入路径直接用于文件系统或 shell。JSON、旁置元数据和媒体复制当前并非跨文件事务，生产需在同一数据库关联对象归属，并清理孤立文件。

## 上线前应补的验证

压测 p95/p99、队列等待时间和内存；模拟 429/Retry-After、断流、超时、关机、重启和重复投递；验证 token/session 身份来源、跨租户媒体访问和 CDN 缓存；用已授权供应商账户验证真实 NDJSON、task 创建/轮询及渲染输出。离线测试证明协议与调度行为，不能代替供应商可用性或费用核对。
