import { createServer, type ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import { demoCases } from "@bod/shared";
import { requestTextStream } from "../src/providers/httpClient";
import { parsePlanStream } from "../src/providers/planStreaming";
import { ioQueue } from "../src/services/workQueue";

describe("actual HTTP streaming transport", () => {
  it("emits a validated scene before the upstream supplies its final timeline and stops on DONE", async () => {
    let upstream!: ServerResponse;
    const demo = demoCases[0];
    const server = createServer((_request, response) => {
      upstream = response;
      response.writeHead(200, { "content-type": "text/event-stream" });
      const text = `${JSON.stringify({ type: "scene", payload: demo.timeline.scenes[0] })}\n`;
      response.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(0, 17) } }] })}\n\n`,
      );
      response.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(17) } }] })}\n\n`,
      );
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Missing port");
    const baseline = ioQueue.stats().running;
    const stream = parsePlanStream(
      requestTextStream(
        {
          baseUrl: `http://127.0.0.1:${address.port}`,
          apiKey: "stub",
          maxRetries: 0,
          timeoutMs: 2000,
        },
        "stub",
        "system",
        "user",
      ),
      demo.structure,
      demo.materials,
    )[Symbol.asyncIterator]();
    try {
      const first = await stream.next();
      expect(first.value).toEqual({
        type: "scene",
        payload: demo.timeline.scenes[0],
      });
      expect(ioQueue.stats().running).toBe(baseline + 1);
      const tail =
        [
          ...demo.timeline.scenes
            .slice(1)
            .map((scene) => ({ type: "scene", payload: scene })),
          {
            type: "gapReport",
            payload: {
              id: "gap-stream",
              coverageScore: 1,
              missingSlots: [],
              reusableAssets: [],
              notes: [],
            },
          },
          { type: "timeline", payload: demo.timeline },
        ]
          .map((event) => JSON.stringify(event))
          .join("\n") + "\n";
      upstream.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: tail } }] })}\n\ndata: [DONE]\n\n`,
      );
      const events = [];
      for (;;) {
        const event = await stream.next();
        if (event.done) break;
        events.push(event.value);
      }
      expect(events.at(-1)?.type).toBe("done");
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(ioQueue.stats().running).toBe(baseline);
    } finally {
      await stream.return?.();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
