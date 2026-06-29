import {
  StructureExperienceCaseSchema,
  StructureExperienceQuerySchema,
  type AssetType,
  type StructureExperienceCase,
  type StructureExperienceMatch,
  type TemplateId,
} from "./schemas";

type StructureExperienceSearchInput = {
  templateId?: TemplateId;
  contentTags?: string[];
  goal?: string;
  materialTypes?: AssetType[];
  limit?: number;
};

const rawCases: StructureExperienceCase[] = [
  {
    id: "exp-local-storefront-route",
    title: "门店探访：入口钩子到路线推进",
    templateId: "local-life-record",
    applicableContent: "适合夜市、门店、街区、校园摊位等线下探访内容。",
    contentTags: ["local", "storefront", "food", "night market", "walk route", "offline visit"],
    hookType: "先给地标或门头，再抛出值得去的理由。",
    pacing: "前 3 秒强钩子，中段用 2-3 个移动镜头建立路线感。",
    packaging: ["地点标题条", "路线箭头", "卖点卡片"],
    requiredAssetTypes: ["video", "image", "text"],
    commonGaps: ["缺少移动路线镜头", "只有门头图但没有细节证明", "CTA 文字不明确"],
    suggestions: ["用地图感箭头补路线", "把门头图裁切放大做开场", "用短字幕补清楚到店理由"],
    fitForGoals: ["drive offline visit", "store visit", "local discovery"],
  },
  {
    id: "exp-local-food-proof",
    title: "美食种草：特写证明价值",
    templateId: "local-life-record",
    applicableContent: "适合小吃、餐饮新品、摊位推荐和生活方式探店。",
    contentTags: ["food", "close up", "taste", "proof", "storefront"],
    hookType: "用食物动作或排队细节制造停留。",
    pacing: "开场快，中段用连续特写做口感证明，结尾放慢。",
    packaging: ["局部放大", "口味标签", "价格/地址卡"],
    requiredAssetTypes: ["video", "image", "text"],
    commonGaps: ["缺少制作过程", "缺少价格或位置", "只有静态图导致口感不够强"],
    suggestions: ["复用产品特写并加局部放大", "补一张菜单/价格卡", "用 2 秒步骤字幕替代缺失过程"],
    fitForGoals: ["drive offline visit", "increase appetite", "save location"],
  },
  {
    id: "exp-local-city-memory",
    title: "城市记忆：情绪收束型探访",
    templateId: "local-life-record",
    applicableContent: "适合老街、校园、家乡、街角小店和城市散步。",
    contentTags: ["city walk", "memory", "campus", "street", "local"],
    hookType: "用一句带记忆点的地点文案开场。",
    pacing: "整体平稳，中段靠环境声和细节镜头推进。",
    packaging: ["低密度字幕", "地点标签", "环境声提示"],
    requiredAssetTypes: ["video", "image", "text", "audio"],
    commonGaps: ["缺少环境声", "缺少人物互动", "结尾情绪不落地"],
    suggestions: ["用空镜和低密度字幕补情绪", "把照片做轻推镜头", "结尾补一句可转发文案"],
    fitForGoals: ["emotional resonance", "share", "local discovery"],
  },
  {
    id: "exp-knowledge-contrarian-hook",
    title: "知识盲盒：反直觉问题开场",
    templateId: "knowledge-explainer",
    applicableContent: "适合职场技能、AI 工具、学习方法和教程型内容。",
    contentTags: ["knowledge", "resume", "career", "ai tool", "question", "step"],
    hookType: "先抛出一个反直觉问题，让观众意识到常见做法有误区。",
    pacing: "开头强停留，中段用 3 步拆解，结尾给可保存动作。",
    packaging: ["大字问题卡", "编号步骤", "进度条"],
    requiredAssetTypes: ["text", "image", "video"],
    commonGaps: ["缺少真人口播", "步骤过多", "没有可保存总结"],
    suggestions: ["用标题卡替代口播开场", "把步骤压缩成 3 点", "结尾补清单卡"],
    fitForGoals: ["save and follow", "teach method", "career growth"],
  },
  {
    id: "exp-knowledge-screen-demo",
    title: "工具教程：屏幕证据链",
    templateId: "knowledge-explainer",
    applicableContent: "适合软件教程、AI 工作流、表格/简历/设计工具演示。",
    contentTags: ["screen recording", "tool", "workflow", "step", "resume"],
    hookType: "先展示结果，再拆解操作路径。",
    pacing: "结果 2 秒，步骤 12-20 秒，最后回到结果对比。",
    packaging: ["结果对比", "步骤编号", "关键区域高亮"],
    requiredAssetTypes: ["video", "image", "text"],
    commonGaps: ["缺少结果对比", "录屏信息太密", "步骤没有停顿"],
    suggestions: ["先补一张结果对比图", "用局部放大突出关键按钮", "每步只保留一个动作"],
    fitForGoals: ["save and follow", "teach workflow", "tool adoption"],
  },
  {
    id: "exp-knowledge-myth-list",
    title: "误区清单：先反转再给答案",
    templateId: "knowledge-explainer",
    applicableContent: "适合避坑、经验总结、职业建议和产品使用误区。",
    contentTags: ["myth", "mistake", "list", "career", "knowledge"],
    hookType: "指出一个看似正确但低效的行为。",
    pacing: "误区短，解释短，答案清单稍长。",
    packaging: ["红线标记", "对比标签", "清单卡"],
    requiredAssetTypes: ["text", "image"],
    commonGaps: ["只有观点没有例子", "误区和答案边界不清", "结尾不可执行"],
    suggestions: ["每个误区配一个小例子", "用对比标签分开错误/正确", "结尾给 1 个立即可做动作"],
    fitForGoals: ["save and follow", "change behavior", "teach method"],
  },
  {
    id: "exp-emotion-object-anchor",
    title: "极简治愈：静物承接情绪",
    templateId: "emotional-minimal",
    applicableContent: "适合雨天、夜晚、独处、桌面、窗边等情绪内容。",
    contentTags: ["rain", "window", "desk", "quiet", "healing", "object"],
    hookType: "用安静画面加一句短问句制造停留。",
    pacing: "镜头慢，字幕少，靠留白和环境感推进。",
    packaging: ["极淡字幕", "留白边框", "呼吸感动画"],
    requiredAssetTypes: ["image", "video", "text"],
    commonGaps: ["缺少视频素材", "文案过满", "结尾没有余味"],
    suggestions: ["静态图做缓慢缩放", "每屏只保留一句短句", "结尾用空镜留白"],
    fitForGoals: ["emotional resonance", "share", "healing"],
  },
  {
    id: "exp-emotion-short-sentence",
    title: "短句递进：用文字推动情绪",
    templateId: "emotional-minimal",
    applicableContent: "适合文案号、情绪语录、生活碎片和慢节奏内容。",
    contentTags: ["quote", "sentence", "healing", "minimal", "share"],
    hookType: "第一句像问题，第二句给承接，最后一句留余味。",
    pacing: "每 4-6 秒一个短句，画面变化保持克制。",
    packaging: ["手写字体", "极低密度字幕", "柔和转场"],
    requiredAssetTypes: ["text", "image"],
    commonGaps: ["句子之间没有递进", "画面和文字情绪不一致", "字幕太密"],
    suggestions: ["把长文案拆成 3 句", "统一画面色温", "用留白代替解释"],
    fitForGoals: ["emotional resonance", "share", "save"],
  },
  {
    id: "exp-emotion-sound-first",
    title: "环境声先入：用声音建立氛围",
    templateId: "emotional-minimal",
    applicableContent: "适合雨声、夜路、咖啡馆、书桌和城市空镜。",
    contentTags: ["sound", "rain", "city", "quiet", "ambient"],
    hookType: "先让声音进入，再出现画面和短句。",
    pacing: "前 2 秒留给环境声，中段镜头缓慢推进。",
    packaging: ["声音提示", "低对比字幕", "慢速渐显"],
    requiredAssetTypes: ["audio", "video", "image", "text"],
    commonGaps: ["没有可用环境声", "BGM 盖过情绪", "画面切太快"],
    suggestions: ["降低音乐密度", "用文字提示补声音记忆", "把切换改成慢渐变"],
    fitForGoals: ["emotional resonance", "watch completion", "share"],
  },
  {
    id: "exp-commerce-problem-proof",
    title: "商品转化：痛点到证据",
    templateId: "local-life-record",
    applicableContent: "适合本地服务、商品种草、门店促销和轻电商内容。",
    contentTags: ["product", "proof", "offer", "storefront", "conversion"],
    hookType: "用一个明确痛点或结果对比开场。",
    pacing: "痛点 3 秒，证据 10 秒，优惠/行动 5 秒。",
    packaging: ["痛点标题", "卖点卡", "行动卡"],
    requiredAssetTypes: ["image", "video", "text"],
    commonGaps: ["缺少前后对比", "优惠信息太晚出现", "素材只有商品图"],
    suggestions: ["先做结果对比卡", "中段用商品局部放大", "结尾明确到店/下单动作"],
    fitForGoals: ["conversion", "drive offline visit", "product interest"],
  },
  {
    id: "exp-knowledge-before-after",
    title: "前后对比：方法价值显性化",
    templateId: "knowledge-explainer",
    applicableContent: "适合方法论、工具、简历优化、设计修改和效率技巧。",
    contentTags: ["before after", "resume", "method", "tool", "proof"],
    hookType: "先展示修改前后差异，再解释方法。",
    pacing: "对比开场短，方法拆解清晰，回到可复用模板。",
    packaging: ["前后对比", "高亮标注", "模板清单"],
    requiredAssetTypes: ["image", "text"],
    commonGaps: ["没有修改前素材", "方法步骤不够具体", "证明停留太短"],
    suggestions: ["补一张前后对比图", "每步只讲一个判断标准", "结尾给模板句式"],
    fitForGoals: ["teach method", "save and follow", "prove value"],
  },
  {
    id: "exp-emotion-routine-loop",
    title: "生活循环：小动作建立共鸣",
    templateId: "emotional-minimal",
    applicableContent: "适合晨间、夜间、通勤、学习桌面和独处习惯。",
    contentTags: ["routine", "desk", "commute", "quiet", "healing"],
    hookType: "用一个人人熟悉的小动作进入情绪。",
    pacing: "动作少但节奏稳定，靠重复和细节建立记忆点。",
    packaging: ["动作标签", "低饱和字幕", "循环收尾"],
    requiredAssetTypes: ["video", "image", "text"],
    commonGaps: ["动作镜头不足", "情绪文案太直白", "结尾没有回环"],
    suggestions: ["用 2 个动作镜头反复呼应", "把情绪改成物件描述", "结尾回到开头画面"],
    fitForGoals: ["emotional resonance", "watch completion", "share"],
  },
];

