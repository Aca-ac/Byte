# AI Capability Boundaries

> 产品范围定义: [`product-scope.md`](./product-scope.md)
> 协议规范: [`structure-protocol.md`](./structure-protocol.md)

本文档说明 Sprint 1 demo 中已实现的 AI 能力和明确不声称的能力，供评审和演示使用。

## 已实现（P0）

### 结构提取

- 通过 AI 分析样本视频元数据，拆解出 `ViralStructure`（结构骨架）
- 支持 3 种模板：`local-life-record`、`emotional-minimal`、`knowledge-explainer`
- 每个结构包含 ≥3 个槽位，定义了 phase、role、beat、视觉需求、所需素材类型
- 附带节奏曲线（rhythmCurve）和风格标签（toneKeywords、subtitleDensity）

### FFmpeg 视频结构分析

- **元数据提取**：通过 `ffprobe` 获取时长、分辨率、帧率、编码格式、码率
- **场景检测**：基于 FFmpeg scene filter 检测镜头切换点（`SceneBoundary`）
- **音频分析**：检测静音段落和能量分段（`AudioAnalysisResult`），区分有声/无声段
- **镜头分类**：基于场景边界和运动特征分类镜头类型（fast_cut / close_up / medium / wide_static / motion）
- **高光评分**：综合运动强度、音频存在度、视觉多样性、位置加权计算每段的高光得分（0~1）
- **片段推荐**：基于高光得分和镜头类型，推荐每段适合的结构 phase（hook / setup / development / proof / transition / cta）

> **重要区分**：FFmpeg 提供的是**结构化分析**（视频的物理特征和时间结构），而非**语义内容理解**。系统能检测"第 5 秒有一个快切镜头"，但不能理解"画面里是一碗面"。

### 素材缺口分析

- 将用户素材与结构槽位匹配，计算适配度得分（explicitSlot 35% + tagOverlap 30% + typeMatch 20% + strength 15%）
- 输出 `GapReport`：覆盖率评分、可复用素材清单、缺口槽位清单
- 对每个缺口槽位推荐补全策略：reorder / copywriting / packaging / aigc / reuse

### 时间线生成

- 将结构骨架 + 用户意图 + 可用素材融合为可执行的 `GeneratedTimeline`
- 每个 scene 可追溯到源结构槽位（`sourceSlotIds` 非空）
- 支持节奏调参：fast（×0.78）/ balanced / slow（×1.22）
- 支持多版本风格：稳态展示版、高节奏版、高共鸣版

### 人工调整

- 支持用户覆盖 hook 风格、卖点顺序、包装风格、节奏和结尾表达
- 调整后重新生成时间线，保持 schema 校验

### 流式生成

- `generatePlanStream` 逐场景推送 SSE 事件（gapReport → scene* → timeline → done）
- 前端 fallback 链：streaming → non-streaming → demo fixture

### Schema 校验

- 所有 AI 输出在到达 UI 前经过 Zod schema 双重校验
- provider 输出侧和 pipeline 入口侧各执行一次 parse
- 类型由 `z.infer` 从 schema 自动推导，无手动维护的重复定义

### Demo 模式

- Mock provider 是确定性实现，不依赖外部 API
- 基于 `demoCases` 数据做结构变换，用于本地开发和端到端测试
- 真实 provider 使用 OpenAI-compatible API（`response_format: json_object`，temperature 0.2）

## 未实现（P1 / 未来）

以下能力**未在 Sprint 1 中实现**，不作为 demo 的声称：

| 能力 | 状态 | 说明 |
|------|------|------|
| 语义内容理解 | 未实现 | 不理解画面内容含义（如识别物体、人脸、场景类型）。FFmpeg 仅提供结构特征分析，不含 CV/CLIP 推理 |
| RAG（检索增强生成） | 未实现 | 无向量数据库、无文档检索管线 |
| 多 Agent 编排 | 未实现 | 无多角色 Agent 协作，只有单 provider 调用 |
| 生产级视频输出 | 部分实现 / 受限 | 已实现 workflow job、Remotion fallback、预览/下载 artifact 与安全 render URL；不声称生产级自动成片质量、持久化队列或外部视频模型一定成功 |
| 实时协作 | 未实现 | 单用户工作流，无多人编辑能力 |
| 自动素材采集 | 未实现 | 素材由用户提供，不自动抓取网络资源 |

## Schema 占位字段（P1）

以下字段已存在于 schema 中，作为前向兼容的占位符，当前 pipeline 不消费：

| 字段 | 位置 | 说明 |
|------|------|------|
| `MaterialAsset.audio?` | `packages/shared/src/schemas.ts` | 音频元数据占位，FFmpeg 分析数据通过 `AnalyzeSampleInput.audio` 传入 provider |
| `MaterialAsset.shots?` | `packages/shared/src/schemas.ts` | 镜头分类占位，FFmpeg 分析数据通过 `AnalyzeSampleInput.shotClassifications` 传入 provider |
| `MaterialAsset.highlightScore?` | 未添加 | 与现有 `strength` 字段语义重叠，延迟到 matchAsset 支持多维评分时再添加 |
| `MaterialAsset.recommendedSegments?` | 未添加 | 与 `usableForSlotIds` 语义重叠，延迟到 buildTimeline 消费时间范围时再添加 |

## 已知限制

### Mock Provider

- **素材匹配**: 基于标签文本匹配（Jaccard overlap），不使用 ML 嵌入或语义相似度
- **缺口策略**: 基于规则的映射（score range → strategy），不基于学习或 LLM 推理
- **置信度**: `confidence` 值来自模板预设，不基于实际推理的不确定性估计

### Real Provider

- 依赖外部 OpenAI-compatible API 的可用性和响应质量
- prompt 模板较为简短，未包含 few-shot 示例或 chain-of-thought 引导
- JSON 输出依赖 `response_format: json_object` 和 `extractJson` fallback，极端情况下可能解析失败
- FFmpeg 分析数据（shot/audio/highlight）已注入 `explainabilityNotes`，但不直接影响 prompt 中的结构决策

### FFmpeg 分析层

- 需要 `ffmpeg` 和 `ffprobe` 在 PATH 中可用
- 镜头分类基于运动特征和时长的启发式规则，非 ML 模型
- 高光评分的因子权重（motionIntensity, audioPresence, visualVariety, positionBonus）为固定值
- 音频分析仅检测静音和能量分段，不识别语音内容或音乐类型

### Schema 层

- 模板类型有限（3 种），新增模板需要修改 `TemplateIdSchema` 枚举 + `templates.ts`
- 补全策略枚举固定（5 种 + direct_asset），扩展需要修改 `GapReportSchema` 和 `TimelineSceneSchema`

## Demo 与生产的区别

| 方面 | Demo 模式 | 生产模式 |
|------|-----------|----------|
| Provider | `mock`（确定性） | `openai-compatible`（调用外部 API） |
| 数据来源 | `demoCases` 硬编码 fixtures | 真实用户输入 + AI 生成 |
| 响应速度 | 即时（无网络调用） | 取决于 API 延迟 |
| 可复现性 | 100% 确定性 | 受 temperature 和模型版本影响 |
| FFmpeg 分析 | 输入被忽略（mock 不消费） | 真实分析数据注入 provider 上下文 |
