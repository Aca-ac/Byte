import { describe, expect, it } from "vitest";
import {
  AgentDecisionSchema,
  AgentEvidenceSchema,
  AgentInputSchema,
  AgentObservationSchema,
  AgentToolCapabilitySchema,
  CreativeStreamEventSchema,
  GapDecisionSchema,
  PlanningMemorySchema,
  SeedanceImageUrlSchema,
  demoCases,
} from "../src/index";

describe("engineering extension contracts", () => {
  it("validates streaming scenes and rejects missing scene payloads", () => {
    expect(
      CreativeStreamEventSchema.parse({
        type: "scene",
        payload: demoCases[0].timeline.scenes[0],
      }).type,
    ).toBe("scene");
    expect(
      CreativeStreamEventSchema.safeParse({ type: "scene", payload: {} })
        .success,
    ).toBe(false);
    expect(
      CreativeStreamEventSchema.safeParse({ type: "unverified", payload: {} })
        .success,
    ).toBe(false);
  });
  it("requires reason and resolvable evidence on every decision", () => {
    expect(
      AgentDecisionSchema.safeParse({
        type: "finish",
        answer: "结论",
        reason: "依据观察",
        evidence: [{ observationId: "obs-1", field: "matches.0.case.id", value: "knowledge-04" }],
      }).success,
    ).toBe(true);
    expect(
      AgentDecisionSchema.safeParse({ type: "finish", answer: "结论" }).success,
    ).toBe(false);
    expect(
      AgentEvidenceSchema.safeParse({ observationId: "", field: "x", value: "y" })
        .success,
    ).toBe(false);
    expect(
      AgentDecisionSchema.safeParse({
        type: "finish",
        answer: "结论",
        reason: "依据",
        evidence: [],
        gapDecision: { type: "paid-generation" },
      }).success,
    ).toBe(true);
    expect(
      AgentInputSchema.safeParse({
        objective: "补缺口",
        allowVideoGeneration: false,
        maxPaidCalls: 1,
        candidateMaterials: [demoCases[0].materials[0]],
      }).success,
    ).toBe(true);
  });

  it("classifies tool capabilities into read-only / idempotent / side-effect-cost", () => {
    expect(AgentToolCapabilitySchema.options).toEqual([
      "read-only",
      "idempotent",
      "side-effect-cost",
    ]);
    expect(GapDecisionSchema.safeParse({ type: "subtitle-card" }).success).toBe(
      true,
    );
  });

  it("constrains model tools and their observation payloads", () => {
    expect(
      AgentDecisionSchema.safeParse({
        type: "tool",
        name: "shell",
        arguments: { command: "ls" },
      }).success,
    ).toBe(false);
    expect(
      AgentDecisionSchema.safeParse({
        type: "tool",
        name: "get_video_metadata",
        arguments: { uploadedFileName: "../../private.mp4" },
      }).success,
    ).toBe(false);
    expect(
      AgentObservationSchema.safeParse({
        name: "call_seedance",
        jobId: "job",
        status: "unknown",
      }).success,
    ).toBe(false);
  });
  it("accepts persisted answers and signed uploaded image references", () => {
    expect(
      PlanningMemorySchema.parse({
        answers: [{ questionId: "cta", value: "到店领取" }],
      }).answers[0].value,
    ).toBe("到店领取");
    expect(
      SeedanceImageUrlSchema.safeParse(
        "/media/00000000-0000-0000-0000-000000000001.jpg?access=payload.signature",
      ).success,
    ).toBe(true);
    expect(
      SeedanceImageUrlSchema.safeParse(
        "/media/../../private.jpg?access=payload.signature",
      ).success,
    ).toBe(false);
  });
});
import {
  ContentBriefSchema,
  GeneratedTimelineSchema,
  MaterialAssetSchema,
  ViralStructureSchema,
  VideoUnderstandingOutputSchema,
  VideoSceneDescriptionSchema,
  MaterialUnderstandingOutputSchema,
  MaterialUnderstandingItemSchema,
  MaterialDiagnosisSchema,
  PipelineStageSchema,
  PipelineRunStatusSchema,
  ShotTypeSchema,
  RhythmPatternSchema,
  VideoSourceInputSchema,
  StructureAnalysisInputSchema,
  OrchestratorInputSchema,
  StepTimingSchema,
  VideoGenerationPrepSchema,
  AiPipelineRunSchema,
  CreativeRunSchema,
  ExecutablePlanSchema,
  GenerationRouteSchema,
  JobStatusSchema,
  PackagingAtomSchema,
  SceneGenerationPlanSchema,
  SeedanceGenerationInputSchema,
  SeedanceTaskStatusSchema,
  StoryboardDraftSchema,
  VideoJobSchema,
  VersionVariantSchema,
  WorkflowJobSchema,
  demoCases,
  fixtures,
} from "../src/index";