export const structureExperienceCases = StructureExperienceCaseSchema.array()
  .min(10)
  .max(30)
  .parse(rawCases);

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function tokensFrom(values: string[]): Set<string> {
  const tokens = new Set<string>();
  for (const value of values) {
    const normalized = normalize(value);
    if (!normalized) continue;
    tokens.add(normalized);
    for (const token of normalized.split(/[^a-z0-9\u4e00-\u9fa5]+/u)) {
      if (token) tokens.add(token);
    }
  }
  return tokens;
}

function overlap(left: Set<string>, right: Set<string>): string[] {
  return [...left].filter((token) => right.has(token));
}

// Clear selling-intent signals (zh + en). 种草 is intentionally excluded — it
// covers content recommendation ("美食种草"), not necessarily a sales pitch.
const COMMERCE_SIGNAL_TOKENS = [
  "商品", "卖", "带货", "优惠", "促销", "下单", "购买", "电商", "转化", "成交",
  "product", "offer", "conversion", "sale", "sell", "buy", "shop",
];

function hasCommerceIntent(tokens: Set<string>): boolean {
  for (const token of tokens) {
    if (COMMERCE_SIGNAL_TOKENS.some((signal) => token.includes(signal))) {
      return true;
    }
  }
  return false;
}

// A case is sales-oriented when its goals/tags target conversion or product
// interest — e.g. "商品转化：痛点到证据". Showing it for an emotional / city-walk
// video (no selling intent) is exactly the "卖货 mock" the user flagged.
function isCommerceCase(experienceCase: StructureExperienceCase): boolean {
  return [...experienceCase.fitForGoals, ...experienceCase.contentTags]
    .map((value) => value.toLowerCase())
    .some((value) =>
      ["conversion", "product interest", "product", "offer"].some((signal) =>
        value.includes(signal),
      ),
    );
}

