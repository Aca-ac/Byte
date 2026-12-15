# 视频工作流削峰与恢复

`/api/video/workflows` 提供两个执行后端。默认 `WORKFLOW_BACKEND=memory` 保持原有单进程演示；`redis` 模式使用 Redis 状态仓库、BullMQ 持久队列和独立 worker。其他规划、旧视频 API 与项目 JSON 存储仍沿用原有实现。这是一条可实际验证的持久异步任务链，不能据此宣称整个应用已完成分布式生产化。

## 启动

先构建工作区包：`corepack pnpm build`。安装 Redis 7+，或者在 Docker 可用时执行 `docker compose -f compose.workflows.yml up -d`。该配置使用持久 volume、AOF everysec 和 noeviction；本地验证实际使用 WSL Ubuntu Redis 7.0.15，并未验证本机 Docker 启动。

在两个 PowerShell 终端设置相同变量，再分别启动 API 和 worker：

```powershell
$env:WORKFLOW_BACKEND='redis'
$env:REDIS_URL='redis://127.0.0.1:6379'
$env:WORKFLOW_REDIS_PREFIX='bod:{workflows}'
$env:MEDIA_SIGNING_SECRET='<两个进程使用同一稳定随机密钥>'
$env:WORKFLOW_CONCURRENCY='2'
corepack pnpm --filter @bod/api start
```

```powershell
# 同样设置以上变量
$env:WORKFLOW_METRICS_PORT='8788'
corepack pnpm --filter @bod/api worker
```

pnpm 两条命令默认都在 `apps/api` 工作目录启动，共享该目录下的 renders/data。自行从其他目录启动时，必须统一 cwd，以及 `UPLOAD_DIR`、`GENERATED_VIDEO_DIR`、`RUNTIME_CONFIG_DATA_DIR`、`INTERNAL_MEDIA_BASE_URL` 和签名密钥。API 必须能给 renderer 提供媒体 URL。worker 启动时读取供应商配置；管理页面修改配置后重启 worker，所有 worker 使用同一配置。检查点哈希包含供应商配置身份，发生变化时停止恢复，避免用不同账户重复提交。

横向启动更多 worker 仍受同一 BullMQ 全局并发限制。所有 API/worker 的 prefix、容量、全局并发和速率配置必须一致；API 启动会更新队列全局设置。

## 请求、容量和幂等

POST 返回 202 和既有 WorkflowJob。GET `/api/video/workflows/:id` 查询 Redis 中的状态。请求的 `x-user-id` 用于演示归属分区；相同 owner 和 `Idempotency-Key` 返回同一任务，修改输入返回 409。成功的幂等回放不消耗新限流令牌或队列名额。

默认最多 200 个未终结任务，包含等待、运行和退避中的任务。达到容量时返回 503；owner 默认允许瞬时 20 次提交、之后每秒补充 5 个令牌，超限返回 429。两种响应均含 Retry-After。调用方应带原幂等键退避重试，不能换键重复创建。默认全局执行并发 2、启动速率每秒 4、最多安全执行 3 次；首次执行后的失败使用指数退避与 jitter。退避中的任务持续占用容量。

配置：`WORKFLOW_CAPACITY`、`WORKFLOW_SUBMIT_BURST`、`WORKFLOW_SUBMIT_RATE`、`WORKFLOW_CONCURRENCY`、`WORKFLOW_STARTS_PER_SECOND`、`WORKFLOW_ATTEMPTS`、`WORKFLOW_RETENTION_SECONDS`、`WORKFLOW_LOCK_MS`、`WORKFLOW_STALLED_MS`。默认终态保留 86400 秒；活跃任务及对应幂等记录不提前过期。默认租约和 stalled 扫描间隔均为 30 秒。容量不等于承诺处理速率，持续输入大于消费速度仍会满载并拒绝。

## 崩溃时发生什么

1. Redis Lua 一次写入任务、幂等记录、容量占位和 outbox，之后才返回 202。返回之前连接断开时，客户端可用同键查询/重试。
2. API 每 500ms 补发 outbox，用 jobId 作为 BullMQ ID。发布后才删除 outbox；中途崩溃会重放，队列 ID 防止新增另一份作业。API 重启继续发布；没有 API 在运行时，尚未发布的 outbox 会等待 API 恢复。
3. BullMQ 持有可续期租约。每次状态/检查点写入原子比较版本、执行 token 和真实 BullMQ lock。失效 worker 的迟到结果被拒绝。产物使用每次尝试独立 UUID，避免旧 worker 覆盖新尝试的视频文件；未成功发布的文件可能成为孤立文件，需要部署侧清理。
4. 付费创建前先保存 submitting，返回后保存 task ID。恢复时只有 submitted 才查询原任务。提交结果不明、返回 ID 未保存或配置/输入不一致时明确失败，要求核对供应商记录，不盲目再创建。该创建调用禁用 HTTP 自动重试，不能宣称供应商计费 exactly-once。
5. 安全失败受限重试；耗尽后保留 failed 状态和 BullMQ failed entry，并释放容量。重复 stalled 超出 2 次后，worker 的补偿扫描也会将任务标记 failed 并释放容量。没有健康 worker 时任务保留占位，不自动丢弃。
6. SSE 保存最近 1000 个有序事件，重连使用 Last-Event-ID；归属校验与查询一致。事件历史超出保留窗口时应同时 GET 当前完整状态。每 API 最多 100 个视频事件连接、每次最长 10 分钟，心跳 15 秒；客户端按 cursor 重连。SSE 断开不取消持久任务。

