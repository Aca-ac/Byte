# Prompt Fixture: Old Town Food Walk → Campus Night Market

> Template: `local-life-record`
> Demo case: `demo-local-life` (from `packages/shared/src/demoCases.ts`)

## Input

**Source video**: `old-town-food-walk.mp4` (31 seconds)
**Template**: `local-life-record`
**Content brief**:
```json
{
  "id": "brief-campus-night-market",
  "templateId": "local-life-record",
  "title": "把校园夜市拍出家乡烟火气",
  "audience": "喜欢生活记录和城市散步的大学生",
  "goal": "让观众产生想去逛一次的兴趣",
  "keyMessage": "夜市最动人的不是摊位多，而是放学后一起慢下来。",
  "sourceText": "校园夜市、烤冷面、旧操场、下课人群、朋友同行",
  "constraints": ["不要过度商业化", "强调真实生活感"]
}
```

**Materials**:
```json
[
  {
    "id": "asset-night-sign",
    "type": "image",
    "label": "夜市入口照片",
    "description": "校园夜市入口招牌和人群",
    "tags": ["入口", "招牌", "人群"],
    "usableForSlotIds": ["slot-local-hook"],
    "strength": 0.86
  },
  {
    "id": "asset-food-closeup",
    "type": "video",
    "label": "烤冷面特写",
    "description": "摊主制作烤冷面的近景视频",
    "tags": ["食物", "特写", "手作"],
    "usableForSlotIds": ["slot-local-detail"],
    "strength": 0.91
  },
  {
    "id": "asset-copy-note",
    "type": "text",
    "label": "情绪文案",
    "description": "下课后和朋友慢慢走的短句",
    "tags": ["情绪", "朋友", "夜晚"],
    "usableForSlotIds": ["slot-local-cta"],
    "strength": 0.72
  }
]
```

## Step 1: Video Understanding Output (MiMo)

```json
{
  "id": "vu-old-town-food-walk-001",
  "sampleName": "old-town-food-walk.mp4",
  "analyzedAt": "2026-06-07T10:00:00Z",
  "durationSeconds": 31,
  "scenes": [
    {
      "sceneIndex": 0,
      "startTimeSeconds": 0,
      "endTimeSeconds": 5.2,
      "description": "街口远景，招牌亮灯，人群缓慢走动，环境声先入",
      "objects": ["招牌", "街灯", "人群"],
      "actions": ["行走", "驻足"],
      "onScreenText": [],
      "shotType": "wide"
    },
    {
      "sceneIndex": 1,
      "startTimeSeconds": 5.2,
      "endTimeSeconds": 12.8,
      "description": "沿路线推进，路牌、门脸、排队镜头，行走路径清晰",
      "objects": ["路牌", "门脸", "排队人群"],
      "actions": ["走路", "排队", "指路"],
      "onScreenText": ["路线箭头"],
      "shotType": "motion"
    },
    {
      "sceneIndex": 2,
      "startTimeSeconds": 12.8,
      "endTimeSeconds": 25.1,
      "description": "食物特写密集展示，摊主手部动作，食物翻转瞬间",
      "objects": ["烤冷面", "调料", "摊主手"],
      "actions": ["翻面", "加料", "装盘"],
      "onScreenText": ["卖点卡片"],
      "shotType": "close_up"
    },
    {
      "sceneIndex": 3,
      "startTimeSeconds": 25.1,
      "endTimeSeconds": 31,
      "description": "夜景空镜，人物背影渐远，音乐降低，情绪收束",
      "objects": ["夜景", "背影"],
      "actions": ["渐行渐远"],
      "onScreenText": [],
      "shotType": "wide"
    }
  ],
  "overallSummary": "视频以街口远景钩子开场，沿路线推进到店铺细节，用食物特写建立沉浸感，最后以夜景空镜和人物背影收束情绪。整体节奏从快到慢，符合生活探店的烟火气风格。",
  "styleNotes": [
    "模板类型: local-life-record",
    "总时长: 31s",
    "烟火气风格，真实感强",
    "中文字幕叠加增强信息传递",
    "节奏曲线呈波浪形，hook 和 cta 处节奏变化明显"
  ],
  "detectedStructure": {
    "estimatedPhases": ["hook", "development", "proof", "cta"],
    "rhythmPattern": "balanced",
    "dominantShotTypes": ["wide", "motion", "close_up"]
  },
  "processingNotes": [
    "检测到 4 个主要场景段落",
    "镜头类型分布: wide(2), motion(1), close_up(1)",
    "音频: 有环境声，无明显人声旁白"
  ]
}
```

## Step 2: Structure Analysis Output (MiMo → ViralStructure)

