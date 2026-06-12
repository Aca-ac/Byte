import { describe, expect, it } from "vitest";
import { SceneGenerationPlanSchema } from "@bod/shared";
import {
  HYPERFRAMES_RENDERER_STATUS,
  createHyperFramesRenderPlan,
} from "../src/index";

describe("HyperFrames reserved renderer interface", () => {
  it("builds an explicit reserved render plan for hyperframes-html scenes", () => {
    const scenePlan = SceneGenerationPlanSchema.parse({
      sceneId: "scene-hyperframes",
      route: "hyperframes-html",
      reason: "Text-heavy motion card works well as HTML.",
      inputAssets: [],
      params: {
        htmlTemplate: "text-card",
        copy: "Three proof points",
      },
      expectedOutput: "html-render",
      fallbackRoute: "remotion-composite",
      displayLabel: "Text motion card",
      packagingAtoms: [],
      knowledgeCaseIds: [],
    });

    const plan = createHyperFramesRenderPlan({
      scenePlan,
      outputPath: "renders/job-hyperframes.mp4",
    });

    expect(plan).toMatchObject({
      renderer: "hyperframes",
      status: HYPERFRAMES_RENDERER_STATUS,
      sceneId: "scene-hyperframes",
      htmlTemplate: "text-card",
      outputPath: "renders/job-hyperframes.mp4",
      fallbackRenderer: "remotion-composite",
    });
    expect(plan.data).toEqual({
      copy: "Three proof points",
    });
  });

  it("rejects non-hyperframes routes at the interface boundary", () => {
    const scenePlan = SceneGenerationPlanSchema.parse({
      sceneId: "scene-remotion",
      route: "remotion-composite",
      reason: "Composite timeline render.",
      inputAssets: [],
      params: {
        prompt: "Render with Remotion",
      },
      expectedOutput: "rendered-composite",
      fallbackRoute: "remotion-composite",
      displayLabel: "Composite",
      packagingAtoms: [],
      knowledgeCaseIds: [],
    });

    expect(() =>
      createHyperFramesRenderPlan({
        scenePlan,
        outputPath: "renders/job-remotion.mp4",
      }),
    ).toThrow("hyperframes-html");
  });
});
