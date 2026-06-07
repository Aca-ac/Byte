# Prompt Fixture: Career Skill Blind Box → AI Resume Optimization

> Template: `knowledge-explainer`
> Demo case: `demo-knowledge` (from `packages/shared/src/demoCases.ts`)

## Input

**Source video**: `career-tip-card.mp4` (42 seconds)
**Template**: `knowledge-explainer`
**Content brief**:
```json
{
  "id": "brief-ai-resume",
  "templateId": "knowledge-explainer",
  "title": "AI 简历优化的三个误区",
  "audience": "准备实习和校招的学生",
  "goal": "让观众保存一套可执行的简历修改流程",
  "keyMessage": "AI 不是帮你写得更满，而是帮你把证据链写清楚。",
  "sourceText": "简历、实习、项目经历、STAR 法则、AI 改写",
  "constraints": ["不要夸大 AI 能力", "强调可操作步骤"]
}
```

**Materials**:
```json
[
  {
    "id": "asset-resume-screen",
    "type": "image",
    "label": "简历截图",
    "description": "打码后的项目经历简历截图",
    "tags": ["简历", "截图", "项目"],
    "usableForSlotIds": ["slot-knowledge-myth", "slot-knowledge-steps"],
    "strength": 0.83
  },
  {
    "id": "asset-step-copy",
    "type": "text",
    "label": "三步法文案",
    "description": "动作、结果、证据三步说明",
    "tags": ["步骤", "文案", "方法论"],
    "usableForSlotIds": ["slot-knowledge-steps", "slot-knowledge-cta"],
    "strength": 0.88
  }
]
```

## Step 1: Video Understanding Output (MiMo)

```json
{
  "id": "vu-career-tip-card-001",
  "sampleName": "career-tip-card.mp4",
  "analyzedAt": "2026-06-07T10:00:00Z",
  "durationSeconds": 42,
  "scenes": [
    {
      "sceneIndex": 0,
      "startTimeSeconds": 0,
      "endTimeSeconds": 4.5,
      "description": "大字问题卡开场，背景虚化，反直觉问题制造停留",
      "objects": ["标题卡", "问题文字"],
      "actions": ["文字弹出"],
      "onScreenText": ["为什么 AI 改过的简历反而更像模板？"],
      "shotType": "close_up"
    },
    {
      "sceneIndex": 1,
      "startTimeSeconds": 4.5,
      "endTimeSeconds": 13.2,
      "description": "简历截图局部放大，红线标出空泛表述，误区对比展示",
      "objects": ["简历截图", "红线标注"],
      "actions": ["局部放大", "划线标注"],
      "onScreenText": ["常见误区", "对比标签"],
      "shotType": "detail"
    },
    {
      "sceneIndex": 2,
      "startTimeSeconds": 13.2,
      "endTimeSeconds": 34.8,
      "description": "三张编号卡依次进入，每张卡对应一个可执行步骤",
      "objects": ["编号卡片", "步骤说明"],
      "actions": ["卡片进入", "步骤展示"],
      "onScreenText": ["第一步", "第二步", "第三步"],
      "shotType": "medium"
    },
    {
      "sceneIndex": 3,
      "startTimeSeconds": 34.8,
      "endTimeSeconds": 42,
      "description": "清单页收束，强调收藏，行动号召",
      "objects": ["清单卡片", "收藏按钮"],
      "actions": ["清单展示"],
      "onScreenText": ["收藏提示"],
      "shotType": "close_up"
    }
  ],
  "overallSummary": "视频以反直觉问题开场制造停留，用简历截图对比展示误区，通过三张编号卡拆解可执行步骤，最后以清单收束引导收藏。结构清晰，节奏快，信息密度高，符合知识科普风格。",
  "styleNotes": [
    "模板类型: knowledge-explainer",
    "总时长: 42s",
    "清晰、职场、可保存风格",
    "高密度字幕叠加",
    "节奏曲线: 问题开场最强，步骤推进最快"
  ],
  "detectedStructure": {
    "estimatedPhases": ["hook", "setup", "development", "cta"],
    "rhythmPattern": "fast_cut",
    "dominantShotTypes": ["close_up", "detail", "medium"]
  },
  "processingNotes": [
    "检测到 4 个主要场景段落",
    "镜头类型分布: close_up(2), detail(1), medium(1)",
    "字幕密度高，信息传递为主"
  ]
}
```

## Step 2: Structure Analysis Output (MiMo → ViralStructure)