```json
{
  "id": "structure-local-life-001",
  "title": "老街烟火气探店结构",
  "templateId": "local-life-record",
  "sourceVideoName": "old-town-food-walk.mp4",
  "sampleSummary": "用街口声画钩子开场，沿路线推进到店铺细节，再用人物评价完成情绪收束。",
  "durationSeconds": 31,
  "slots": [
    {
      "id": "slot-local-hook",
      "phase": "hook",
      "role": "地点钩子",
      "beat": "三秒内给出街口、招牌或一句强记忆点",
      "targetDurationSeconds": 3,
      "visualNeed": "街口远景或标志性招牌",
      "requiredAssetTypes": ["video", "image"],
      "packaging": ["大标题条", "地点字幕"],
      "audioCue": "环境声先入",
      "confidence": 0.87
    },
    {
      "id": "slot-local-route",
      "phase": "development",
      "role": "路线展开",
      "beat": "用 2 到 3 个移动镜头建立行走路径",
      "targetDurationSeconds": 10,
      "visualNeed": "路牌、门脸、排队或走路镜头",
      "requiredAssetTypes": ["video"],
      "packaging": ["路线箭头", "短字幕"],
      "audioCue": "节奏轻快",
      "confidence": 0.81
    },
    {
      "id": "slot-local-detail",
      "phase": "proof",
      "role": "细节特写",
      "beat": "用特写证明值得去的原因",
      "targetDurationSeconds": 12,
      "visualNeed": "食物、手作、人物互动或店内细节",
      "requiredAssetTypes": ["video", "image"],
      "packaging": ["卖点卡片", "局部放大"],
      "confidence": 0.84
    },
    {
      "id": "slot-local-cta",
      "phase": "cta",
      "role": "情绪收束",
      "beat": "用一句可转发的生活感总结收尾",
      "targetDurationSeconds": 6,
      "visualNeed": "空镜、夜景或人物背影",
      "requiredAssetTypes": ["video", "image", "text"],
      "packaging": ["低密度字幕", "封面候选文案"],
      "audioCue": "音乐降低",
      "confidence": 0.79
    }
  ],
  "pacing": {
    "averageShotSeconds": 2.8,
    "rhythmCurve": [
      { "atSecond": 0, "intensity": 0.82, "note": "强地点钩子" },
      { "atSecond": 12, "intensity": 0.58, "note": "路线变慢，建立沉浸感" },
      { "atSecond": 23, "intensity": 0.76, "note": "细节密集展示" },
      { "atSecond": 31, "intensity": 0.38, "note": "情绪收束" }
    ]
  },
  "style": {
    "toneKeywords": ["烟火气", "真实", "轻种草"],
    "subtitleDensity": "medium",
    "packagingTags": ["地点标题条", "路线箭头", "卖点卡片"]
  },
  "explainabilityNotes": [
    "结构核心不是复制店铺内容，而是迁移街口钩子、路线推进、细节证明、情绪收束的组织方式。",
    "如果缺少移动镜头，可以用地图感标题条和静态素材轻推镜头补足路线感。"
  ]
}
```

## Step 3: Material Understanding Output (DeepSeek)

```json
{
  "id": "mu-structure-local-life-001",
  "analyzedMaterials": [
    {
      "assetId": "asset-night-sign",
      "slotId": "slot-local-hook",
      "relevanceScore": 0.86,
      "reasoning": "夜市入口照片 → 地点钩子 (explicit slot match, tag overlap: 入口/招牌/人群 vs 地点钩子)",
      "suggestedUse": "直接用于地点钩子场景"
    },
    {
      "assetId": "asset-food-closeup",
      "slotId": "slot-local-detail",
      "relevanceScore": 0.91,
      "reasoning": "烤冷面特写 → 细节特写 (explicit slot match, tag overlap: 食物/特写/手作 vs 细节特写)",
      "suggestedUse": "直接用于细节特写场景"
    },
    {
      "assetId": "asset-copy-note",
      "slotId": "slot-local-cta",
      "relevanceScore": 0.72,
      "reasoning": "情绪文案 → 情绪收束 (explicit slot match, type: text in requiredAssetTypes)",
      "suggestedUse": "直接用于情绪收束场景"
    }
  ],
  "coverageAssessment": "3/4 个槽位有合适素材，1 个槽位存在缺口",
  "coverageScore": 0.72,
  "materialGaps": [
    {
      "slotId": "slot-local-route",
      "slotRole": "路线展开",
      "reason": "缺少移动镜头类视频素材，仅有入口照片无法建立行走路径感"
    }
  ],
  "recommendations": [
    "路线展开槽位需要补充移动镜头素材",
    "可用入口照片配合地图感箭头和文字转场模拟路线感"
  ]
}
```

## Step 4: Transfer Plan Output (DeepSeek → GapReport + GeneratedTimeline)

