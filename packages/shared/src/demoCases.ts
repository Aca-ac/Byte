import type {
  ContentBrief,
  GeneratedTimeline,
  MaterialAsset,
  ViralStructure,
} from "./schemas";

// ── Demo Case 数据契约 ────────────────────────────────────────
// 每个 DemoCase 是一个完整的「端到端样例」，包含：
//   structure  — 样本视频的结构拆解（AI 分析产物）
//   brief      — 用户的主题意图（模拟用户输入）
//   materials  — 用户提供的素材列表（模拟用户上传）
//   timeline   — 最终生成的拍摄时间线（期望输出）
//
// 这四层数据构成一条完整的 pipeline 验证链：
//   brief + materials + structure → generatePlan → timeline + gapReport
//
// 新增样例时，确保 structure / brief / materials / timeline 互相引用一致。

interface DemoCase {
  id: string;
  label: string;
  structure: ViralStructure;
  brief: ContentBrief;
  materials: MaterialAsset[];
  timeline: GeneratedTimeline;
}

// ── 样例 1: 家乡记录 / 生活探店 ──────────────────────────────
// 源视频: 老街烟火气探店 → 迁移目标: 校园夜市
// 结构核心: 地点钩子 → 路线展开 → 细节特写 → 情绪收束
// 素材缺口: 路线槽位缺移动镜头，用包装（路线箭头 + 文案）补足

const localLifeStructure: ViralStructure = {
  id: "structure-local-life-001",
  title: "老街烟火气探店结构",
  templateId: "local-life-record",
  sourceVideoName: "old-town-food-walk.mp4",
  sampleSummary:
    "用街口声画钩子开场，沿路线推进到店铺细节，再用人物评价完成情绪收束。",
  durationSeconds: 31,
  slots: [
    {
      id: "slot-local-hook",
      phase: "hook",
      role: "地点钩子",
      beat: "三秒内给出街口、招牌或一句强记忆点",
      targetDurationSeconds: 3,
      visualNeed: "街口远景或标志性招牌",
      requiredAssetTypes: ["video", "image"],
      packaging: ["大标题条", "地点字幕"],
      audioCue: "环境声先入",
      confidence: 0.87,
    },
    {
      id: "slot-local-route",
      phase: "development",
      role: "路线展开",
      beat: "用 2 到 3 个移动镜头建立行走路径",
      targetDurationSeconds: 10,
      visualNeed: "路牌、门脸、排队或走路镜头",
      requiredAssetTypes: ["video"],
      packaging: ["路线箭头", "短字幕"],
      audioCue: "节奏轻快",
      confidence: 0.81,
    },
    {
      id: "slot-local-detail",
      phase: "proof",
      role: "细节特写",
      beat: "用特写证明值得去的原因",
      targetDurationSeconds: 12,
      visualNeed: "食物、手作、人物互动或店内细节",
      requiredAssetTypes: ["video", "image"],
      packaging: ["卖点卡片", "局部放大"],
      confidence: 0.84,
    },
    {
      id: "slot-local-cta",
      phase: "cta",
      role: "情绪收束",
      beat: "用一句可转发的生活感总结收尾",
      targetDurationSeconds: 6,
      visualNeed: "空镜、夜景或人物背影",
      requiredAssetTypes: ["video", "image", "text"],
      packaging: ["低密度字幕", "封面候选文案"],
      audioCue: "音乐降低",
      confidence: 0.79,
    },
  ],
  pacing: {
    averageShotSeconds: 2.8,
    rhythmCurve: [
      { atSecond: 0, intensity: 0.82, note: "强地点钩子" },
      { atSecond: 12, intensity: 0.58, note: "路线变慢，建立沉浸感" },
      { atSecond: 23, intensity: 0.76, note: "细节密集展示" },
      { atSecond: 31, intensity: 0.38, note: "情绪收束" },
    ],
  },
  style: {
    toneKeywords: ["烟火气", "真实", "轻种草"],
    subtitleDensity: "medium",
    packagingTags: ["地点标题条", "路线箭头", "卖点卡片"],
  },
  explainabilityNotes: [
    "结构核心不是复制店铺内容，而是迁移街口钩子、路线推进、细节证明、情绪收束的组织方式。",
    "如果缺少移动镜头，可以用地图感标题条和静态素材轻推镜头补足路线感。",
  ],
};

// ── 样例 2: 知识科普 / 职场技能 ──────────────────────────────
// 源视频: 职场技能盲盒 → 迁移目标: AI 简历优化
// 结构核心: 反直觉问题 → 误区反转 → 步骤拆解 → 行动总结
// 素材缺口: hook 槽位缺真人口播，用大字问题卡包装补足

