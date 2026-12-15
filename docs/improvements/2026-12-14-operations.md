# 运行诊断与发布恢复验收

## 本地结果

- 首次定向测试因缺少 diagnostics 模块无法收集。新增模块后 3 项通过，扩展至 8 项全部通过（23.6 秒）。Windows 使用本地 Redis，模拟供应商与合成内容，未调用付费模型。
- POST /api/creative/pipeline 使用 demoCases[0] 结构、空素材和“海边旧书市集”，返回规则方案。用响应头 x-request-id 或 run.id 找到 bod.run，检查 outcome=fallback。模拟 Request timeout 触发 3 次重试，非法 JSON 触发 0 次，分别记录 timeout 和 schema。异步任务按提交返回的 jobId/runId 串起 API 和 Worker，每次重投可有一条独立记录。进程被强杀时可能没有结束日志。
- 在规划队列启动真实 Worker 前 /ready 为 503，启动后 200，强杀后等待 15.5 秒为 503，/health 仍为 200。每 5 秒写一次 15 秒有效的版本心跳。队列暂停、读取 Redis 失败或缺少同版本心跳会阻止就绪。内存模式不依赖心跳。
- Redis DUMP/RESTORE 将模拟付费回执恢复到独立键，校验内容相同且只查询 paid-42，累计创建一次。结果不明的回执按 docs/exactly-once-boundary.md 核对供应商、时间、任务 ID 与账单，未确认前停止重提。此测试只覆盖单条回执。整库恢复前须停写并保留当前快照，在隔离 Redis 验证备份、对照快照后新增订单和本地回执，核清差异后再开放消费。
- Git Bash 执行 bash deploy/drill.sh，模拟激活失败，观察 bad → good，再成功激活 next。模拟替换 activate，覆盖失败分支和退出码。实际发布重新构建上一提交，依赖安装与构建均须可用。首次切换前确认基线支持 /ready，旧版没有该接口时需人工核验旧服务。
- 仓库要求的完整检查使用 corepack pnpm，TEST_REDIS_URL=redis://127.0.0.1:6379。lint 17.0 秒、typecheck 14.3 秒、test 63.9 秒（83 + 386 + 108 + 7 = 584）、test:contracts 2.5 秒（66），全部退出 0。build exit=0 seconds=23.9272068。最后增加的真实 Worker 用例单独计入专项 8 项，未计入 584。
- 复测命令在仓库根目录执行，先设置上述 Redis 环境变量，再运行 python "$env:USERPROFILE/.codex/quick-check.py" corepack.cmd pnpm --filter @bod/api exec vitest run tests/operations.test.ts。

## 部署前置与验收边界

在部署主机安装 deploy 中 API 和 Worker 的 systemd 单元，确认工作目录与 DEPLOY_PATH 一致，执行 daemon-reload。使用 Redis 后端时启用 bytedance-worker，两个服务共享 .env 和脚本生成的 .release.env。发布只接受通过 CI 的 main 当前 SHA。脚本先检查版本，再切换部署专用干净目录并构建。该原地部署存在构建期间静态文件切换窗口，回滚仅覆盖代码版本。

Prometheus 将 deploy/alerts.yml 加入 rule_files，按 bod-api 抓取本机 8787/metrics，启用 Worker 时按 bod-worker 抓取 8788/metrics。三条初始规则覆盖不可用持续 30 秒、10 分钟至少 3 次规划降级、5 分钟至少 3 次模型请求失败。按实际流量校准阈值。日志只保留受控字段，模型调用记录提示摘要，Token 缺失表示上游未报告。使用 journalctl -u bytedance-api -u bytedance-worker 查询 bod.run 并按 ID 筛选。需由主机管理日志保留周期。

本地未连接 GitHub Actions、预发布主机、Prometheus 通知通道或真实账单。promtool 校验编入 CI。本次未做整库恢复或实际发布。

## 改前基线

基线 02a798e6da2a7cc292b64c345503cb610cefab71。工作区已有身份、额度、Agent 和持久队列等未提交修改。12 月 9 日记录为 577 个测试和 66 个契约测试。当前只有进程聚合指标，CI 缺 TEST_REDIS_URL，部署取 origin/main，缺 Worker 就绪门禁。

验收目标：从用户提交返回的 ID 定位脱敏阶段故障。模拟上游超时、无效结构，检查并发隔离和回退。用真实 Redis 验证 Worker 消失或版本不匹配时拒绝就绪。发布只选 CI 验过的提交，演练候选失败回滚、隔离恢复和模拟付费核对。生产变更与实际账单核验在本地演练范围外。