**GapReport**:
```json
{
  "id": "gap-structure-local-life-001",
  "coverageScore": 0.72,
  "missingSlots": [
    {
      "slotId": "slot-local-route",
      "role": "路线展开",
      "severity": "medium",
      "reason": "缺少移动镜头类视频素材",
      "suggestedStrategy": "packaging"
    }
  ],
  "reusableAssets": [
    {
      "assetId": "asset-night-sign",
      "slotId": "slot-local-hook",
      "fitScore": 0.86,
      "rationale": "夜市入口照片 → 地点钩子 (tag overlap, explicit slot match)"
    },
    {
      "assetId": "asset-food-closeup",
      "slotId": "slot-local-detail",
      "fitScore": 0.91,
      "rationale": "烤冷面特写 → 细节特写 (tag overlap, explicit slot match)"
    },
    {
      "assetId": "asset-copy-note",
      "slotId": "slot-local-cta",
      "fitScore": 0.72,
      "rationale": "情绪文案 → 情绪收束 (explicit slot match, type match)"
    }
  ],
  "notes": [
    "覆盖率 0.72，3/4 槽位有直接素材匹配",
    "路线展开槽位用包装策略补足"
  ]
}
```

**GeneratedTimeline**:
```json
{
  "id": "timeline-campus-night-market",
  "title": "校园夜市烟火气时间线",
  "totalDurationSeconds": 31,
  "scenes": [
    {
      "id": "scene-local-1",
      "startSeconds": 0,
      "durationSeconds": 3,
      "title": "入口钩子",
      "script": "学校旁边这条夜市，最像放学后的家。",
      "visualDirection": "入口照片加轻微推近，叠加地点标题条。",
      "sourceSlotIds": ["slot-local-hook"],
      "materialAssetIds": ["asset-night-sign"],
      "packaging": ["地点标题条", "环境声先入"],
      "gapHandledBy": "direct_asset"
    },
    {
      "id": "scene-local-2",
      "startSeconds": 3,
      "durationSeconds": 10,
      "title": "路线补全",
      "script": "从旧操场拐出来，第一眼看到的不是摊位，是人慢下来的样子。",
      "visualDirection": "缺少行走视频，用入口图、地图感箭头和文字转场补路线。",
      "sourceSlotIds": ["slot-local-route"],
      "materialAssetIds": ["asset-night-sign"],
      "packaging": ["路线箭头", "短字幕"],
      "gapHandledBy": "packaging"
    },
    {
      "id": "scene-local-3",
      "startSeconds": 13,
      "durationSeconds": 12,
      "title": "细节证明",
      "script": "烤冷面翻起来的那一下，比任何滤镜都热闹。",
      "visualDirection": "食物特写视频做节奏点，局部放大摊主手部动作。",
      "sourceSlotIds": ["slot-local-detail"],
      "materialAssetIds": ["asset-food-closeup"],
      "packaging": ["卖点卡片", "局部放大"],
      "gapHandledBy": "direct_asset"
    },
    {
      "id": "scene-local-4",
      "startSeconds": 25,
      "durationSeconds": 6,
      "title": "情绪收束",
      "script": "下课后的十分钟，也可以是今天最松弛的地方。",
      "visualDirection": "用入口夜景图降速，字幕留白收尾。",
      "sourceSlotIds": ["slot-local-cta"],
      "materialAssetIds": ["asset-copy-note"],
      "packaging": ["低密度字幕", "封面候选文案"],
      "gapHandledBy": "copywriting"
    }
  ],
  "packagingSummary": ["地点标题条", "路线箭头", "卖点卡片", "低密度字幕"],
  "validationNotes": [
    "时间线覆盖原结构四个槽位",
    "路线镜头缺口由包装和文案补足"
  ]
}
```

## Step 5: Seedance Prompt Construction

Scene 1 (hook):
```
学校旁边这条夜市，最像放学后的家。

视觉方向: 入口照片加轻微推近，叠加地点标题条。
包装: 地点标题条, 环境声先入
```

Scene 2 (development, gap: packaging):
```
从旧操场拐出来，第一眼看到的不是摊位，是人慢下来的样子。

视觉方向: 缺少行走视频，用入口图、地图感箭头和文字转场补路线。
包装: 路线箭头, 短字幕
```

Scene 3 (proof):
```
烤冷面翻起来的那一下，比任何滤镜都热闹。

视觉方向: 食物特写视频做节奏点，局部放大摊主手部动作。
包装: 卖点卡片, 局部放大
```

Scene 4 (cta, gap: copywriting):
```
下课后的十分钟，也可以是今天最松弛的地方。

视觉方向: 用入口夜景图降速，字幕留白收尾。
包装: 低密度字幕, 封面候选文案
```
