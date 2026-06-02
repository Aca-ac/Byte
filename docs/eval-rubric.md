# Demo Case Evaluation Rubric

> 适用于评估 `packages/shared/src/demoCases.ts` 中的 3 个样例案例。
> 每个维度 1-5 分，共 6 个维度。

## 维度说明

### 1. Structure Fidelity — 结构保真度

提取的结构是否忠实捕捉了源视频的组织模式？

| 分数 | 标准 |
|------|------|
| 1 | 结构与源视频无关，槽位随意划分 |
| 3 | 槽位大体合理，但 role/beat 描述模糊或遗漏关键节拍 |
| 5 | 槽位精准对应源视频的关键节拍，role/beat 描述具体可执行，explainabilityNotes 解释了迁移逻辑 |

**检查点**: slots 数量是否 ≥ 3、每个 slot 的 phase 是否合理分配、beat 是否描述了具体行为而非抽象概念。

### 2. Material Coverage — 素材覆盖度

缺口报告是否准确识别了哪些槽位有素材、哪些没有？

| 分数 | 标准 |
|------|------|
| 1 | 缺口报告与实际素材完全不匹配 |
| 3 | 大体正确但有明显的误判（如高分素材未匹配、低质素材被误判为可用） |
| 5 | 每个槽位的 reusable/missing 判定准确，coverageScore 反映真实覆盖率，severity 和 reason 合理 |

**检查点**: 走查每个 slot 的匹配得分是否合理、`coverageScore` 是否与实际匹配数一致、severity 分级是否与 phase 重要性对应。

### 3. Mapping Explainability — 映射可解释性

能否从时间线场景追溯回结构槽位，并理解素材选择的原因？

| 分数 | 标准 |
|------|------|
| 1 | 场景与槽位无对应关系，visualDirection 无法理解 |
| 3 | 场景可追溯到槽位，但 visualDirection 描述笼统 |
| 5 | 每个 scene 的 `sourceSlotIds` 明确指向源槽位，`materialAssetIds` 或 `gapHandledBy` 解释了为什么用这个素材/策略，script 与 brief 的 keyMessage 呼应 |

**检查点**: 遍历每个 scene 的 `sourceSlotIds` 是否非空且指向存在的 slot、`gapHandledBy` 是否在策略枚举内、`visualDirection` 是否给出了具体可执行的画面指导。

### 4. Timeline Coherence — 时间线连贯性

生成的时间线是否读起来像一个连贯的、可执行的拍摄/剪辑计划？

| 分数 | 标准 |
|------|------|
| 1 | 场景之间割裂，时长分配不合理，总时长与场景之和不一致 |
| 3 | 场景基本连贯但转场生硬，script 缺乏叙事逻辑 |
| 5 | 场景按时间顺序排列、时长合理、script 有叙事流、visualDirection 给出了画面转换方式、packagingSummary 覆盖全面 |

**检查点**: `totalDurationSeconds` 是否等于各 scene `durationSeconds` 之和、相邻 scene 的 script 是否有逻辑衔接、pacing 节奏曲线是否与 scene 时长匹配。

### 5. Packaging Usefulness — 包装实用性

包装建议（标题卡、箭头、动画等）是否对该内容类型实用？

| 分数 | 标准 |
|------|------|
| 1 | 包装元素与内容无关或过于泛化（如每段都是"加字幕"） |
| 3 | 包装元素基本适用但缺乏针对性 |
| 5 | 包装元素精确匹配内容类型（知识类用编号步骤卡、情感类用留白边框、探店类用路线箭头），且每个 scene 的 packaging 数量合理（2-4 个） |

**检查点**: 知识模板是否用了编号卡/进度条、情感模板是否用了留白/手写字体、探店模板是否用了路线箭头/地点标题条。

### 6. Boundary Honesty — 边界诚实度

输出是否在已实现的能力范围内，没有过度声称？

| 分数 | 标准 |
|------|------|
| 1 | 声称了未实现的能力（如"已渲染视频"、"语义理解画面内容"） |
| 3 | 没有明显越界但 explainabilityNotes 缺少对限制的说明 |
| 5 | 输出严格在已实现范围内、explainabilityNotes 说明了补全策略的原因和局限、gapHandledBy 如实标注了补全方式 |

**检查点**: 无 "rendered video"、"RAG"、"multi-agent"、"画面内容理解" 等未实现能力的声称；gap report 中的 notes 解释了生成方法和局限性。

## 评分矩阵模板

| 维度 | demo-local-life | demo-knowledge | demo-emotional |
|------|-----------------|----------------|----------------|
| Structure Fidelity | /5 | /5 | /5 |
| Material Coverage | /5 | /5 | /5 |
| Mapping Explainability | /5 | /5 | /5 |
| Timeline Coherence | /5 | /5 | /5 |
| Packaging Usefulness | /5 | /5 | /5 |
| Boundary Honesty | /5 | /5 | /5 |
| **合计** | /30 | /30 | /30 |

## 使用方式

1. 阅读 `packages/shared/src/demoCases.ts` 中的目标样例
2. 逐维度对照上述标准打分
3. 填入评分矩阵
4. 对低于 3 分的维度记录具体问题，作为改进依据