```json
{
  "id": "structure-knowledge-001",
  "title": "职场知识盲盒结构",
  "templateId": "knowledge-explainer",
  "sourceVideoName": "career-tip-card.mp4",
  "sampleSummary": "先抛出一个反直觉问题，再用误区和步骤拆解建立可信度，最后给可执行清单。",
  "durationSeconds": 42,
  "slots": [
    {
      "id": "slot-knowledge-hook",
      "phase": "hook",
      "role": "知识盲盒开场",
      "beat": "用一个反直觉问题制造停留",
      "targetDurationSeconds": 4,
      "visualNeed": "讲述者正脸、屏幕录制或标题卡",
      "requiredAssetTypes": ["video", "text"],
      "packaging": ["大字问题卡", "进度条"],
      "confidence": 0.9
    },
    {
      "id": "slot-knowledge-myth",
      "phase": "setup",
      "role": "误区反转",
      "beat": "指出用户常见做法为什么低效",
      "targetDurationSeconds": 9,
      "visualNeed": "错误示例、对比画面或文字卡",
      "requiredAssetTypes": ["image", "text"],
      "packaging": ["红色划线", "对比标签"],
      "confidence": 0.84
    },
    {
      "id": "slot-knowledge-steps",
      "phase": "development",
      "role": "步骤拆解",
      "beat": "给出 3 个可复用步骤",
      "targetDurationSeconds": 21,
      "visualNeed": "步骤卡片、屏幕录制或讲述者补充",
      "requiredAssetTypes": ["video", "image", "text"],
      "packaging": ["编号卡片", "关键词高亮"],
      "confidence": 0.88
    },
    {
      "id": "slot-knowledge-cta",
      "phase": "cta",
      "role": "行动总结",
      "beat": "用一句话总结可保存动作",
      "targetDurationSeconds": 8,
      "visualNeed": "总结卡或清单页",
      "requiredAssetTypes": ["image", "text"],
      "packaging": ["清单卡片", "收藏提示"],
      "confidence": 0.82
    }
  ],
  "pacing": {
    "averageShotSeconds": 2.1,
    "rhythmCurve": [
      { "atSecond": 0, "intensity": 0.9, "note": "问题强开场" },
      { "atSecond": 10, "intensity": 0.72, "note": "误区解释" },
      { "atSecond": 30, "intensity": 0.8, "note": "步骤快速推进" },
      { "atSecond": 42, "intensity": 0.5, "note": "清单收束" }
    ]
  },
  "style": {
    "toneKeywords": ["清晰", "职场", "可保存"],
    "subtitleDensity": "high",
    "packagingTags": ["大字标题", "编号步骤", "进度条"]
  },
  "explainabilityNotes": [
    "迁移重点是问题、误区、步骤、行动四段式，不依赖原视频具体知识点。",
    "缺少真人素材时，可用标题卡、步骤卡和屏幕录制替代口播镜头。"
  ]
}
```

## Step 3: Material Understanding Output (DeepSeek)

```json
{
  "id": "mu-structure-knowledge-001",
  "analyzedMaterials": [
    {
      "assetId": "asset-resume-screen",
      "slotId": "slot-knowledge-myth",
      "relevanceScore": 0.83,
      "reasoning": "简历截图 → 误区反转 (explicit slot match, tag overlap: 简历/截图/项目 vs 误区反转)",
      "suggestedUse": "直接用于误区反转场景，局部放大空泛表述"
    },
    {
      "assetId": "asset-resume-screen",
      "slotId": "slot-knowledge-steps",
      "relevanceScore": 0.75,
      "reasoning": "简历截图 → 步骤拆解 (explicit slot match,可用于展示改写前后对比)",
      "suggestedUse": "作为步骤拆解的辅助素材"
    },
    {
      "assetId": "asset-step-copy",
      "slotId": "slot-knowledge-steps",
      "relevanceScore": 0.88,
      "reasoning": "三步法文案 → 步骤拆解 (explicit slot match, tag overlap: 步骤/文案/方法论 vs 步骤拆解)",
      "suggestedUse": "直接用于步骤拆解场景"
    },
    {
      "assetId": "asset-step-copy",
      "slotId": "slot-knowledge-cta",
      "relevanceScore": 0.78,
      "reasoning": "三步法文案 → 行动总结 (explicit slot match, 可作为总结内容)",
      "suggestedUse": "直接用于行动总结场景"
    }
  ],
  "coverageAssessment": "3/4 个槽位有合适素材，1 个槽位存在缺口",
  "coverageScore": 0.68,
  "materialGaps": [
    {
      "slotId": "slot-knowledge-hook",
      "slotRole": "知识盲盒开场",
      "reason": "缺少真人口播或屏幕录制类视频素材，仅有图片和文案无法建立讲述者信任感"
    }
  ],
  "recommendations": [
    "知识盲盒开场槽位需要补充视频素材",
    "可用大字问题卡配合简历截图虚化背景替代真人口播"
  ]
}
```

