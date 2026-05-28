import { demoCases, type GeneratedTimeline, type TemplateId } from "@bod/shared";

export function getDemoByTemplate(templateId: TemplateId) {
  return (
    demoCases.find(
      (demoCase) => demoCase.structure.templateId === templateId,
    ) ?? demoCases[0]
  );
}

export function getGapScenes(timeline: GeneratedTimeline) {
  return timeline.scenes.filter(
    (scene) => scene.gapHandledBy && scene.gapHandledBy !== "direct_asset",
  );
}

export function formatSeconds(seconds: number) {
  return `${Math.round(seconds)}s`;
}