const knowledgeStructure: ViralStructure = {
  id: "structure-knowledge-001",
  title: "职场知识盲盒结构",
  templateId: "knowledge-explainer",
  sourceVideoName: "career-tip-card.mp4",
  sampleSummary:
    "先抛出一个反直觉问题，再用误区和步骤拆解建立可信度，最后给可执行清单。",
  durationSeconds: 42,
  slots: [
    {
      id: "slot-knowledge-hook",
      phase: "hook",
      role: "知识盲盒开场",
      beat: "用一个反直觉问题制造停留",
      targetDurationSeconds: 4,
      visualNeed: "讲述者正脸、屏幕录制或标题卡",
      requiredAssetTypes: ["video", "text"],
      packaging: ["大字问题卡", "进度条"],
      confidence: 0.9,
    },
    {
      id: "slot-knowledge-myth",
      phase: "setup",
      role: "误区反转",
      beat: "指出用户常见做法为什么低效",
      targetDurationSeconds: 9,
      visualNeed: "错误示例、对比画面或文字卡",
      requiredAssetTypes: ["image", "text"],
      packaging: ["红色划线", "对比标签"],
      confidence: 0.84,
    },
    {
      id: "slot-knowledge-steps",
      phase: "development",
      role: "步骤拆解",
      beat: "给出 3 个可复用步骤",
      targetDurationSeconds: 21,
      visualNeed: "步骤卡片、屏幕录制或讲述者补充",
      requiredAssetTypes: ["video", "image", "text"],
      packaging: ["编号卡片", "关键词高亮"],
      confidence: 0.88,
    },
    {
      id: "slot-knowledge-cta",
      phase: "cta",
      role: "行动总结",
      beat: "用一句话总结可保存动作",
      targetDurationSeconds: 8,
      visualNeed: "总结卡或清单页",
      requiredAssetTypes: ["image", "text"],
      packaging: ["清单卡片", "收藏提示"],
      confidence: 0.82,
    },
  ],
  pacing: {
    averageShotSeconds: 2.1,
    rhythmCurve: [
      { atSecond: 0, intensity: 0.9, note: "问题强开场" },
      { atSecond: 10, intensity: 0.72, note: "误区解释" },
      { atSecond: 30, intensity: 0.8, note: "步骤快速推进" },
      { atSecond: 42, intensity: 0.5, note: "清单收束" },
    ],
  },
  style: {
    toneKeywords: ["清晰", "职场", "可保存"],
    subtitleDensity: "high",
    packagingTags: ["大字标题", "编号步骤", "进度条"],
  },
  explainabilityNotes: [
    "迁移重点是问题、误区、步骤、行动四段式，不依赖原视频具体知识点。",
    "缺少真人素材时，可用标题卡、步骤卡和屏幕录制替代口播镜头。",
  ],
};

// ── 样例 3: 情感共鸣 / 极简治愈 ─────────────────────────────
// 源视频: 深夜书桌 → 迁移目标: 雨天窗台
// 结构核心: 情绪问题 → 静物承接 → 短句递进 → 余味结尾
// 素材缺口: 多个槽位缺视频素材，用静态图片 + 呼吸感动画 + 文案补足

