import { describe, expect, it } from "vitest";
import {
  CreativeQuestionSetSchema,
  ExecutablePlanSchema,
  KnowledgeCaseSchema,
  MaterialDiagnosisSchema,
  ProjectVersionSchema,
  PromptTemplateOverrideStoreSchema,
  PromptTemplateSchema,
  PromptTemplateVersionSchema,
  StoryboardDraftSchema,
  summarizeKnowledgeCaseForPrompt,
  rankKnowledgeCases,
} from "../src/index";

const now = "2026-06-10T12:00:00.000Z";

const knowledgeCase = {
  id: "case-local-001",
  title: "门店探访：门头钩子到到店行动",
  category: "local-life",
  templateId: "local-life-record",
  source: {
    platform: "manual-observation",
    title: "夜市小店探访结构",
    author: "anonymous",
    url: "https://example.com/reference",
    observationNotes: "只记录结构经验，不保存原视频素材。",
    usage: "non-commercial learning reference",
  },
  summary: "用门头建立地点，用路线镜头推进，用价格卡收束行动。",
  structureSlots: [
    {
      phase: "hook",
      role: "门头钩子",
      beat: "先给地点和一个明确到店理由。",
      durationSeconds: 3,
      visualNeed: "门头或招牌近景",
      requiredAssetTypes: ["image", "video"],
      packaging: ["地点标题条"],
      audioCue: "环境声进入",
      subtitleCue: "一句短问题",
    },
  ],
  transferRules: {
    fits: ["本地探店", "校园周边推荐"],
    avoid: ["纯知识教程"],
    adaptationNotes: ["把原视频地点替换为用户门店。"],
  },
  gapPatterns: [
    {
      missing: "缺少门头或路线镜头",
      impact: "地点可信度不足",
      strategy: "packaging",
      recommendation: "用地图箭头和地点标题补足。",
    },
  ],
  packagingAtoms: ["地点标题条", "路线箭头", "价格卡"],
  scoreTags: ["local-life", "store-visit", "conversion"],
  embeddingText: "local life store visit storefront route price cta",
  createdAt: now,
  updatedAt: now,
};

describe("NextGoals shared protocol", () => {
  it("validates a machine-readable knowledge case", () => {
    expect(() => KnowledgeCaseSchema.parse(knowledgeCase)).not.toThrow();
  });

  it("ranks knowledge cases with deterministic hybrid scoring", () => {
    const matches = rankKnowledgeCases([knowledgeCase], {
      templateId: "local-life-record",
      contentTags: ["store visit", "route"],
      goal: "conversion",
      materialTypes: ["image"],
      limit: 1,
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].case.id).toBe("case-local-001");
    expect(matches[0].score).toBeGreaterThan(0);
    expect(matches[0].reason).toContain("template");
  });

  it("summarizes a knowledge case for prompt injection without raw dumps", () => {
    const summary = summarizeKnowledgeCaseForPrompt(knowledgeCase);

    expect(summary).toContain("case-local-001");
    expect(summary).toContain("门店探访");
    expect(summary.length).toBeLessThan(900);
  });

  it("validates prompt templates with version history and rollback store", () => {
    const version = PromptTemplateVersionSchema.parse({
      version: "v1",
      status: "active",
      isActive: true,
      systemPrompt: "Return strict JSON only.",
      userPromptTemplate: "Input: {{inputJson}}",
      changelog: "Initial template",
      createdAt: now,
      updatedAt: now,
    });

    const template = PromptTemplateSchema.parse({
      id: "deepseek-plan-transfer",
      name: "Transfer planning",
      provider: "deepseek",
      step: "planTransfer",
      inputSchema: "TransferPlanningInputSchema",
      outputSchema: "TransferPlanningOutputSchema",
      versions: [version],
      activeVersion: "v1",
      createdAt: now,
      updatedAt: now,
    });

    expect(() =>
      PromptTemplateOverrideStoreSchema.parse({
        templates: [template],
        updatedAt: now,
      }),
    ).not.toThrow();
  });

  it("validates staged creative artifacts", () => {
    expect(() =>
      CreativeQuestionSetSchema.parse({
        questions: [
          {
            id: "q-audience",
            question: "目标用户是谁？",
            options: [
              { label: "学生", value: "student" },
              { label: "上班族", value: "worker" },
            ],
            allowCustom: true,
          },
        ],
        assumptions: ["默认目标为提升转化。"],
      }),
    ).not.toThrow();

    const storyboard = StoryboardDraftSchema.parse({
      id: "storyboard-1",
      title: "门店探访分镜草案",
      totalDurationSeconds: 20,
      scenes: [
        {
          id: "draft-scene-1",
          purpose: "开场吸引",
          startSeconds: 0,
          durationSeconds: 3,
          visualDirection: "门头近景",
          subtitleDraft: "这家店为什么一直排队？",
          requiredAssetTypes: ["image", "video"],
          referenceSource: "参考门店探访结构的 hook",
          sourceSlotIds: ["slot-hook"],
          knowledgeCaseIds: ["case-local-001"],
        },
      ],
      knowledgeMatches: [
        {
          caseId: "case-local-001",
          title: "门店探访：门头钩子到到店行动",
          score: 8,
          reason: "template match",
        },
      ],
      assumptions: ["没有回答追问时，默认采用到店转化目标。"],
    });

    const diagnosis = MaterialDiagnosisSchema.parse({
      id: "diagnosis-1",
      storyboardId: storyboard.id,
      coverageScore: 0.5,
      items: [
        {
          sceneId: "draft-scene-1",
          status: "weak-match",
          impact: "缺少动态路线镜头。",
          recommendedActions: ["packaging", "upload"],
          materialAssetIds: [],
        },
      ],
    });

    const plan = ExecutablePlanSchema.parse({
      id: "plan-1",
      storyboardId: storyboard.id,
      diagnosisId: diagnosis.id,
      timeline: {
        id: "timeline-1",
        title: "门店探访执行方案",
        totalDurationSeconds: 20,
        scenes: [
          {
            id: "scene-1",
            startSeconds: 0,
            durationSeconds: 3,
            title: "开场吸引",
            script: "这家店为什么一直排队？",
            visualDirection: "门头近景",
            sourceSlotIds: ["slot-hook"],
            materialAssetIds: [],
            packaging: ["地点标题条"],
            gapHandledBy: "packaging",
          },
        ],
        packagingSummary: ["地点标题条"],
        validationNotes: ["fallback route is clearly marked"],
      },
      generationRoutes: [
        {
          sceneId: "scene-1",
          route: "packaging",
          label: "字幕包装",
          reason: "缺少路线视频，用标题条补足。",
        },
      ],
      status: "ready",
    });

    expect(() =>
      ProjectVersionSchema.parse({
        id: "version-1",
        label: "初版方案",
        storyboard,
        diagnosis,
        executablePlan: plan,
        videoJobs: [],
        createdAt: now,
        updatedAt: now,
      }),
    ).not.toThrow();
  });
});
