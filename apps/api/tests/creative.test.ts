import { describe, expect, it } from "vitest";
import {
  ContentBriefSchema,
  CreativeRunSchema,
  CreativeQuestionSetSchema,
  ExecutablePlanSchema,
  MaterialDiagnosisSchema,
  SceneGenerationPlanSchema,
  StoryboardDraftSchema,
  demoCases,
  type MaterialAsset,
} from "@bod/shared";
import { createApp } from "../src/app";

const demo = demoCases[0];

function brief(overrides: Record<string, unknown> = {}) {
  return {
    ...demo.brief,
    title: "校园门口新开的咖啡车",
    audience: "附近学生和上班族",
    goal: "drive offline visit",
    keyMessage: "三分钟买到一杯有记忆点的咖啡",
    sourceText: "门口咖啡车，手冲，早八优惠",
    ...overrides,
  };
}

function basePayload(materials: MaterialAsset[] = demo.materials) {
  return {
    structure: demo.structure,
    brief: brief(),
    materials,
    options: {
      pacing: "balanced",
      subtitleDensity: "medium",
      versionLabel: "稳态展示版",
    },
  };
}

describe("Creative staged API", () => {
  const app = createApp();
  it("streams a validated canonical result and explicit completion", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/creative/pipeline/stream",
      payload: basePayload(),
    });
    expect(response.headers["content-type"]).toContain("text/event-stream");
    const events = response.body
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => JSON.parse(line.slice(5)));
    expect(events.at(-1).type).toBe("done");
    expect(
      CreativeRunSchema.parse(
        events.find((event) => event.type === "result").payload.run,
      ).status,
    ).toBe("fallback");
  });

  it("returns key creative questions only when the brief is incomplete", async () => {
    const incomplete = await app.inject({
      method: "POST",
      url: "/api/creative/questions",
      payload: {
        ...basePayload([]),
        brief: brief({ audience: "  ", goal: "  ", keyMessage: "  " }),
      },
    });
    expect(incomplete.statusCode).toBe(200);
    const questions = CreativeQuestionSetSchema.parse(incomplete.json());
    expect(questions.questions.length).toBeGreaterThan(0);
    expect(questions.questions.length).toBeLessThanOrEqual(3);

    const complete = await app.inject({
      method: "POST",
      url: "/api/creative/questions",
      payload: basePayload(),
    });
    expect(complete.statusCode).toBe(200);
    expect(
      CreativeQuestionSetSchema.parse(complete.json()).questions,
    ).toHaveLength(0);
  });

  it("completes missing brief fields from a topic without overwriting user input", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/creative/brief-completion",
      payload: {
        structure: demo.structure,
        brief: {
          ...demo.brief,
          title: "把校园夜市拍出家乡烟火气",
          audience: "",
          goal: "",
          keyMessage: "夜市最动人的不是摊位多，而是放学后一起慢下来。",
          sourceText: "",
        },
        materials: [],
      },
    });

    expect(res.statusCode).toBe(200);
    const completed = ContentBriefSchema.parse(res.json().brief);
    expect(completed.title).toBe("把校园夜市拍出家乡烟火气");
    expect(completed.keyMessage).toBe(
      "夜市最动人的不是摊位多，而是放学后一起慢下来。",
    );
    expect(completed.audience).toContain("校园");
    expect(completed.goal.length).toBeGreaterThan(2);
    expect(completed.sourceText.length).toBeGreaterThan(2);
    expect(res.json().assumptions.length).toBeGreaterThan(0);
  });

  it("runs the unified creative pipeline and returns storyboard, diagnosis, and executable plan together", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/creative/pipeline",
      payload: basePayload(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    const storyboard = StoryboardDraftSchema.parse(body.storyboard);
    const diagnosis = MaterialDiagnosisSchema.parse(body.diagnosis);
    const plan = ExecutablePlanSchema.parse(body.executablePlan);
    const run = CreativeRunSchema.parse(body.run);

    expect(diagnosis.storyboardId).toBe(storyboard.id);
    expect(plan.storyboardId).toBe(storyboard.id);
    expect(plan.diagnosisId).toBe(diagnosis.id);
    expect(plan.timeline.scenes).toHaveLength(storyboard.scenes.length);
    expect(run.storyboard.id).toBe(storyboard.id);
    expect(run.diagnosis.id).toBe(diagnosis.id);
    expect(run.executablePlan.id).toBe(plan.id);
    expect(run.stages.map((stage) => stage.stage)).toContain("asset-diagnosis");
  });

  it("creates a storyboard draft with knowledge case references", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/creative/storyboard",
      payload: basePayload(),
    });

    expect(res.statusCode).toBe(200);
    const storyboard = StoryboardDraftSchema.parse(res.json());
    expect(storyboard.scenes.length).toBeGreaterThanOrEqual(5);
    expect(storyboard.scenes.length).toBeLessThanOrEqual(7);
    expect(storyboard.totalDurationSeconds).toBeGreaterThanOrEqual(15);
    expect(storyboard.totalDurationSeconds).toBeLessThanOrEqual(30);
    expect(storyboard.knowledgeMatches.length).toBeGreaterThan(0);
  });

  it("diagnoses material coverage from storyboard requirements", async () => {
    const storyboard = StoryboardDraftSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/creative/storyboard",
          payload: basePayload([]),
        })
      ).json(),
    );

    const noMaterials = await app.inject({
      method: "POST",
      url: "/api/creative/diagnosis",
      payload: { storyboard, materials: [] },
    });
    const emptyDiagnosis = MaterialDiagnosisSchema.parse(noMaterials.json());
    expect(emptyDiagnosis.items.some((item) => item.status === "missing")).toBe(
      true,
    );

    const textOnly = await app.inject({
      method: "POST",
      url: "/api/creative/diagnosis",
      payload: {
        storyboard,
        materials: [
          {
            id: "copy-1",
            type: "text",
            label: "优惠文案",
            description: "早八优惠和地址",
            tags: ["offer", "cta"],
            usableForSlotIds: [],
            strength: 0.8,
          },
        ],
      },
    });
    const textDiagnosis = MaterialDiagnosisSchema.parse(textOnly.json());
    expect(textDiagnosis.coverageScore).toBeGreaterThan(
      emptyDiagnosis.coverageScore,
    );
  });

  it("turns storyboard and diagnosis into an executable plan", async () => {
    const storyboard = StoryboardDraftSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/creative/storyboard",
          payload: basePayload(),
        })
      ).json(),
    );
    const diagnosis = MaterialDiagnosisSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/creative/diagnosis",
          payload: { storyboard, materials: demo.materials },
        })
      ).json(),
    );

    const res = await app.inject({
      method: "POST",
      url: "/api/creative/executable-plan",
      payload: { storyboard, diagnosis, materials: demo.materials },
    });

    expect(res.statusCode).toBe(200);
    const plan = ExecutablePlanSchema.parse(res.json());
    expect(plan.status).toBe("ready");
    expect(plan.timeline.scenes).toHaveLength(storyboard.scenes.length);
    expect(plan.generationRoutes).toHaveLength(storyboard.scenes.length);
    for (const route of plan.generationRoutes) {
      expect(() => SceneGenerationPlanSchema.parse(route)).not.toThrow();
    }
    expect(plan.generationRoutes[0]).toMatchObject({
      fallbackRoute: "remotion-composite",
    });
  });

  it("regenerates only the target scene", async () => {
    const storyboard = StoryboardDraftSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/creative/storyboard",
          payload: basePayload(),
        })
      ).json(),
    );
    const diagnosis = MaterialDiagnosisSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/creative/diagnosis",
          payload: { storyboard, materials: demo.materials },
        })
      ).json(),
    );
    const plan = ExecutablePlanSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/creative/executable-plan",
          payload: { storyboard, diagnosis, materials: demo.materials },
        })
      ).json(),
    );

    const target = plan.timeline.scenes[0];
    const res = await app.inject({
      method: "POST",
      url: `/api/creative/scenes/${encodeURIComponent(target.id)}/regenerate`,
      payload: {
        plan,
        patch: { subtitleDraft: "换一个更抓人的开头" },
      },
    });

    expect(res.statusCode).toBe(200);
    const updated = ExecutablePlanSchema.parse(res.json());
    expect(updated.timeline.scenes[0].script).toContain("换一个更抓人的开头");
    expect(updated.timeline.scenes.slice(1)).toEqual(
      plan.timeline.scenes.slice(1),
    );
    expect(updated.status).toBe("needs-regeneration");
  });
});
