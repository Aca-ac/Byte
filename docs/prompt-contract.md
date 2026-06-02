# Prompt Contract & Validation Pipeline

> Schema 单一真相源: [`packages/shared/src/schemas.ts`](../packages/shared/src/schemas.ts)
> 协议变更流程: [`structure-protocol.md`](./structure-protocol.md)

## Provider 接口

所有 AI provider（真实或 mock）必须实现 `AiProvider` 接口（定义在 `apps/api/src/providers/types.ts`）。

```typescript
export interface AiProvider {
  name: string;
  analyzeSample(input: AnalyzeSampleInput): Promise<ViralStructure>;
  generatePlan(input: GeneratePlanInput): Promise<GeneratePlanOutput>;
  generatePlanStream?(input: GeneratePlanInput): AsyncIterable<GeneratePlanStreamChunk>;
  adjustPlan?(input: AdjustPlanInput): Promise<GeneratePlanOutput>;
}
```

### Step 1: analyzeSample — 结构提取

分析样本视频的元数据和 FFmpeg 分析数据，产出结构骨架。

**输入** `AnalyzeSampleInput`:

| 字段 | 类型 | 说明 |
|------|------|------|
| `sampleName` | `string` | 样本视频名称 |
| `templateId` | `TemplateId` | 模板类型枚举 |
| `durationSeconds` | `number?` | 可选时长 |
| `videoMetadata` | `VideoMetadata?` | ffprobe 提取的元数据 |
| `sceneBoundaries` | `SceneBoundary[]?` | FFmpeg scene detection 结果 |
| `audio` | `AudioAnalysisResult?` | 静音检测和能量分段 |
| `shotClassifications` | `ShotClassification[]?` | 镜头类型分类 |
| `highlights` | `HighlightScore[]?` | 高光评分 |
| `recommendations` | `SegmentRecommendation[]?` | 片段推荐 |

**输出**: `ViralStructure` — 包含 slots、pacing、style 等结构信息。

### Step 2: generatePlan — 缺口分析与时间线生成

结合用户意图（brief）、可用素材（materials）和结构骨架，产出缺口报告和可执行时间线。

**输入** `GeneratePlanInput`:

| 字段 | 类型 | 说明 |
|------|------|------|
| `structure` | `ViralStructure` | 样本视频的结构拆解 |
| `brief` | `ContentBrief` | 用户主题意图 |
| `materials` | `MaterialAsset[]` | 用户提供的素材列表 |
| `options` | `GenerationOptions` | 生成参数（节奏、字幕密度等） |

**输出** `GeneratePlanOutput`:

| 字段 | 类型 | 说明 |
|------|------|------|
| `gapReport` | `GapReport` | 素材缺口分析 |
| `timeline` | `GeneratedTimeline` | 可执行拍摄时间线 |

### Step 3: adjustPlan — 人工调整（可选）

根据用户调整参数重新生成计划。

**输入** `AdjustPlanInput`: `GeneratePlanInput` + `Adjustments`

**输出**: 同 `GeneratePlanOutput`

## Prompt 模板

> 源码: `apps/api/src/providers/openAiCompatibleProvider.ts`

### System Prompt

```
You are a video structure transfer engine. Return strict JSON only. Do not claim rendered video output.
```

### analyzeSample User Prompt

```
Analyze this sample video metadata and return a ViralStructure JSON object.
sampleName: <value>
templateId: <value>
durationSeconds: <value or "unknown">
Required fields: id, title, templateId, sourceVideoName, sampleSummary, durationSeconds, slots, pacing, style, explainabilityNotes.
```

### generatePlan User Prompt

```
Generate a short-video transfer plan from the following structure, brief, materials, and options.
Return JSON with exactly two top-level keys: gapReport and timeline.
<JSON.stringify(input, null, 2)>
```

### 调参设置

| 参数 | 值 | 说明 |
|------|------|------|
| `temperature` | `0.2` | 低温度保证输出稳定 |
| `response_format` | `{ type: "json_object" }` | 强制 JSON 输出 |
| JSON 提取 | `extractJson` 辅助函数 | 支持原始 JSON、fenced code block、brace 提取三级 fallback |

