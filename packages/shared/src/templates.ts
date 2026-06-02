import type { TemplateId } from "./schemas";

// ── 结构模板定义 ──────────────────────────────────────────────
// StructureTemplate 是模板的「名片」，告诉用户每种模板适合拍什么内容。
// 它不包含完整结构数据（那是 ViralStructure 的事），只提供：
// - defaultTone: 该模板的默认调性关键词，供 AI 生成时参考
// - signatureSlots: 该模板的标志性槽位名称，用于 UI 展示
//
// 注意：新增模板时需同步更新 schemas.ts 的 TemplateIdSchema 枚举。

export interface StructureTemplate {
  id: TemplateId;
  name: string;
  description: string;
  defaultTone: string[];
  signatureSlots: string[];
}

export const structureTemplates: StructureTemplate[] = [
  {
    id: "local-life-record",
    name: "家乡记录 / 生活探店",
    description:
      "用地点记忆、真实细节和路线推进制造亲近感，适合城市散步、探店和返乡记录。",
    defaultTone: ["真实", "烟火气", "慢热", "有路线感"],
    signatureSlots: ["地点钩子", "路线展开", "细节特写", "情绪收束"],
  },
  {
    id: "emotional-minimal",
    name: "情感共鸣 / 极简治愈",
    description:
      "以短句、留白、环境音和克制画面推动情绪，适合生活治愈和轻叙事表达。",
    defaultTone: ["克制", "共鸣", "留白", "治愈"],
    signatureSlots: ["情绪问题", "静物承接", "短句递进", "余味结尾"],
  },
  {
    id: "knowledge-explainer",
    name: "知识科普 / 职场技能",
    description:
      "用问题开场、反差解释和步骤拆解降低理解成本，适合知识盲盒和职场技能内容。",
    defaultTone: ["清晰", "反差", "节奏快", "可复用"],
    signatureSlots: ["知识盲盒开场", "误区反转", "步骤拆解", "行动总结"],
  },
];

// 按 templateId 查找模板，找不到则抛错。
// 在 UI 侧用于展示模板信息，在 API 侧用于校验 templateId 合法性。

export function getStructureTemplate(id: TemplateId): StructureTemplate {
  const template = structureTemplates.find((item) => item.id === id);
  if (!template) {
    throw new Error(`Unknown structure template: ${id}`);
  }
  return template;
}
