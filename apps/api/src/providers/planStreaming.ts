import {
  PlanStreamEventSchema,
  type PlanStreamEvent,
  type TimelineScene,
  type ViralStructure,
  type MaterialAsset,
  type GeneratedTimeline,
} from "@bod/shared";

export async function* parsePlanStream(
  chunks: AsyncIterable<string>,
  structure: ViralStructure,
  materials: MaterialAsset[],
): AsyncIterable<PlanStreamEvent> {
  let buffer = "";
  let gapReport = false;
  let timeline: GeneratedTimeline | undefined;
  const scenes: TimelineScene[] = [];
  const slots = new Set(structure.slots.map((slot) => slot.id));
  const assets = new Set(materials.map((asset) => asset.id));
  const parse = (line: string): PlanStreamEvent => {
    const event = PlanStreamEventSchema.parse(JSON.parse(line));
    if (event.type === "done")
      throw new Error("Model must end with timeline, not done");
    if (timeline) throw new Error("Unexpected event after final timeline");
    if (event.type === "gapReport") {
      if (gapReport) throw new Error("Duplicate gap report");
      for (const missing of event.payload.missingSlots)
        if (!slots.has(missing.slotId)) throw new Error("Unknown gap slot");
      for (const reusable of event.payload.reusableAssets)
        if (!slots.has(reusable.slotId) || !assets.has(reusable.assetId))
          throw new Error("Unknown reusable asset or slot");
      gapReport = true;
    }
    if (event.type === "scene") {
      const scene = event.payload;
      if (scene.sourceSlotIds.some((id) => !slots.has(id)))
        throw new Error("Unknown scene slot");
      if (scene.materialAssetIds.some((id) => !assets.has(id)))
        throw new Error("Unknown scene asset");
      if (scenes.some((previous) => previous.id === scene.id))
        throw new Error("Duplicate scene ID");
      const previous = scenes.at(-1);
      const expected = previous
        ? previous.startSeconds + previous.durationSeconds
        : 0;
      if (Math.abs(scene.startSeconds - expected) > 0.05)
        throw new Error("Non-contiguous scene timing");
      scenes.push(scene);
    }
    if (event.type === "timeline") {
      if (!gapReport || !scenes.length)
        throw new Error("Missing streamed plan events");
      if (JSON.stringify(event.payload.scenes) !== JSON.stringify(scenes))
        throw new Error("Final timeline differs from provisional scenes");
      const total = scenes.reduce(
        (sum, scene) => sum + scene.durationSeconds,
        0,
      );
      if (Math.abs(event.payload.totalDurationSeconds - total) > 0.05)
        throw new Error("Invalid total timeline duration");
      timeline = event.payload;
    }
    return event;
  };
  for await (const chunk of chunks) {
    buffer += chunk;
    if (buffer.length > 1_000_000)
      throw new Error("Stream line exceeded size budget");
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) yield parse(line);
    }
  }
  if (buffer.trim()) yield parse(buffer.trim());
  if (!timeline) throw new Error("Incomplete model stream");
  yield { type: "done" };
}
