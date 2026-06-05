import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";

type Locale = "zh" | "en";

// We define our dictionary structure
const dictionary = {
  zh: {
    // Global & Header
    "app.title": "ByteDance OneDragon",
    "app.workbench": "创作控制台",
    "app.api.online": "API 在线",
    "app.desktop.view": "桌面视图",
    "app.mobile.view": "移动视图",
    
    // LeftRail & App logic
    "status.idle": "空闲",
    "status.uploading": "上传中...",
    "status.analyzing": "分析样例...",
    "status.generating.scene": "生成分镜数据...",
    "status.generating.timeline": "构建时间线...",
    "status.timeline.ready": "时间线已准备就绪",
    "status.sample.ready": "样例结构已准备就绪",
    "status.error": "出现错误",

    // Sample upload states
    "sample.status.uploading": "样例上传中…",
    "sample.status.analyzing": "视频结构分析中…",
    "sample.status.analyzed": "视频结构分析完成",
    "sample.status.failed": "样例上传或分析失败",
    "sample.status.fallback": "正在使用演示样例兜底",

    // Material upload states
    "material.status.uploading": "素材上传中…",
    "material.status.uploaded": "素材已上传",
    "material.status.partial": "部分素材上传失败",
    "material.status.failed": "素材上传失败",

    // Upload error details
    "upload.error.network": "网络错误，请检查连接后重试",
    "upload.error.400": "请求格式错误",
    "upload.error.413": "文件过大",
    "upload.error.415": "不支持的文件格式",
    "upload.error.500": "服务器错误，请稍后重试",
    "upload.error.unknown": "上传失败",

    // Material card details
    "material.card.analyzed": "已分析",
    "material.card.pending": "等待分析",
    "material.card.analyzing": "分析中",
    "material.card.error": "分析失败",
    "material.card.tags": "标签",
    "material.card.size": "大小",
    "material.card.type": "类型",

    "rail.title": "智能创作工作区",
    "rail.subtitle": "结构化重组 · 智能填充 · 多轨预览",
    "rail.tabs.template": "模板资产",
    "rail.tabs.script": "分镜脚本",
    "rail.sample.upload": "上传参考样片",
    "rail.sample.desc": "支持 MP4/MOV 格式，自动识别关键叙事节点",
    "rail.templates.label": "系统内置模板",
    "rail.template.ecommerce": "带货种草",
    "rail.template.vlog": "生活 Vlog",
    "rail.template.knowledge": "知识科普",
    "rail.generate.btn": "生成智能时间线",
    
    // StructurePanel
    "panel.structure.kicker": "样例拆解",
    "panel.structure.title": "视频结构",
    "panel.structure.slots": "段",

    // GapPanel
    "panel.gap.kicker": "缺口检测",
    "panel.gap.title": "素材够不够",
    "panel.gap.healthy": "素材覆盖完整",
    "panel.gap.issues": "个潜在缺口",
    "panel.gap.empty": "目前所有核心槽位均已匹配到优质素材。",
    "gap.direct": "直接匹配",
    "gap.reorder": "建议补拍",
    "gap.copywriting": "文案润色",
    "gap.packaging": "包装特效",
    "gap.aigc": "AI 生成",
    "gap.reuse": "素材复用",

    // MappingPanel
    "panel.mapping.kicker": "迁移过程",
    "panel.mapping.title": "结构对照",
    "panel.mapping.legend.slot": "样例片段",
    "panel.mapping.legend.scene": "新片段",
    "panel.mapping.legend.gap": "要补的",
    "mapping.track.sample": "样例",
    "mapping.track.timeline": "新方案",
    "mapping.connector": "套用结构",

    // MaterialPool
    "panel.materials.kicker": "可用素材",
    "panel.materials.title": "工程资产库",
    "panel.materials.upload": "导入媒体",
    "panel.materials.assets": "项资产",

    // TimelinePanel
    "panel.timeline.kicker": "分镜序列",
    "panel.timeline.title": "视频时间线",
    "timeline.scenes": "段",

    // InspectorShell
    "panel.inspector.kicker": "属性检查",
    "panel.inspector.title": "逐段编辑",
    "inspector.no_selection": "在时间线或映射矩阵中选中片段以检查属性",
    "inspector.tab.visual": "视觉设计",
    "inspector.tab.script": "解说文本",
    "inspector.tab.properties": "属性与标记",
    "inspector.visual.direction": "视觉表现指南",
    "inspector.visual.assets": "源素材参考",
    "inspector.meta.duration": "预计时长",
    "inspector.meta.gap": "匹配状态",
    "inspector.meta.tags": "特效包装标签",

    // Step navigation
    "nav.step.parse": "爆款解析",
    "nav.step.imitate": "视频模仿",
    "nav.step.edit": "结果编辑",
    "nav.step.parse.desc": "上传样例 · 拆解结构",
    "nav.step.imitate.desc": "填主题 · 套结构",
    "nav.step.edit.desc": "调分镜 · 出方案",
    "common.next": "下一步",
    "common.prev": "上一步",
    "common.theme.toggle": "切换主题",
    "common.locale.toggle": "切换语言",
    "version.stable": "稳态展示版",
    "version.fast": "高节奏版",
    "version.resonance": "高共鸣版",

    // Parse page
    "parse.hero.kicker": "STEP 01 · 样例理解",
    "parse.hero.title": "爆款视频解析",
    "parse.hero.desc": "看清样例的结构、节奏与包装。",
    "parse.upload.title": "样例视频",
    "parse.upload.cta": "上传样片",
    "parse.upload.hint": "MP4 / MOV，自动拆出叙事节点",
    "parse.upload.current": "当前样例",
    "parse.template.title": "结构模板",
    "parse.basic.title": "样例基础信息",
    "parse.basic.duration": "样例时长",
    "parse.basic.shots": "结构槽位",
    "parse.basic.avgshot": "平均镜头",
    "parse.basic.subtitle": "字幕密度",
    "parse.basic.tone": "风格关键词",
    "parse.rhythm.title": "节奏曲线",
    "parse.explain.title": "可解释性说明",

    // Imitate page
    "imitate.hero.kicker": "STEP 02 · 结构迁移",
    "imitate.hero.title": "视频模仿与生成",
    "imitate.hero.desc": "把样例结构套到新主题上，并找出缺口。",
    "imitate.brief.title": "创作主题",
    "imitate.brief.audience": "目标人群",
    "imitate.brief.goal": "创作目标",
    "imitate.brief.keymessage": "核心信息",
    "imitate.brief.sourcetext": "素材关键词",
    "imitate.brief.constraints": "创作约束",
    "imitate.brief.current": "本次生成将使用",
    "imitate.version.title": "生成版本",
    "imitate.generate.hint": "用结构和素材拼出时间线",

    // Edit page
    "edit.hero.kicker": "STEP 03 · 结果编辑",
    "edit.hero.title": "结果编辑与检查",
    "edit.hero.desc": "调分镜、节奏与包装，检查素材缺口与方案说明。",
    "edit.packaging.title": "包装摘要",
    "edit.validation.title": "校验说明",

    // Density labels
    "density.low": "低",
    "density.medium": "中",
    "density.high": "高",

    // Inspector adjustments
    "inspector.adjust.title": "调整参数",
    "inspector.adjust.pacing": "节奏",
    "inspector.adjust.packaging": "包装风格",
    "inspector.adjust.ending": "结尾表达",
    "inspector.adjust.apply": "应用调整",
    "inspector.adjust.applying": "调整中...",
    "inspector.pacing.balanced": "平衡",
    "inspector.pacing.fast": "快节奏",
    "inspector.packaging.standard": "标准",
    "inspector.packaging.strong": "强节奏",
    "inspector.ending.natural": "自然收尾",
    "inspector.ending.cta": "行动号召",
    "inspector.section.script": "字幕文案",
    "inspector.section.visual": "画面描述",
    "inspector.section.material": "用到的素材",
    "inspector.section.gap": "这段怎么补的",
    "inspector.empty": "在时间线里点一段，就能在这里改它",
    "edit.packaging.kicker": "包装",
    "edit.scenelist.kicker": "分镜",
    "edit.scenelist.title": "分镜清单",

    // Scene editor (edit page)
    "edit.scene.subtitle": "字幕文案",
    "edit.scene.subtitle.hint": "改完会显示在画面上",
    "edit.scene.voiceover": "配音旁白",
    "edit.scene.voiceover.hint": "这段念出来的话",
    "edit.scene.voice.tone": "配音语气",
    "edit.voice.warm": "亲切",
    "edit.voice.calm": "平静",
    "edit.voice.lively": "活泼",
    "edit.scene.visual": "画面描述",
    "edit.scene.regenerate": "重做这一段",
    "edit.scene.regenerating": "重做中…",
    "edit.scene.save": "保存这段",
    "edit.scene.saved": "已保存",
    "edit.adjust.title": "整体风格",
    "edit.adjust.hint": "一次调整整条片子的感觉",

    // Admin page
    "admin.title": "管理后台",
    "admin.desc": "配置 AI 模型服务和运行时参数",
    "admin.token.label": "管理员令牌",
    "admin.token.placeholder": "输入 ADMIN_TOKEN 以解锁",
    "admin.token.unlock": "解锁",
    "admin.token.invalid": "令牌无效或已过期",
    "admin.provider.mimo": "MiMo 视频理解",
    "admin.provider.deepseek": "DeepSeek 推理",
    "admin.provider.seedance": "Seedance 视频生成",
    "admin.field.baseUrl": "服务地址",
    "admin.field.apiKey": "API Key",
    "admin.field.apiKey.hint": "留空则不更新；输入完整新 key 后才能保存",
    "admin.field.apiKey.masked": "已配置（脱敏显示）",
    "admin.field.model": "模型 ID",
    "admin.field.fps": "帧率 (FPS)",
    "admin.field.mediaResolution": "媒体分辨率",
    "admin.field.duration": "时长 (秒)",
    "admin.field.ratio": "画面比例",
    "admin.field.quality": "质量",
    "admin.save": "保存配置",
    "admin.save.success": "配置已保存",
    "admin.save.needKey": "请输入完整的 API Key 后再保存",
    "admin.test": "测试连接",
    "admin.test.loading": "测试中…",
    "admin.test.success": "连接成功",
    "admin.test.failed": "连接失败",
    "admin.prompt.title": "Prompt 模板管理",
    "admin.prompt.desc": "Prompt 模板注册和编辑功能将在 #44 接入后启用。当前为只读状态。",
    "admin.prompt.status": "等待后端 Prompt Registry 接入（#44）",
    "admin.loading": "加载配置中…",
    "admin.error.load": "加载配置失败",
    "admin.error.save": "保存失败",
    "admin.nav": "管理后台",
  },
  en: {
    // Global & Header
    "app.title": "ByteDance OneDragon",
    "app.workbench": "CREATOR WORKBENCH",
    "app.api.online": "API Online",
    "app.desktop.view": "Desktop View",
    "app.mobile.view": "Mobile View",
    
    // LeftRail & App logic
    "status.idle": "Idle",
    "status.uploading": "Uploading...",
    "status.analyzing": "Analyzing sample...",
    "status.generating.scene": "Generating scenes...",
    "status.generating.timeline": "Building timeline...",
    "status.timeline.ready": "Timeline is ready",
    "status.sample.ready": "Sample structure ready",
    "status.error": "An error occurred",

    // Sample upload states
    "sample.status.uploading": "Uploading sample…",
    "sample.status.analyzing": "Analyzing video structure…",
    "sample.status.analyzed": "Video structure analysis complete",
    "sample.status.failed": "Sample upload or analysis failed",
    "sample.status.fallback": "Using demo sample as fallback",

    // Material upload states
    "material.status.uploading": "Uploading materials…",
    "material.status.uploaded": "Materials uploaded",
    "material.status.partial": "Some materials failed to upload",
    "material.status.failed": "Material upload failed",

    // Upload error details
    "upload.error.network": "Network error — check your connection and retry",
    "upload.error.400": "Invalid request format",
    "upload.error.413": "File too large",
    "upload.error.415": "Unsupported file format",
    "upload.error.500": "Server error — please try again later",
    "upload.error.unknown": "Upload failed",

    // Material card details
    "material.card.analyzed": "Analyzed",
    "material.card.pending": "Pending analysis",
    "material.card.analyzing": "Analyzing",
    "material.card.error": "Analysis failed",
    "material.card.tags": "Tags",
    "material.card.size": "Size",
    "material.card.type": "Type",

    "rail.title": "AI Creator Console",
    "rail.subtitle": "Deconstruction · Smart Fill · Multi-track",
    "rail.tabs.template": "Templates",
    "rail.tabs.script": "Storyboard",
    "rail.sample.upload": "Upload Reference",
    "rail.sample.desc": "Supports MP4/MOV, auto narrative extraction",
    "rail.templates.label": "System Templates",
    "rail.template.ecommerce": "E-Commerce",
    "rail.template.vlog": "Lifestyle Vlog",
    "rail.template.knowledge": "Knowledge Explainer",
    "rail.generate.btn": "Generate Smart Timeline",

    // StructurePanel
    "panel.structure.kicker": "Breakdown",
    "panel.structure.title": "Video Structure",
    "panel.structure.slots": "parts",

    // GapPanel
    "panel.gap.kicker": "Gap Check",
    "panel.gap.title": "Asset Coverage",
    "panel.gap.healthy": "Full Coverage",
    "panel.gap.issues": "potential gaps",
    "panel.gap.empty": "All core slots are matched with high-quality assets.",
    "gap.direct": "Direct Match",
    "gap.reorder": "Reshoot Advised",
    "gap.copywriting": "Copy Polish",
    "gap.packaging": "VFX & Packaging",
    "gap.aigc": "AI Generation",
    "gap.reuse": "Asset Reuse",

    // MappingPanel
    "panel.mapping.kicker": "Transfer Flow",
    "panel.mapping.title": "Structure Map",
    "panel.mapping.legend.slot": "Sample clips",
    "panel.mapping.legend.scene": "New clips",
    "panel.mapping.legend.gap": "To fill",
    "mapping.track.sample": "Sample",
    "mapping.track.timeline": "New plan",
    "mapping.connector": "Apply structure",

    // MaterialPool
    "panel.materials.kicker": "Library",
    "panel.materials.title": "Project Assets",
    "panel.materials.upload": "Import Media",
    "panel.materials.assets": "assets",

    // TimelinePanel
    "panel.timeline.kicker": "Sequence",
    "panel.timeline.title": "Timeline",
    "timeline.scenes": "clips",

    // InspectorShell
    "panel.inspector.kicker": "Editor",
    "panel.inspector.title": "Clip Editor",
    "inspector.no_selection": "Select a clip in the timeline to view properties",
    "inspector.tab.visual": "Visuals",
    "inspector.tab.script": "Voiceover",
    "inspector.tab.properties": "Properties",
    "inspector.visual.direction": "Visual Direction",
    "inspector.visual.assets": "Source Assets",
    "inspector.meta.duration": "Target Duration",
    "inspector.meta.gap": "Match Status",
    "inspector.meta.tags": "VFX Tags",

    // Step navigation
    "nav.step.parse": "Parse",
    "nav.step.imitate": "Imitate",
    "nav.step.edit": "Edit",
    "nav.step.parse.desc": "Upload sample · Extract structure",
    "nav.step.imitate.desc": "Add brief · Transfer & generate",
    "nav.step.edit.desc": "Tune scenes · Review plan",
    "common.next": "Next",
    "common.prev": "Back",
    "common.theme.toggle": "Toggle theme",
    "common.locale.toggle": "Toggle language",
    "version.stable": "Stable demo",
    "version.fast": "High tempo",
    "version.resonance": "High resonance",

    // Parse page
    "parse.hero.kicker": "STEP 01 · Sample Understanding",
    "parse.hero.title": "Viral Video Analysis",
    "parse.hero.desc": "Upload a sample video to auto-extract script structure, rhythm and packaging.",
    "parse.upload.title": "Sample Video",
    "parse.upload.cta": "Upload Reference",
    "parse.upload.hint": "Supports MP4 / MOV, auto narrative extraction",
    "parse.upload.current": "Current Sample",
    "parse.template.title": "Structure Template",
    "parse.basic.title": "Sample Overview",
    "parse.basic.duration": "Duration",
    "parse.basic.shots": "Slots",
    "parse.basic.avgshot": "Avg Shot",
    "parse.basic.subtitle": "Subtitle Density",
    "parse.basic.tone": "Tone Keywords",
    "parse.rhythm.title": "Rhythm Curve",
    "parse.explain.title": "Explainability Notes",

    // Imitate page
    "imitate.hero.kicker": "STEP 02 · Structure Transfer",
    "imitate.hero.title": "Imitate & Generate",
    "imitate.hero.desc": "Add a new brief and assets to transfer the sample structure and detect gaps.",
    "imitate.brief.title": "Creative Brief",
    "imitate.brief.audience": "Audience",
    "imitate.brief.goal": "Goal",
    "imitate.brief.keymessage": "Key Message",
    "imitate.brief.sourcetext": "Source keywords",
    "imitate.brief.constraints": "Constraints",
    "imitate.brief.current": "Will generate with",
    "imitate.version.title": "Generation Version",
    "imitate.generate.hint": "Generate an editable timeline from structure and assets",

    // Edit page
    "edit.hero.kicker": "STEP 03 · Result Editing",
    "edit.hero.title": "Edit & Review",
    "edit.hero.desc": "Fine-tune scenes, pacing and packaging while reviewing gaps and plan notes.",
    "edit.packaging.title": "Packaging Summary",
    "edit.validation.title": "Validation Notes",

    // Density labels
    "density.low": "Low",
    "density.medium": "Medium",
    "density.high": "High",

    // Inspector adjustments
    "inspector.adjust.title": "Adjustment controls",
    "inspector.adjust.pacing": "Pacing",
    "inspector.adjust.packaging": "Packaging style",
    "inspector.adjust.ending": "Ending expression",
    "inspector.adjust.apply": "Apply adjustments",
    "inspector.adjust.applying": "Applying...",
    "inspector.pacing.balanced": "Balanced",
    "inspector.pacing.fast": "Fast",
    "inspector.packaging.standard": "Standard",
    "inspector.packaging.strong": "High energy",
    "inspector.ending.natural": "Natural close",
    "inspector.ending.cta": "Call to action",
    "inspector.section.script": "Subtitle",
    "inspector.section.visual": "Visual",
    "inspector.section.material": "Assets used",
    "inspector.section.gap": "How it's filled",
    "inspector.empty": "Pick a clip in the timeline to edit it here",
    "edit.packaging.kicker": "Packaging",
    "edit.scenelist.kicker": "Clips",
    "edit.scenelist.title": "Clip list",

    // Scene editor (edit page)
    "edit.scene.subtitle": "Subtitle",
    "edit.scene.subtitle.hint": "Shown on screen",
    "edit.scene.voiceover": "Voiceover",
    "edit.scene.voiceover.hint": "Spoken line for this clip",
    "edit.scene.voice.tone": "Voice tone",
    "edit.voice.warm": "Warm",
    "edit.voice.calm": "Calm",
    "edit.voice.lively": "Lively",
    "edit.scene.visual": "Visual",
    "edit.scene.regenerate": "Redo this clip",
    "edit.scene.regenerating": "Redoing…",
    "edit.scene.save": "Save clip",
    "edit.scene.saved": "Saved",
    "edit.adjust.title": "Overall style",
    "edit.adjust.hint": "Tune the whole video at once",

    // Admin page
    "admin.title": "Admin Settings",
    "admin.desc": "Configure AI model services and runtime parameters",
    "admin.token.label": "Admin Token",
    "admin.token.placeholder": "Enter ADMIN_TOKEN to unlock",
    "admin.token.unlock": "Unlock",
    "admin.token.invalid": "Invalid or expired token",
    "admin.provider.mimo": "MiMo Video Understanding",
    "admin.provider.deepseek": "DeepSeek Reasoning",
    "admin.provider.seedance": "Seedance Video Generation",
    "admin.field.baseUrl": "Base URL",
    "admin.field.apiKey": "API Key",
    "admin.field.apiKey.hint": "Leave empty to keep current; enter full new key to save",
    "admin.field.apiKey.masked": "Configured (masked)",
    "admin.field.model": "Model ID",
    "admin.field.fps": "Frame Rate (FPS)",
    "admin.field.mediaResolution": "Media Resolution",
    "admin.field.duration": "Duration (seconds)",
    "admin.field.ratio": "Aspect Ratio",
    "admin.field.quality": "Quality",
    "admin.save": "Save Config",
    "admin.save.success": "Config saved",
    "admin.save.needKey": "Enter a full API Key before saving",
    "admin.test": "Test Connection",
    "admin.test.loading": "Testing…",
    "admin.test.success": "Connected",
    "admin.test.failed": "Connection failed",
    "admin.prompt.title": "Prompt Template Management",
    "admin.prompt.desc": "Prompt template registry and editing will be enabled after #44 is integrated. Currently read-only.",
    "admin.prompt.status": "Pending backend Prompt Registry (#44)",
    "admin.loading": "Loading config…",
    "admin.error.load": "Failed to load config",
    "admin.error.save": "Save failed",
    "admin.nav": "Admin",
  }
};

interface I18nContextType {
  locale: Locale;
  toggleLocale: () => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextType | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>("zh");

  useEffect(() => {
    const stored = localStorage.getItem("bod-locale");
    if (stored === "zh" || stored === "en") {
      setLocale(stored);
    }
  }, []);

  const toggleLocale = () => {
    const newLocale = locale === "zh" ? "en" : "zh";
    setLocale(newLocale);
    localStorage.setItem("bod-locale", newLocale);
  };

  const t = (key: string): string => {
    return (dictionary[locale] as Record<string, string>)[key] || key;
  };

  return (
    <I18nContext.Provider value={{ locale, toggleLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useTranslation() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useTranslation must be used within an I18nProvider");
  }
  return context;
}