export function findStructureExperienceCases(
  input: StructureExperienceSearchInput,
): StructureExperienceMatch[] {
  const query = StructureExperienceQuerySchema.parse({
    contentTags: input.contentTags ?? [],
    materialTypes: input.materialTypes ?? [],
    ...input,
  });

  const queryTags = tokensFrom(query.contentTags);
  const goalTokens = tokensFrom(query.goal ? [query.goal] : []);
  const materialTypes = new Set(query.materialTypes);
  const commerceIntent = hasCommerceIntent(
    new Set([...queryTags, ...goalTokens]),
  );

  const scored = structureExperienceCases
    .map((experienceCase) => {
      let score = 0;
      const caseTags = tokensFrom([
        ...experienceCase.contentTags,
        ...experienceCase.fitForGoals,
        experienceCase.applicableContent,
      ]);
      const matchedTags = overlap(queryTags, caseTags);
      const matchedGoals = overlap(goalTokens, caseTags);
      const matchedMaterials = experienceCase.requiredAssetTypes.filter((type) =>
        materialTypes.has(type),
      );

      const templateMatch = Boolean(
        query.templateId && experienceCase.templateId === query.templateId,
      );
      if (templateMatch) {
        score += 5;
      }
      score += matchedTags.length * 2;
      score += matchedGoals.length * 1.5;
      score += matchedMaterials.length * 0.75;

      const reasonParts = [
        matchedTags.length > 0 ? `matched ${matchedTags.slice(0, 3).join(", ")}` : "",
        matchedGoals.length > 0 ? `fits goal ${matchedGoals.slice(0, 2).join(", ")}` : "",
        matchedMaterials.length > 0 ? `uses ${matchedMaterials.join(", ")} material` : "",
      ].filter(Boolean);

      return {
        match: {
          case: experienceCase,
          score,
          matchedTags,
          reason:
            reasonParts.join("; ") ||
            "fallback match from the curated structure experience library",
        },
        // A case is genuinely relevant only when the *content* or *goal* actually
        // overlaps. Matching by template id alone (e.g. a commerce "卖货" case for
        // a healing video that merely shares the local-life template) is not — that
        // is exactly what made irrelevant cards feel like mock data.
        contentRelevant: matchedTags.length > 0 || matchedGoals.length > 0,
        isCommerce: isCommerceCase(experienceCase),
      };
    })
    .sort(
      (a, b) =>
        b.match.score - a.match.score ||
        a.match.case.id.localeCompare(b.match.case.id),
    );

  // Drop sales-oriented cases unless the brief actually shows selling intent —
  // a city-walk / emotional video should never be handed a "商品转化" card.
  const intentFiltered = commerceIntent
    ? scored
    : scored.filter((entry) => !entry.isCommerce);
  const candidates = intentFiltered.length > 0 ? intentFiltered : scored;

  // Prefer content-relevant cases; only fall back to weaker (template-only or
  // material-only) matches when nothing is genuinely relevant, so the panel
  // shows the best available help instead of off-topic cards.
  const relevant = candidates.filter((entry) => entry.contentRelevant);
  const pool =
    relevant.length > 0
      ? relevant
      : candidates.filter((entry) => entry.match.score > 0);
  const chosen = pool.length > 0 ? pool : candidates;

  return chosen.slice(0, query.limit).map((entry) => entry.match);
}
