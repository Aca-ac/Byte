import { describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { parsePlanStream } from "../src/providers/planStreaming";
import { createMockAiProvider } from "../src/providers/mockProvider";

describe("incremental plan parsing", () => {
  it("emits a validated scene before the remaining model output arrives", async () => {
    const example = demoCases[0];
    const result = await createMockAiProvider().generatePlan({
      structure: example.structure,
      brief: example.brief,
      materials: example.materials,
      options: {},
    });
    let advanced = false;
    async function* chunks() {
      const line = JSON.stringify({
        type: "scene",
        payload: example.timeline.scenes[0],
      });
      yield line.slice(0, 15);
      yield `${line.slice(15)}\n`;
      advanced = true;
      for (const scene of example.timeline.scenes.slice(1))
        yield `${JSON.stringify({ type: "scene", payload: scene })}\n`;
      yield `${JSON.stringify({ type: "gapReport", payload: result.gapReport })}\n`;
      yield JSON.stringify({ type: "timeline", payload: example.timeline });
    }
    const stream = parsePlanStream(
      chunks(),
      example.structure,
      example.materials,
    )[Symbol.asyncIterator]();
    expect((await stream.next()).value?.type).toBe("scene");
    expect(advanced).toBe(false);
    let finalType = "";
    for (;;) {
      const item = await stream.next();
      if (item.done) break;
      finalType = item.value.type;
    }
    expect(finalType).toBe("done");
  });
  it("rejects unknown slot references immediately", async () => {
    const example = demoCases[0];
    async function* chunks() {
      yield `${JSON.stringify({ type: "scene", payload: { ...example.timeline.scenes[0], sourceSlotIds: ["unknown"] } })}\n`;
    }
    const stream = parsePlanStream(
      chunks(),
      example.structure,
      example.materials,
    )[Symbol.asyncIterator]();
    await expect(stream.next()).rejects.toThrow(/slot/i);
  });
});