SIGINT/SIGTERM 停止接单并取消本地执行；CLI 有 10 秒退出上限。上游已接受的供应商任务不一定支持取消。对未知提交人工核对任务/账户，确认后创建新请求，保留失败任务的审计上下文。不要对 failed 队列项盲目 `retry()`：仓库终态不可回退；手动重跑应显式创建新工作流。

## 指标与复现实验

API `/metrics` 输出 `bod_queue_running/waiting{pool="durable-workflow"}`，从 Redis/BullMQ 每 500ms 更新；worker 可在 `http://127.0.0.1:8788/metrics` 输出执行成功失败和耗时，IO/render 指标为进程内资源池。外部调用的实际并发还取决于场景数、供应商轮询和进程数；全局 workflow 限速不能代替供应商级请求限流。

```powershell
$env:TEST_REDIS_URL='redis://127.0.0.1:16379'
corepack pnpm --filter @bod/api exec vitest run tests/durableRepository.test.ts tests/durableQueue.test.ts tests/durableRoutes.test.ts tests/durableWorker.test.ts tests/durableSeedance.test.ts tests/durableRecovery.test.ts
corepack pnpm --filter @bod/api load:workflows
```

Redis 测试没设置 TEST_REDIS_URL 时明确跳过。负载工具仅接受 localhost Redis，启动真实 HTTP API 和独立 worker，使用隔离随机 prefix；模拟任务执行 200ms，全局并发 2，启动速率 20/s，不调用付费模型或生成视频。测试后清理自己的 Redis keys，原始响应、排队/完成时间和 backlog/RSS 样本保存到忽略的 `apps/api/output/workflow-load.json`。

2026-10-12 Windows、Node v24.13.0、本地 WSL Redis 7.0.15 的一次实测：

- 突发 100：接受并完成 100，最大未完成 100、最大执行 2；提交 p95 128.94ms，完成 p95 10492ms。
- 持续 40，每 40ms 到达：完成 40，最大未完成 28；提交 p95 4.10ms，完成 p95 2777ms。输入约 25/s，大于消费约 10/s，所以出现积压。
- 容量 20、突发 60：接受并完成 20，40 次返回 503；最大未完成 20。
- 同键并发 50：50 个 202，只有 1 个任务执行并完成。
- owner burst 2、突发 10：2 个完成，8 次返回 429。

真实子进程测试还覆盖 API 被杀后恢复同一任务、worker 保存 task ID 后被杀、submitting 时被杀、连续三次 stalled 后终结。断线、崩溃、重复投递比单纯 QPS 更能检验可靠性。以上数字是调度层模拟负载，不是 Remotion、真实视频生成或生产容量。

## 面试关联与边界

- 削峰填谷：生产者快速入队，消费者受并发/启动速率约束；有限 backlog 把无限等待变成可解释拒绝。
- 背压与限流：owner token bucket 和全局容量分别约束到达速率、未完成数量，返回 429/503 和退避指引。
- 原子性与 outbox：任务占位和待发布记录同事务，确定性队列 ID 处理重复发布。
- 幂等与至少一次：队列可重复执行，保存外部 task ID 避免重复付费，未知窗口显式停止；状态机并非外部计费事务。
- CAS、租约和 fencing：版本保护竞争写，BullMQ lock 保护执行权，旧 token 不能写回终态；独立产物避免文件覆盖。
- 线程池/进程池：BullMQ worker 是独立 Node 进程中的异步消费器，io/render 是并发许可池；此改动没有新增 Node worker_threads 线程池。Remotion/Chromium 的帧并发是另一层资源约束。

Redis 是此链路的单点基础设施：AOF everysec 仍有机器断电丢最近约一秒的窗口，应按需求选择 fsync、备份、复制与故障切换。所有 worker 共用同一台主机目录的模式通过本地测试；跨主机媒体应接对象存储，当前没实现。项目仍无生产 JWT/session、多进程项目 JSON 写事务、长期业务数据库、供应商 webhook 或生产级供应商验证。先依据真实渲染/供应商延迟压测设置容量，再决定是否扩容；不能从本地模拟结果推导“高并发永不丢任务”。