## Step 4: Transfer Plan Output (DeepSeek → GapReport + GeneratedTimeline)

**GapReport**:
```json
{
  "id": "gap-structure-knowledge-001",
  "coverageScore": 0.68,
  "missingSlots": [
    {
      "slotId": "slot-knowledge-hook",
      "role": "知识盲盒开场",
      "severity": "high",
      "reason": "缺少真人口播或屏幕录制类视频素材",
      "suggestedStrategy": "packaging"
    }
  ],
  "reusableAssets": [
    {
      "assetId": "asset-resume-screen",
      "slotId": "slot-knowledge-myth",
      "fitScore": 0.83,
      "rationale": "简历截图 → 误区反转 (explicit slot match, tag overlap)"
    },
    {
      "assetId": "asset-step-copy",
      "slotId": "slot-knowledge-steps",
      "fitScore": 0.88,
      "rationale": "三步法文案 → 步骤拆解 (explicit slot match, tag overlap)"
    },
    {
      "assetId": "asset-step-copy",
      "slotId": "slot-knowledge-cta",
      "fitScore": 0.78,
      "rationale": "三步法文案 → 行动总结 (explicit slot match)"
    }
  ],
  "notes": [
    "覆盖率 0.68，0/4 槽位有直接视频素材匹配",
    "知识盲盒开场用包装策略补足"
  ]
}
```

**GeneratedTimeline**:
```json
{
  "id": "timeline-ai-resume",
  "title": "AI 简历优化知识盲盒时间线",
  "totalDurationSeconds": 42,
  "scenes": [
    {
      "id": "scene-knowledge-1",
      "startSeconds": 0,
      "durationSeconds": 4,
      "title": "反直觉开场",
      "script": "为什么 AI 改过的简历，反而更像模板？",
      "visualDirection": "大字问题卡，背景用简历截图虚化。",
      "sourceSlotIds": ["slot-knowledge-hook"],
      "materialAssetIds": ["asset-resume-screen"],
      "packaging": ["大字问题卡", "进度条"],
      "gapHandledBy": "packaging"
    },
    {
      "id": "scene-knowledge-2",
      "startSeconds": 4,
      "durationSeconds": 9,
      "title": "误区反转",
      "script": "问题不是写得不够高级，而是项目证据链不够清楚。",
      "visualDirection": "简历截图局部放大，红线标出空泛表述。",
      "sourceSlotIds": ["slot-knowledge-myth"],
      "materialAssetIds": ["asset-resume-screen"],
      "packaging": ["红色划线", "对比标签"],
      "gapHandledBy": "direct_asset"
    },
    {
      "id": "scene-knowledge-3",
      "startSeconds": 13,
      "durationSeconds": 21,
      "title": "三步拆解",
      "script": "第一写清动作，第二补上结果，第三给出可验证证据。",
      "visualDirection": "三张编号卡依次进入，每张卡对应一句短解释。",
      "sourceSlotIds": ["slot-knowledge-steps"],
      "materialAssetIds": ["asset-step-copy"],
      "packaging": ["编号卡片", "关键词高亮"],
      "gapHandledBy": "copywriting"
    },
    {
      "id": "scene-knowledge-4",
      "startSeconds": 34,
      "durationSeconds": 8,
      "title": "行动总结",
      "script": "下次别让 AI 直接重写，先让它追问你的证据。",
      "visualDirection": "清单页收束，强调收藏。",
      "sourceSlotIds": ["slot-knowledge-cta"],
      "materialAssetIds": ["asset-step-copy"],
      "packaging": ["清单卡片", "收藏提示"],
      "gapHandledBy": "direct_asset"
    }
  ],
  "packagingSummary": ["大字问题卡", "红色划线", "编号卡片", "清单卡片"],
  "validationNotes": [
    "四段式知识结构完整迁移",
    "缺少真人口播时使用图文卡片补足"
  ]
}
```

## Step 5: Seedance Prompt Construction

Scene 1 (hook, gap: packaging):
```
为什么 AI 改过的简历，反而更像模板？

视觉方向: 大字问题卡，背景用简历截图虚化。
包装: 大字问题卡, 进度条
```

Scene 2 (setup):
```
问题不是写得不够高级，而是项目证据链不够清楚。

视觉方向: 简历截图局部放大，红线标出空泛表述。
包装: 红色划线, 对比标签
```

Scene 3 (development, gap: copywriting):
```
第一写清动作，第二补上结果，第三给出可验证证据。

视觉方向: 三张编号卡依次进入，每张卡对应一句短解释。
包装: 编号卡片, 关键词高亮
```

Scene 4 (cta):
```
下次别让 AI 直接重写，先让它追问你的证据。

视觉方向: 清单页收束，强调收藏。
包装: 清单卡片, 收藏提示
```