describe("structure protocol contracts", () => {
  it("accepts every shipped demo structure and timeline fixture", () => {
    for (const demoCase of demoCases) {
      expect(() =>
        ViralStructureSchema.parse(demoCase.structure),
      ).not.toThrow();
      expect(() =>
        GeneratedTimelineSchema.parse(demoCase.timeline),
      ).not.toThrow();
    }
  });

  it("accepts every shipped demo brief fixture", () => {
    for (const demoCase of demoCases) {
      expect(() => ContentBriefSchema.parse(demoCase.brief)).not.toThrow();
    }
  });

  it("accepts every shipped demo material fixture", () => {
    for (const demoCase of demoCases) {
      for (const material of demoCase.materials) {
        expect(() => MaterialAssetSchema.parse(material)).not.toThrow();
      }
    }
  });

  it("every demo scene maps back to a slot defined in its structure", () => {
    for (const demoCase of demoCases) {
      const slotIds = new Set(demoCase.structure.slots.map((slot) => slot.id));
      for (const scene of demoCase.timeline.scenes) {
        for (const sourceId of scene.sourceSlotIds) {
          expect(slotIds.has(sourceId)).toBe(true);
        }
      }
    }
  });

  it("every demo material usableForSlotIds references existing slots", () => {
    for (const demoCase of demoCases) {
      const slotIds = new Set(demoCase.structure.slots.map((slot) => slot.id));
      for (const material of demoCase.materials) {
        for (const slotId of material.usableForSlotIds) {
          expect(slotIds.has(slotId)).toBe(true);
        }
      }
    }
  });

  it("rejects generated timelines without mapped source slots", () => {
    const invalidTimeline = {
      id: "timeline-invalid",
      title: "Invalid",
      totalDurationSeconds: 12,
      scenes: [
        {
          id: "scene-1",
          startSeconds: 0,
          durationSeconds: 6,
          title: "Missing mapping",
          script: "This should fail",
          visualDirection: "No slot mapping",
          sourceSlotIds: [],
          packaging: [],
        },
      ],
      packagingSummary: [],
      validationNotes: [],
    };

    expect(() => GeneratedTimelineSchema.parse(invalidTimeline)).toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Pipeline Enums
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — pipeline enums", () => {
  it("PipelineStageSchema accepts all 5 pipeline stages", () => {
    const stages = [
      "sample-video-understanding",
      "structure-analysis",
      "reference-analysis",
      "brief-completion",
      "material-understanding",
      "transfer-planning",
      "storyboard",
      "asset-diagnosis",
      "executable-plan",
      "video-task",
      "preview-render",
      "video-generation",
    ];
    for (const stage of stages) {
      expect(() => PipelineStageSchema.parse(stage)).not.toThrow();
    }
  });

  it("PipelineStageSchema rejects invalid stage names", () => {
    expect(() => PipelineStageSchema.parse("unknown-stage")).toThrow();
    expect(() => PipelineStageSchema.parse("")).toThrow();
    expect(() => PipelineStageSchema.parse("video-understanding")).toThrow();
  });

  it("PipelineRunStatusSchema accepts all 4 status values", () => {
    for (const status of [
      "queued",
      "running",
      "succeeded",
      "failed",
      "fallback",
      "skipped",
    ]) {
      expect(() => PipelineRunStatusSchema.parse(status)).not.toThrow();
    }
  });

  it("PipelineRunStatusSchema rejects invalid status values", () => {
    expect(() => PipelineRunStatusSchema.parse("pending")).toThrow();
    expect(() => PipelineRunStatusSchema.parse("completed")).toThrow();
    expect(() => PipelineRunStatusSchema.parse("")).toThrow();
  });

  it("ShotTypeSchema accepts all 7 shot types", () => {
    const types = [
      "wide",
      "medium",
      "close_up",
      "detail",
      "motion",
      "static",
      "fast_cut",
    ];
    for (const t of types) {
      expect(() => ShotTypeSchema.parse(t)).not.toThrow();
    }
  });

  it("ShotTypeSchema rejects unknown shot types", () => {
    expect(() => ShotTypeSchema.parse("unknown")).toThrow();
    expect(() => ShotTypeSchema.parse("pan")).toThrow();
  });

  it("RhythmPatternSchema accepts all 4 patterns", () => {
    for (const p of ["fast_cut", "slow_build", "balanced", "irregular"]) {
      expect(() => RhythmPatternSchema.parse(p)).not.toThrow();
    }
  });

  it("RhythmPatternSchema rejects unknown patterns", () => {
    expect(() => RhythmPatternSchema.parse("random")).toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Video Source Input
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — video source input", () => {
  it("accepts URL-based input", () => {
    const input = {
      sourceType: "url",
      url: "https://cdn.example.com/videos/sample.mp4",
    };
    expect(() => VideoSourceInputSchema.parse(input)).not.toThrow();
  });

  it("accepts Base64 input", () => {
    const input = {
      sourceType: "base64",
      content: "AAAAIGZ0eXBpc29t",
    };
    expect(() => VideoSourceInputSchema.parse(input)).not.toThrow();
  });

  it("accepts file path input", () => {
    const input = {
      sourceType: "file",
      filePath: "uploads/abc-123.mp4",
    };
    expect(() => VideoSourceInputSchema.parse(input)).not.toThrow();
  });

  it("rejects URL input with invalid URL", () => {
    const input = {
      sourceType: "url",
      url: "not-a-url",
    };
    expect(() => VideoSourceInputSchema.parse(input)).toThrow();
  });

  it("rejects base64 input with empty content", () => {
    const input = {
      sourceType: "base64",
      content: "",
    };
    expect(() => VideoSourceInputSchema.parse(input)).toThrow();
  });

  it("rejects unknown sourceType", () => {
    const input = {
      sourceType: "stream",
      url: "https://example.com",
    };
    expect(() => VideoSourceInputSchema.parse(input)).toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Video Understanding
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — video understanding", () => {
  it("accepts valid VideoUnderstandingOutput", () => {
    const output = {
      id: "vu-test-001",
      sampleName: "test.mp4",
      analyzedAt: "2026-06-07T10:00:00Z",
      durationSeconds: 31,
      scenes: [
        {
          sceneIndex: 0,
          startTimeSeconds: 0,
          endTimeSeconds: 5,
          description: "开场街口远景",
          objects: ["招牌", "人群"],
          actions: ["行走"],
          onScreenText: [],
          shotType: "wide",
        },
      ],
      overallSummary: "生活探店短视频，烟火气风格",
      styleNotes: ["真实感强"],
      detectedStructure: {
        estimatedPhases: ["hook", "cta"],
        rhythmPattern: "balanced",
        dominantShotTypes: ["wide"],
      },
      processingNotes: ["mock"],
    };
    expect(() => VideoUnderstandingOutputSchema.parse(output)).not.toThrow();
  });

  it("rejects VideoUnderstandingOutput with empty scenes", () => {
    const output = {
      id: "vu-test-002",
      sampleName: "test.mp4",
      analyzedAt: "2026-06-07T10:00:00Z",
      durationSeconds: 31,
      scenes: [],
      overallSummary: "test video summary here",
      styleNotes: [],
      detectedStructure: {
        estimatedPhases: ["hook"],
        rhythmPattern: "balanced",
        dominantShotTypes: [],
      },
      processingNotes: [],
    };
    expect(() => VideoUnderstandingOutputSchema.parse(output)).toThrow();
  });

  it("rejects VideoUnderstandingOutput with invalid shotType", () => {
    const output = {
      id: "vu-test-003",
      sampleName: "test.mp4",
      analyzedAt: "2026-06-07T10:00:00Z",
      durationSeconds: 31,
      scenes: [
        {
          sceneIndex: 0,
          startTimeSeconds: 0,
          endTimeSeconds: 5,
          description: "test scene",
          objects: [],
          actions: [],
          onScreenText: [],
          shotType: "pan",
        },
      ],
      overallSummary: "test video summary here",
      styleNotes: [],
      detectedStructure: {
        estimatedPhases: ["hook"],
        rhythmPattern: "balanced",
        dominantShotTypes: [],
      },
      processingNotes: [],
    };
    expect(() => VideoUnderstandingOutputSchema.parse(output)).toThrow();
  });

  it("validates VideoSceneDescription separately", () => {
    const scene = {
      sceneIndex: 0,
      startTimeSeconds: 0,
      endTimeSeconds: 5,
      description: "test scene description",
      objects: ["obj1"],
      actions: ["act1"],
      onScreenText: ["text1"],
      shotType: "close_up",
    };
    expect(() => VideoSceneDescriptionSchema.parse(scene)).not.toThrow();
  });

  it("accepts StructureAnalysisInput with valid video understanding", () => {
    const input = {
      videoUnderstanding: {
        id: "vu-test",
        sampleName: "test.mp4",
        analyzedAt: "2026-06-07T10:00:00Z",
        durationSeconds: 31,
        scenes: [
          {
            sceneIndex: 0,
            startTimeSeconds: 0,
            endTimeSeconds: 5,
            description: "test scene",
            objects: [],
            actions: [],
            onScreenText: [],
            shotType: "medium",
          },
        ],
        overallSummary: "test video summary for contract",
        styleNotes: [],
        detectedStructure: {
          estimatedPhases: ["hook"],
          rhythmPattern: "balanced",
          dominantShotTypes: [],
        },
        processingNotes: [],
      },
      templateId: "local-life-record",
      sampleName: "test.mp4",
    };
    expect(() => StructureAnalysisInputSchema.parse(input)).not.toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Material Understanding
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — material understanding", () => {
  it("accepts valid MaterialUnderstandingOutput", () => {
    const output = {
      id: "mu-test-001",
      analyzedMaterials: [
        {
          assetId: "asset-1",
          slotId: "slot-1",
          relevanceScore: 0.85,
          reasoning: "直接匹配，标签重叠度高",
          suggestedUse: "直接用于 hook 场景",
        },
      ],
      coverageAssessment: "1/4 槽位有合适素材",
      coverageScore: 0.25,
      materialGaps: [
        {
          slotId: "slot-2",
          slotRole: "路线展开",
          reason: "缺少移动镜头素材",
        },
      ],
      recommendations: ["需要补充素材"],
    };
    expect(() => MaterialUnderstandingOutputSchema.parse(output)).not.toThrow();
  });

  it("rejects MaterialUnderstandingOutput with score > 1", () => {
    const output = {
      id: "mu-test-002",
      analyzedMaterials: [],
      coverageAssessment: "test",
      coverageScore: 1.5,
      materialGaps: [],
      recommendations: [],
    };
    expect(() => MaterialUnderstandingOutputSchema.parse(output)).toThrow();
  });

  it("rejects MaterialUnderstandingItem with score < 0", () => {
    const item = {
      assetId: "asset-1",
      slotId: "slot-1",
      relevanceScore: -0.1,
      reasoning: "test",
      suggestedUse: "test",
    };
    expect(() => MaterialUnderstandingItemSchema.parse(item)).toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Pipeline Run
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — AiPipelineRun", () => {
  it("accepts valid pipeline run with succeeded status", () => {
    const run = {
      id: "run-001",
      stage: "transfer-planning",
      status: "succeeded",
      provider: "deepseek",
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:05Z",
      startedAt: "2026-06-07T10:00:00Z",
      completedAt: "2026-06-07T10:00:05Z",
      inputHash: "hash-transfer-001",
      progress: 100,
      fallbackUsed: false,
    };
    expect(() => AiPipelineRunSchema.parse(run)).not.toThrow();
  });

  it("accepts valid pipeline run with failed status and error", () => {
    const run = {
      id: "run-002",
      stage: "material-understanding",
      status: "failed",
      provider: "deepseek",
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:03Z",
      error: "DeepSeek API rate limited (429)",
    };
    expect(() => AiPipelineRunSchema.parse(run)).not.toThrow();
  });

  it("accepts valid pipeline run with queued status", () => {
    const run = {
      id: "run-003",
      stage: "video-generation",
      status: "queued",
      provider: "seedance",
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:00Z",
    };
    expect(() => AiPipelineRunSchema.parse(run)).not.toThrow();
  });

  it("accepts explicit fallback stage metadata", () => {
    const run = AiPipelineRunSchema.parse({
      id: "run-006",
      stage: "asset-diagnosis",
      status: "fallback",
      provider: "deterministic",
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:01Z",
      inputHash: "hash-diagnosis-001",
      fallbackUsed: true,
      fallbackReason: "AI planning service unavailable",
    });

    expect(run.fallbackUsed).toBe(true);
    expect(run.fallbackReason).toContain("unavailable");
  });

  it("rejects pipeline run with invalid stage", () => {
    const run = {
      id: "run-004",
      stage: "invalid-stage",
      status: "running",
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:01Z",
    };
    expect(() => AiPipelineRunSchema.parse(run)).toThrow();
  });

  it("rejects pipeline run with invalid status", () => {
    const run = {
      id: "run-005",
      stage: "sample-video-understanding",
      status: "pending",
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:01Z",
    };
    expect(() => AiPipelineRunSchema.parse(run)).toThrow();
  });

  it("validates a creative run with stage provenance and artifacts", () => {
    const demo = demoCases[0];
    const storyboard = StoryboardDraftSchema.parse({
      id: "storyboard-contract-001",
      title: "Contract storyboard",
      totalDurationSeconds: Math.min(
        30,
        Math.max(15, demo.timeline.totalDurationSeconds),
      ),
      scenes: demo.timeline.scenes.slice(0, 5).map((scene) => ({
        id: `draft-${scene.id}`,
        purpose: scene.title,
        startSeconds: scene.startSeconds,
        durationSeconds: scene.durationSeconds,
        visualDirection: scene.visualDirection,
        subtitleDraft: scene.script,
        requiredAssetTypes: ["image"],
        referenceSource: "Reference structure",
        sourceSlotIds: scene.sourceSlotIds,
        knowledgeCaseIds: [],
      })),
      knowledgeMatches: [],
      assumptions: [],
    });
    const diagnosis = MaterialDiagnosisSchema.parse({
      id: "diagnosis-contract-001",
      storyboardId: storyboard.id,
      coverageScore: 0.5,
      items: storyboard.scenes.map((scene) => ({
        sceneId: scene.id,
        status: "missing",
        impact: "Material coverage needs AI assistance.",
        recommendedActions: ["aigc"],
        materialAssetIds: [],
      })),
    });
    const executablePlan = ExecutablePlanSchema.parse({
      id: "plan-contract-001",
      storyboardId: storyboard.id,
      diagnosisId: diagnosis.id,
      timeline: demo.timeline,
      generationRoutes: demo.timeline.scenes.map((scene) => ({
        sceneId: scene.id,
        route: "remotion-composite",
        reason: "Use renderable fallback route for contract validation.",
        inputAssets: scene.materialAssetIds,
        params: {},
        expectedOutput: "rendered-composite",
        fallbackRoute: "remotion-composite",
        displayLabel: "Renderable preview",
        packagingAtoms: [],
        knowledgeCaseIds: [],
      })),
      status: "ready",
    });
    const run = CreativeRunSchema.parse({
      id: "creative-run-001",
      status: "fallback",
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:10Z",
      fallbackUsed: true,
      fallbackReason: "AI planning service unavailable",
      stages: [
        {
          id: "creative-run-001-reference",
          stage: "reference-analysis",
          status: "succeeded",
          provider: "imported",
          createdAt: "2026-06-07T10:00:00Z",
          updatedAt: "2026-06-07T10:00:01Z",
          inputHash: "hash-reference",
        },
        {
          id: "creative-run-001-diagnosis",
          stage: "asset-diagnosis",
          status: "fallback",
          provider: "deterministic",
          createdAt: "2026-06-07T10:00:05Z",
          updatedAt: "2026-06-07T10:00:06Z",
          inputHash: "hash-diagnosis",
          fallbackUsed: true,
          fallbackReason: "AI planning service unavailable",
        },
      ],
      storyboard,
      diagnosis,
      executablePlan,
    });

    expect(run.stages.map((stage) => stage.stage)).toEqual([
      "reference-analysis",
      "asset-diagnosis",
    ]);
    expect(run.fallbackUsed).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Orchestrator
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — orchestrator", () => {
  it("accepts valid OrchestratorInput", () => {
    const dc = demoCases[0];
    const input = {
      sampleName: "test.mp4",
      templateId: dc.structure.templateId,
      durationSeconds: 31,
      brief: dc.brief,
      materials: dc.materials,
    };
    expect(() => OrchestratorInputSchema.parse(input)).not.toThrow();
  });

  it("accepts valid StepTiming", () => {
    const timing = {
      stepName: "sampleVideoUnderstanding",
      durationMs: 1200,
    };
    expect(() => StepTimingSchema.parse(timing)).not.toThrow();
  });

  it("rejects StepTiming with negative durationMs", () => {
    const timing = {
      stepName: "test",
      durationMs: -1,
    };
    expect(() => StepTimingSchema.parse(timing)).toThrow();
  });

  it("accepts valid VideoGenerationPrep", () => {
    const prep = {
      readyForGeneration: true,
      scenesForGeneration: [
        {
          sceneId: "scene-1",
          sceneTitle: "入口钩子",
          prompt: "test prompt",
          durationSeconds: 3,
          ratio: "16:9",
          sourceSlotPhase: "hook",
        },
      ],
      estimatedTotalDuration: 31,
      notes: ["准备 1 个 Seedance 生成任务"],
    };
    expect(() => VideoGenerationPrepSchema.parse(prep)).not.toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Video Generation Job
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — video generation job", () => {
  it("accepts successful video generation job", () => {
    const job = {
      jobId: "job-001",
      status: "succeeded",
      input: {
        sceneId: "scene-1",
        prompt: "test prompt for video generation",
        durationSeconds: 5,
        ratio: "16:9",
      },
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:12Z",
      resultUrl: "https://cdn.example.com/generated/video.mp4",
      fallbackUsed: false,
      seedanceTaskId: "seedance-task-abc",
    };
    expect(() => VideoJobSchema.parse(job)).not.toThrow();
  });

  it("accepts failed video generation job", () => {
    const job = {
      jobId: "job-002",
      status: "failed",
      input: {
        sceneId: "scene-2",
        prompt: "test prompt",
        durationSeconds: 5,
      },
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:05Z",
      error: "Seedance API timeout",
      fallbackUsed: true,
    };
    expect(() => VideoJobSchema.parse(job)).not.toThrow();
  });

  it("rejects job with invalid status", () => {
    const job = {
      jobId: "job-003",
      status: "pending",
      input: {
        sceneId: "scene-1",
        prompt: "test",
        durationSeconds: 5,
      },
      createdAt: "2026-06-07T10:00:00Z",
      updatedAt: "2026-06-07T10:00:01Z",
    };
    expect(() => VideoJobSchema.parse(job)).toThrow();
  });

  it("accepts SeedanceGenerationInput", () => {
    const input = {
      sceneId: "scene-1",
      prompt: "学校旁边这条夜市，最像放学后的家。",
      durationSeconds: 4,
      ratio: "16:9",
    };
    expect(() => SeedanceGenerationInputSchema.parse(input)).not.toThrow();
  });

  it("rejects SeedanceGenerationInput under the model duration limit", () => {
    const input = {
      sceneId: "scene-too-short",
      prompt: "test prompt for a segment that is too short",
      durationSeconds: 3,
      ratio: "16:9",
    };
    expect(() => SeedanceGenerationInputSchema.parse(input)).toThrow();
  });

  it("rejects SeedanceGenerationInput over the per-segment duration limit", () => {
    const input = {
      sceneId: "scene-too-long",
      prompt: "test prompt for a segment that is too long",
      durationSeconds: 16,
      ratio: "16:9",
    };
    expect(() => SeedanceGenerationInputSchema.parse(input)).toThrow();
  });

  it("accepts all SeedanceTaskStatus values", () => {
    for (const status of ["queued", "running", "succeeded", "failed"]) {
      const task = {
        taskId: "task-1",
        status,
        createdAt: "2026-06-07T10:00:00Z",
        updatedAt: "2026-06-07T10:00:01Z",
      };
      expect(() => SeedanceTaskStatusSchema.parse(task)).not.toThrow();
    }
  });
});

// ═══════════════════════════════════════════════════════════════
// Sprint 2 Schema Contracts — Fixtures
// ═══════════════════════════════════════════════════════════════

describe("Sprint 2 schemas — pipeline fixtures", () => {
  it("video-understanding fixture satisfies VideoUnderstandingOutputSchema", () => {
    expect(() =>
      VideoUnderstandingOutputSchema.parse(fixtures.videoUnderstanding),
    ).not.toThrow();
  });

  it("material-understanding fixture satisfies MaterialUnderstandingOutputSchema", () => {
    expect(() =>
      MaterialUnderstandingOutputSchema.parse(fixtures.materialUnderstanding),
    ).not.toThrow();
  });

  it("video-generation-job fixture satisfies VideoJobSchema", () => {
    expect(() =>
      VideoJobSchema.parse(fixtures.videoGenerationJob),
    ).not.toThrow();
  });

  it("pipeline-run fixture satisfies AiPipelineRunSchema", () => {
    expect(() => AiPipelineRunSchema.parse(fixtures.pipelineRun)).not.toThrow();
  });

  it("video-understanding fixture has expected scene count", () => {
    const vu = fixtures.videoUnderstanding;
    expect(vu.scenes.length).toBe(4);
    expect(vu.detectedStructure.rhythmPattern).toBe("balanced");
    expect(vu.overallSummary.length).toBeGreaterThan(10);
  });

  it("material-understanding fixture has expected gap count", () => {
    const mu = fixtures.materialUnderstanding;
    expect(mu.analyzedMaterials.length).toBe(3);
    expect(mu.materialGaps.length).toBe(1);
    expect(mu.coverageScore).toBe(0.72);
  });

  it("video-generation-job fixture shows succeeded status", () => {
    const job = fixtures.videoGenerationJob;
    expect(job.status).toBe("succeeded");
    expect(job.resultUrl).toBeTruthy();
    expect(job.fallbackUsed).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════
// PRO-01 Shared Workflow Protocol — publishable generation plans
// ═══════════════════════════════════════════════════════════════

const routeValues = [
  "material-reuse",
  "crop-zoom",
  "subtitle-packaging",
  "dynamic-card",
  "seedance-video",
  "remotion-composite",
  "hyperframes-html",
  "hybrid",
] as const;

function workflowScenePlan(route: (typeof routeValues)[number]) {
  return {
    sceneId: `scene-${route}`,
    route,
    reason: `该片段适合使用 ${route} 路线，因为素材和表达目标匹配。`,
    inputAssets:
      route === "material-reuse" || route === "crop-zoom"
        ? ["asset-product-demo"]
        : [],
    params: {
      prompt:
        route === "seedance-video" ? "生成一个城市夜景开场镜头" : undefined,
      subtitleStyle:
        route === "subtitle-packaging" ? "强节奏大字幕" : undefined,
      htmlTemplate: route === "hyperframes-html" ? "text-card" : undefined,
      subRoutes:
        route === "hybrid"
          ? [
              {
                route: "remotion-composite",
                reason: "主体信息用程序化合成兜底。",
              },
              {
                route: "subtitle-packaging",
                reason: "字幕层增强节奏。",
              },
            ]
          : undefined,
    },
    expectedOutput:
      route === "seedance-video" ? "generated-video" : "rendered-segment",
    fallbackRoute: "remotion-composite",
    displayLabel:
      route === "material-reuse"
        ? "素材复用"
        : route === "hyperframes-html"
          ? "文字动画"
          : "可渲染方案",
    packagingAtoms: [
      {
        id: `atom-${route}`,
        kind: "subtitle-style",
        label: "重点字幕",
        description: "用高对比字幕突出关键句。",
        params: { weight: "bold" },
      },
    ],
    knowledgeCaseIds: ["case-local-life-03"],
  };
}

describe("PRO-01 shared workflow protocol", () => {
  it("GenerationRouteSchema accepts every publishable route and rejects legacy route names", () => {
    for (const route of routeValues) {
      expect(() => GenerationRouteSchema.parse(route)).not.toThrow();
    }

    for (const legacyRoute of [
      "reuse",
      "crop",
      "packaging",
      "aigc",
      "compose",
    ]) {
      expect(() => GenerationRouteSchema.parse(legacyRoute)).toThrow();
    }
  });

  it("SceneGenerationPlanSchema requires route rationale, assets, params, expected output, fallback, and display label", () => {
    const plan = SceneGenerationPlanSchema.parse(
      workflowScenePlan("seedance-video"),
    );

    expect(plan.route).toBe("seedance-video");
    expect(plan.params.prompt).toContain("城市夜景");
    expect(plan.fallbackRoute).toBe("remotion-composite");
    expect(plan.displayLabel).toBe("可渲染方案");

    const missingRequiredFields = {
      sceneId: "scene-bad",
      route: "seedance-video",
      reason: "缺少必填路线字段",
    };

    expect(() =>
      SceneGenerationPlanSchema.parse(missingRequiredFields),
    ).toThrow();
  });

  it("SceneGenerationPlanSchema covers every route type including hybrid subroutes", () => {
    for (const route of routeValues) {
      expect(() =>
        SceneGenerationPlanSchema.parse(workflowScenePlan(route)),
      ).not.toThrow();
    }

    const hybrid = SceneGenerationPlanSchema.parse(workflowScenePlan("hybrid"));
    expect(hybrid.params.subRoutes).toHaveLength(2);
  });

  it("SceneGenerationPlanSchema rejects external-only fallback routes", () => {
    expect(() =>
      SceneGenerationPlanSchema.parse({
        ...workflowScenePlan("material-reuse"),
        fallbackRoute: "seedance-video",
      }),
    ).toThrow();
  });

  it("PackagingAtomSchema and VersionVariantSchema validate publishable plan metadata", () => {
    expect(() =>
      PackagingAtomSchema.parse({
        id: "atom-cover-1",
        kind: "cover-suggestion",
        label: "封面建议",
        description: "封面使用门头近景加一句痛点标题。",
        params: { titlePlacement: "top" },
      }),
    ).not.toThrow();

    for (const variant of [
      "balanced",
      "high-click",
      "high-convert",
      "high-rhythm",
      "high-quality",
    ]) {
      expect(() => VersionVariantSchema.parse(variant)).not.toThrow();
    }
  });

  it("JobStatusSchema validates queued/rendering/succeeded/failed/fallback status details", () => {
    for (const status of ["queued", "rendering", "succeeded"]) {
      expect(() =>
        JobStatusSchema.parse({
          status,
          progress: status === "succeeded" ? 100 : 20,
          updatedAt: "2026-06-12T10:00:00Z",
        }),
      ).not.toThrow();
    }

    expect(() =>
      JobStatusSchema.parse({
        status: "failed",
        progress: 45,
        failureReason: "Seedance 未配置，无法调用外部生成。",
        updatedAt: "2026-06-12T10:00:00Z",
      }),
    ).not.toThrow();

    expect(() =>
      JobStatusSchema.parse({
        status: "fallback",
        progress: 100,
        failureReason: "Seedance 未配置。",
        fallbackLabel: "已改用 Remotion 合成",
        updatedAt: "2026-06-12T10:00:00Z",
      }),
    ).not.toThrow();

    expect(() =>
      JobStatusSchema.parse({
        status: "failed",
        progress: 40,
        updatedAt: "2026-06-12T10:00:00Z",
      }),
    ).toThrow();
  });

  it("WorkflowJobSchema supports full video jobs, single-scene redo, fallback, and artifact references", () => {
    const fullJob = WorkflowJobSchema.parse({
      jobId: "workflow-job-1",
      planId: "plan-1",
      mode: "full-video",
      status: {
        status: "fallback",
        progress: 100,
        failureReason: "Seedance 未配置。",
        fallbackLabel: "已改用 Remotion 合成",
        updatedAt: "2026-06-12T10:00:00Z",
      },
      versionVariant: "high-click",
      scenePlans: [
        workflowScenePlan("material-reuse"),
        workflowScenePlan("hyperframes-html"),
        workflowScenePlan("seedance-video"),
      ],
      artifacts: [
        {
          id: "artifact-preview",
          type: "preview",
          url: "/renders/workflow-job-1-preview.mp4",
          label: "预览视频",
        },
        {
          id: "artifact-download",
          type: "download",
          url: "/api/video/jobs/workflow-job-1/download",
          label: "下载成片",
        },
      ],
      createdAt: "2026-06-12T09:59:00Z",
      updatedAt: "2026-06-12T10:00:00Z",
    });

    expect(fullJob.scenePlans).toHaveLength(3);
    expect(fullJob.artifacts[0].type).toBe("preview");

    expect(() =>
      WorkflowJobSchema.parse({
        ...fullJob,
        mode: "scene-regeneration",
        targetSceneId: "scene-hyperframes-html",
        scenePlans: [workflowScenePlan("hyperframes-html")],
      }),
    ).not.toThrow();

    expect(() =>
      WorkflowJobSchema.parse({
        ...fullJob,
        mode: "scene-regeneration",
        targetSceneId: "missing-scene",
      }),
    ).toThrow();
  });

  it("workflow protocol fixtures cover positive and negative route/job examples", () => {
    const protocol = fixtures.workflowProtocol;
    const fixtureRoutes = new Set(
      protocol.scenePlans.map((plan) => plan.route),
    );

    for (const route of routeValues) {
      expect(fixtureRoutes.has(route)).toBe(true);
    }

    for (const plan of protocol.scenePlans) {
      expect(() => SceneGenerationPlanSchema.parse(plan)).not.toThrow();
    }

    expect(() => WorkflowJobSchema.parse(protocol.workflowJob)).not.toThrow();
    expect(protocol.workflowJob.status.status).toBe("fallback");
    expect(protocol.workflowJob.status.failureReason).toContain(
      "Seedance 未配置",
    );
    expect(
      protocol.workflowJob.artifacts.map((artifact) => artifact.type),
    ).toEqual(["preview", "download"]);

    expect(() =>
      SceneGenerationPlanSchema.parse(
        protocol.invalidScenePlans.missingRequiredFields,
      ),
    ).toThrow();
    expect(() =>
      SceneGenerationPlanSchema.parse(
        protocol.invalidScenePlans.externalFallback,
      ),
    ).toThrow();
    expect(() =>
      SceneGenerationPlanSchema.parse(
        protocol.invalidScenePlans.hybridWithoutSubroutes,
      ),
    ).toThrow();
    expect(() => JobStatusSchema.parse(protocol.invalidJobStatus)).toThrow();
    expect(() =>
      WorkflowJobSchema.parse(protocol.invalidWorkflowJob),
    ).toThrow();
  });
});