const emotionalMinimalStructure: ViralStructure = {
  id: "structure-emotional-001",
  title: "深夜独处极简治愈结构",
  templateId: "emotional-minimal",
  sourceVideoName: "late-night-desk.mp4",
  sampleSummary:
    "用一盏台灯的画面制造安静氛围，借静物和短句推进情绪，最后以留白收束余味。",
  durationSeconds: 25,
  slots: [
    {
      id: "slot-emotion-hook",
      phase: "hook",
      role: "情绪问题",
      beat: "用一个安静画面和一句短问制造停留",
      targetDurationSeconds: 4,
      visualNeed: "柔光静物、台灯或桌面俯拍",
      requiredAssetTypes: ["video", "image"],
      packaging: ["大字情绪卡", "极淡字幕"],
      audioCue: "环境音先入",
      confidence: 0.85,
    },
    {
      id: "slot-emotion-develop",
      phase: "development",
      role: "静物承接",
      beat: "用两到三个静物镜头缓慢推进情绪",
      targetDurationSeconds: 9,
      visualNeed: "茶杯、窗帘、窗外光影或雨滴",
      requiredAssetTypes: ["video", "image"],
      packaging: ["留白边框", "慢速渐显"],
      audioCue: "轻环境音持续",
      confidence: 0.78,
    },
    {
      id: "slot-emotion-proof",
      phase: "proof",
      role: "短句递进",
      beat: "用一句手写或字幕短句让情绪落地",
      targetDurationSeconds: 6,
      visualNeed: "手写字卡或极简字幕叠加",
      requiredAssetTypes: ["text", "image"],
      packaging: ["手写字体", "呼吸感动画"],
      confidence: 0.82,
    },
    {
      id: "slot-emotion-cta",
      phase: "cta",
      role: "余味结尾",
      beat: "用空镜和留白让观众自己接住情绪",
      targetDurationSeconds: 6,
      visualNeed: "空镜、模糊散景或慢速拉远",
      requiredAssetTypes: ["video", "image"],
      packaging: ["极低密度字幕", "封面候选"],
      audioCue: "声音渐隐",
      confidence: 0.76,
    },
  ],
  pacing: {
    averageShotSeconds: 3.2,
    rhythmCurve: [
      { atSecond: 0, intensity: 0.6, note: "安静入场" },
      { atSecond: 8, intensity: 0.45, note: "静物缓慢推进" },
      { atSecond: 16, intensity: 0.55, note: "短句轻触" },
      { atSecond: 25, intensity: 0.25, note: "余味留白" },
    ],
  },
  style: {
    toneKeywords: ["克制", "安静", "留白", "治愈"],
    subtitleDensity: "low",
    packagingTags: ["大字情绪卡", "手写字体", "留白边框"],
  },
  explainabilityNotes: [
    "结构核心是情绪节奏而非信息密度，用静物和短句制造共鸣空间。",
    "缺少视频素材时可用静态图片加呼吸感动画和文案补足情绪推进。",
  ],
};

// ── 样例集合导出 ──────────────────────────────────────────────
// 三个样例覆盖了全部模板类型，用于：
// 1. contracts.test.ts — 校验数据对 schema 的合法性
// 2. pipeline.test.ts  — 端到端生成流程验证
// 3. server.test.ts    — HTTP API 验证
// 4. web App.tsx       — UI 侧展示和交互