## Mock Provider 逻辑

> 源码: `apps/api/src/providers/mockProvider.ts`

Mock provider 是确定性实现，不调用外部 API，用于本地开发和测试。

### pickStructure — 结构选取

按 `templateId` 从 `demoCases` 中匹配结构模板。找不到时回退到 `demoCases[0]`。用用户输入覆盖 `id`、`sourceVideoName`、`durationSeconds`。集成 FFmpeg 分析数据到 `explainabilityNotes`。

### rankMaterialsForSlot — 素材匹配评分

对每个 (slot, asset) 对计算适配度得分（0~1），返回排序后的匹配列表。

| 维度 | 权重 | 判定条件 |
|------|------|----------|
| `explicitSlot` | 0.35 | 素材的 `usableForSlotIds` 显式包含该槽位 |
| `tagOverlap` | 0.30 | 素材标签与槽位 role/beat/visualNeed 的 Jaccard 重叠度 |
| `typeMatch` | 0.20 | 素材类型在槽位的 `requiredAssetTypes` 中 |
| `strength` | 0.15 | 素材自身质量分 |

### buildGapReport — 缺口报告生成

| 判定 | 条件 |
|------|------|
| 可复用 | 匹配得分 ≥ 0.55 |
| 缺口 | 得分 < 0.55，附带 `suggestedStrategy` |

`coverageScore` = 各槽位最高分之和 / 总槽位数

### selectStrategy — 补全策略决策

| 条件 | 推荐策略 |
|------|----------|
| 得分 ≥ 0.70 | `reuse` — 直接复用 |
| 得分 ≥ 0.40 且为视觉素材 | `packaging` — 包装增强 |
| 有文案素材且得分 ≥ 0.25 | `copywriting` — 文案填充 |
| hook/setup 阶段 | `packaging` — 标题卡替代 |
| development/proof 阶段 | `reorder` — 调整顺序 |
| 兜底 | `reuse` — 裁剪/缩放复用 |

### buildTimeline — 时间线生成

将结构槽位转换为可执行的 TimelineScene：

- **有匹配素材**: 直接使用，`gapHandledBy = "direct_asset"`
- **无匹配素材**: 用补全策略填充 `visualDirection`，`gapHandledBy` = 策略名

节奏调整乘数: `fast ×0.78` / `slow ×1.22`

## Zod 双重校验门

> 源码: `apps/api/src/pipeline/generate.ts`

pipeline 层在 provider 输入和输出两侧都执行 Zod 校验，形成**双重校验门**：

```
HTTP 请求
  → validate inputs (ViralStructureSchema, ContentBriefSchema, MaterialAssetSchema, GenerationOptionsSchema)
    → provider.generatePlan()
      → validate outputs (GapReportSchema, GeneratedTimelineSchema)
        → HTTP 响应
```

### 校验规则

| 边界 | 校验内容 |
|------|----------|
| 输入侧 | `ViralStructureSchema.parse(structure)`, `ContentBriefSchema.parse(brief)`, 每个 material 逐个 `MaterialAssetSchema.parse()`, `GenerationOptionsSchema.parse(options)` |
| 输出侧 | `GapReportSchema.parse(gapReport)`, `GeneratedTimelineSchema.parse(timeline)` |
| analyzeSample | `ViralStructureSchema.parse()` 校验 provider 返回值 |

### 不变量

1. **sourceSlotIds 非空**: 每个 TimelineScene 必须 `sourceSlotIds.min(1)`，确保每个生成场景可追溯到源结构槽位。合约测试 (`contracts.test.ts`) 验证了空数组会被拒绝。
2. **UI 前校验**: 所有数据到达 UI 状态前必须经过 Zod parse，不允许绕过。
3. **schema 是唯一真相源**: 类型由 `z.infer` 从 schema 推导，不手动维护重复类型定义。
