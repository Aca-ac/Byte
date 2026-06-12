import type { SceneGenerationPlan } from "@bod/shared";

export const HYPERFRAMES_RENDERER_STATUS = "reserved" as const;

export interface HyperFramesRenderPlan {
  renderer: "hyperframes";
  status: typeof HYPERFRAMES_RENDERER_STATUS;
  sceneId: string;
  htmlTemplate: string;
  data: Record<string, unknown>;
  outputPath: string;
  fallbackRenderer: "remotion-composite";
  reason: string;
}

export function createHyperFramesRenderPlan(input: {
  scenePlan: SceneGenerationPlan;
  outputPath: string;
}): HyperFramesRenderPlan {
  if (input.scenePlan.route !== "hyperframes-html") {
    throw new Error("HyperFrames render plans require a hyperframes-html route");
  }

  const { htmlTemplate, ...data } = input.scenePlan.params;
  const template =
    typeof htmlTemplate === "string" && htmlTemplate.trim().length > 0
      ? htmlTemplate
      : "default-html-card";

  return {
    renderer: "hyperframes",
    status: HYPERFRAMES_RENDERER_STATUS,
    sceneId: input.scenePlan.sceneId,
    htmlTemplate: template,
    data,
    outputPath: input.outputPath,
    fallbackRenderer: "remotion-composite",
    reason:
      "HyperFrames HTML rendering interface is reserved; Remotion remains the fallback renderer until HTML rendering is enabled.",
  };
}