export const demoCases: DemoCase[] = [
  {
    id: "demo-local-life",
    label: "老街烟火气迁移到校园夜市",
    structure: localLifeStructure,
    brief: {
      id: "brief-campus-night-market",
      templateId: "local-life-record",
      title: "把校园夜市拍出家乡烟火气",
      audience: "喜欢生活记录和城市散步的大学生",
      goal: "让观众产生想去逛一次的兴趣",
      keyMessage: "夜市最动人的不是摊位多，而是放学后一起慢下来。",
      sourceText: "校园夜市、烤冷面、旧操场、下课人群、朋友同行",
      constraints: ["不要过度商业化", "强调真实生活感"],
    },
    materials: [
      {
        id: "asset-night-sign",
        type: "image",
        label: "夜市入口照片",
        description: "校园夜市入口招牌和人群",
        tags: ["入口", "招牌", "人群"],
        usableForSlotIds: ["slot-local-hook"],
        strength: 0.86,
      },
      {
        id: "asset-food-closeup",
        type: "video",
        label: "烤冷面特写",
        description: "摊主制作烤冷面的近景视频",
        tags: ["食物", "特写", "手作"],
        usableForSlotIds: ["slot-local-detail"],
        strength: 0.91,
      },
      {
        id: "asset-copy-note",
        type: "text",
        label: "情绪文案",
        description: "下课后和朋友慢慢走的短句",
        tags: ["情绪", "朋友", "夜晚"],
        usableForSlotIds: ["slot-local-cta"],
        strength: 0.72,
      },
    ],
    timeline: {
      id: "timeline-campus-night-market",
      title: "校园夜市烟火气时间线",
      totalDurationSeconds: 31,
      scenes: [
        {
          id: "scene-local-1",
          startSeconds: 0,
          durationSeconds: 3,
          title: "入口钩子",
          script: "学校旁边这条夜市，最像放学后的家。",
          visualDirection: "入口照片加轻微推近，叠加地点标题条。",
          sourceSlotIds: ["slot-local-hook"],
          materialAssetIds: ["asset-night-sign"],
          packaging: ["地点标题条", "环境声先入"],
          gapHandledBy: "direct_asset",
        },
        {
          id: "scene-local-2",
          startSeconds: 3,
          durationSeconds: 10,
          title: "路线补全",
          script: "从旧操场拐出来，第一眼看到的不是摊位，是人慢下来的样子。",
          visualDirection:
            "缺少行走视频，用入口图、地图感箭头和文字转场补路线。",
          sourceSlotIds: ["slot-local-route"],
          materialAssetIds: ["asset-night-sign"],
          packaging: ["路线箭头", "短字幕"],
          gapHandledBy: "packaging",
        },
        {
          id: "scene-local-3",
          startSeconds: 13,
          durationSeconds: 12,
          title: "细节证明",
          script: "烤冷面翻起来的那一下，比任何滤镜都热闹。",
          visualDirection: "食物特写视频做节奏点，局部放大摊主手部动作。",
          sourceSlotIds: ["slot-local-detail"],
          materialAssetIds: ["asset-food-closeup"],
          packaging: ["卖点卡片", "局部放大"],
          gapHandledBy: "direct_asset",
        },
        {
          id: "scene-local-4",
          startSeconds: 25,
          durationSeconds: 6,
          title: "情绪收束",
          script: "下课后的十分钟，也可以是今天最松弛的地方。",
          visualDirection: "用入口夜景图降速，字幕留白收尾。",
          sourceSlotIds: ["slot-local-cta"],
          materialAssetIds: ["asset-copy-note"],
          packaging: ["低密度字幕", "封面候选文案"],
          gapHandledBy: "copywriting",
        },
      ],
      packagingSummary: ["地点标题条", "路线箭头", "卖点卡片", "低密度字幕"],
      validationNotes: [
        "时间线覆盖原结构四个槽位",
        "路线镜头缺口由包装和文案补足",
      ],
    },
  },
  {
    id: "demo-knowledge",
    label: "职场技能盲盒迁移到 AI 简历优化",
    structure: knowledgeStructure,
    brief: {
      id: "brief-ai-resume",
      templateId: "knowledge-explainer",
      title: "AI 简历优化的三个误区",
      audience: "准备实习和校招的学生",
      goal: "让观众保存一套可执行的简历修改流程",
      keyMessage: "AI 不是帮你写得更满，而是帮你把证据链写清楚。",
      sourceText: "简历、实习、项目经历、STAR 法则、AI 改写",
      constraints: ["不要夸大 AI 能力", "强调可操作步骤"],
    },
    materials: [
      {
        id: "asset-resume-screen",
        type: "image",
        label: "简历截图",
        description: "打码后的项目经历简历截图",
        tags: ["简历", "截图", "项目"],
        usableForSlotIds: ["slot-knowledge-myth", "slot-knowledge-steps"],
        strength: 0.83,
      },
      {
        id: "asset-step-copy",
        type: "text",
        label: "三步法文案",
        description: "动作、结果、证据三步说明",
        tags: ["步骤", "文案", "方法论"],
        usableForSlotIds: ["slot-knowledge-steps", "slot-knowledge-cta"],
        strength: 0.88,
      },
    ],
    timeline: {
      id: "timeline-ai-resume",
      title: "AI 简历优化知识盲盒时间线",
      totalDurationSeconds: 42,
      scenes: [
        {
          id: "scene-knowledge-1",
          startSeconds: 0,
          durationSeconds: 4,
          title: "反直觉开场",
          script: "为什么 AI 改过的简历，反而更像模板？",
          visualDirection: "大字问题卡，背景用简历截图虚化。",
          sourceSlotIds: ["slot-knowledge-hook"],
          materialAssetIds: ["asset-resume-screen"],
          packaging: ["大字问题卡", "进度条"],
          gapHandledBy: "packaging",
        },
        {
          id: "scene-knowledge-2",
          startSeconds: 4,
          durationSeconds: 9,
          title: "误区反转",
          script: "问题不是写得不够高级，而是项目证据链不够清楚。",
          visualDirection: "简历截图局部放大，红线标出空泛表述。",
          sourceSlotIds: ["slot-knowledge-myth"],
          materialAssetIds: ["asset-resume-screen"],
          packaging: ["红色划线", "对比标签"],
          gapHandledBy: "direct_asset",
        },
        {
          id: "scene-knowledge-3",
          startSeconds: 13,
          durationSeconds: 21,
          title: "三步拆解",
          script: "第一写清动作，第二补上结果，第三给出可验证证据。",
          visualDirection: "三张编号卡依次进入，每张卡对应一句短解释。",
          sourceSlotIds: ["slot-knowledge-steps"],
          materialAssetIds: ["asset-step-copy"],
          packaging: ["编号卡片", "关键词高亮"],
          gapHandledBy: "copywriting",
        },
        {
          id: "scene-knowledge-4",
          startSeconds: 34,
          durationSeconds: 8,
          title: "行动总结",
          script: "下次别让 AI 直接重写，先让它追问你的证据。",
          visualDirection: "清单页收束，强调收藏。",
          sourceSlotIds: ["slot-knowledge-cta"],
          materialAssetIds: ["asset-step-copy"],
          packaging: ["清单卡片", "收藏提示"],
          gapHandledBy: "direct_asset",
        },
      ],
      packagingSummary: ["大字问题卡", "红色划线", "编号卡片", "清单卡片"],
      validationNotes: [
        "四段式知识结构完整迁移",
        "缺少真人口播时使用图文卡片补足",
      ],
    },
  },
  {
    id: "demo-emotional",
    label: "深夜书桌迁移到雨天窗台",
    structure: emotionalMinimalStructure,
    brief: {
      id: "brief-rainy-window",
      templateId: "emotional-minimal",
      title: "雨天窗台的五分钟安静",
      audience: "需要情绪出口的上班族和学生",
      goal: "让观众感到被理解，愿意停留和转发",
      keyMessage: "允许自己安静五分钟，不需要理由。",
      sourceText: "雨天、窗台、水汽、旧杯子、放空",
      constraints: ["不要旁白解说", "画面和字幕必须克制"],
    },
    materials: [
      {
        id: "asset-desk-lamp",
        type: "image",
        label: "台灯桌面照片",
        description: "暖色台灯照亮桌面的俯拍静物照",
        tags: ["台灯", "桌面", "暖光", "安静"],
        usableForSlotIds: ["slot-emotion-hook", "slot-emotion-cta"],
        strength: 0.81,
      },
      {
        id: "asset-rain-window",
        type: "image",
        label: "雨天窗台照片",
        description: "雨滴挂在玻璃窗上，窗外模糊的街灯",
        tags: ["雨", "窗户", "模糊", "安静"],
        usableForSlotIds: ["slot-emotion-develop"],
        strength: 0.87,
      },
      {
        id: "asset-short-text",
        type: "text",
        label: "安静短句",
        description: "允许自己安静五分钟，不需要理由",
        tags: ["短句", "安静", "治愈"],
        usableForSlotIds: ["slot-emotion-proof"],
        strength: 0.79,
      },
    ],
    timeline: {
      id: "timeline-rainy-window",
      title: "雨天窗台情绪时间线",
      totalDurationSeconds: 25,
      scenes: [
        {
          id: "scene-emotion-1",
          startSeconds: 0,
          durationSeconds: 4,
          title: "安静入场",
          script: "今天的雨，好像专门来让人慢下来的。",
          visualDirection: "台灯照片加柔焦，叠加大字情绪卡。",
          sourceSlotIds: ["slot-emotion-hook"],
          materialAssetIds: ["asset-desk-lamp"],
          packaging: ["大字情绪卡", "极淡字幕"],
          gapHandledBy: "direct_asset",
        },
        {
          id: "scene-emotion-2",
          startSeconds: 4,
          durationSeconds: 9,
          title: "雨窗承接",
          script: "玻璃上的水珠慢慢滑下来，像在替人叹气。",
          visualDirection: "雨窗照片缓慢缩放，呼吸感动画推进。",
          sourceSlotIds: ["slot-emotion-develop"],
          materialAssetIds: ["asset-rain-window"],
          packaging: ["留白边框", "慢速渐显"],
          gapHandledBy: "direct_asset",
        },
        {
          id: "scene-emotion-3",
          startSeconds: 13,
          durationSeconds: 6,
          title: "短句落地",
          script: "——",
          visualDirection: "桌面图虚化做底，手写字体逐字显现短句。",
          sourceSlotIds: ["slot-emotion-proof"],
          materialAssetIds: ["asset-short-text", "asset-desk-lamp"],
          packaging: ["手写字体", "呼吸感动画"],
          gapHandledBy: "copywriting",
        },
        {
          id: "scene-emotion-4",
          startSeconds: 19,
          durationSeconds: 6,
          title: "余味留白",
          script: "……",
          visualDirection: "台灯照片加大量虚化，极低字幕密度收束。",
          sourceSlotIds: ["slot-emotion-cta"],
          materialAssetIds: ["asset-desk-lamp"],
          packaging: ["极低密度字幕", "封面候选"],
          gapHandledBy: "packaging",
        },
      ],
      packagingSummary: ["大字情绪卡", "留白边框", "手写字体", "极低密度字幕"],
      validationNotes: [
        "四段情绪结构完整迁移",
        "缺少视频素材时用静态图片加呼吸感包装补足",
        "第三场景用文案策略填充短句递进",
      ],
    },
  },
];
