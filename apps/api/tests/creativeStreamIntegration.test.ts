import { createServer, type ServerResponse } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CreativeStreamEventSchema, demoCases } from "@bod/shared";
import { createApp } from "../src/app";
import {
  flushRuntimeConfigStore,
  resetRuntimeConfig,
  setDeepSeekConfig,
} from "../src/config/runtimeConfigStore";
import { createMockDeepSeekProvider } from "../src/providers/mockDeepseekProvider";
import { createPromptVersion } from "../src/config/promptOverrideStore";

afterEach(async () => {
  resetRuntimeConfig();
  await flushRuntimeConfigStore();
});

describe("canonical pipeline over a live HTTP provider", () => {
  it("delivers scenes while the model is still producing the final plan", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bod-stream-config-"));
    process.env.RUNTIME_CONFIG_DATA_DIR = directory;
    process.env.PROMPT_DATA_DIR = directory;
    resetRuntimeConfig();
    await createPromptVersion("deepseek-plan-transfer", {
      systemPrompt: "保留管理员自定义语气-marker",
      userPromptTemplate: "自定义规划输入-marker {{inputJson}}",
      changelog: "Streaming regression test",
    });
    const demo = demoCases[0];
    const materials = await createMockDeepSeekProvider().understandMaterials({
      structure: demo.structure,
      brief: demo.brief,
      materials: demo.materials,
    });
    let planning!: ServerResponse;
    const provider = createServer(async (request, reply) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (body.stream) {
        expect(body.messages[0].content).toContain(
          "保留管理员自定义语气-marker",
        );
        expect(body.messages[1].content).toContain("自定义规划输入-marker");
        expect(body.messages[0].content).toContain("NDJSON");
        planning = reply;
        reply.writeHead(200, { "content-type": "text/event-stream" });
        reply.write(
          `data: ${JSON.stringify({ choices: [{ delta: { content: `${JSON.stringify({ type: "scene", payload: demo.timeline.scenes[0] })}\n` } }] })}\n\n`,
        );
      } else {
        const content = body.messages[0].content.includes("工作流导演")
          ? { routes: [] }
          : materials;
        reply.setHeader("content-type", "application/json");
        reply.end(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(content) } }],
          }),
        );
      }
    });
    await new Promise<void>((resolve) =>
      provider.listen(0, "127.0.0.1", resolve),
    );
    const address = provider.address();
    if (!address || typeof address === "string")
      throw new Error("Missing port");
    setDeepSeekConfig({
      baseUrl: `http://127.0.0.1:${address.port}`,
      apiKey: "stub",
      model: "stub",
    });
    const app = createApp();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const base = await app.listen({ host: "127.0.0.1", port: 0 });
      const response = await fetch(`${base}/api/creative/pipeline/stream`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          structure: demo.structure,
          brief: demo.brief,
          materials: demo.materials,
        }),
        signal: AbortSignal.timeout(5000),
      });
      reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const events: import("@bod/shared").CreativeStreamEvent[] = [];
      let suppliedFinal = false;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let newline: number;
        while ((newline = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          if (!line.startsWith("data:")) continue;
          const event = CreativeStreamEventSchema.parse(
            JSON.parse(line.slice(5)),
          );
          events.push(event);
          if (event.type === "scene" && !suppliedFinal) {
            expect(events.some((prior) => prior.type === "result")).toBe(false);
            suppliedFinal = true;
            const rest =
              [
                ...demo.timeline.scenes
                  .slice(1)
                  .map((scene) => ({ type: "scene", payload: scene })),
                {
                  type: "gapReport",
                  payload: {
                    id: "gap",
                    coverageScore: 1,
                    missingSlots: [],
                    reusableAssets: [],
                    notes: [],
                  },
                },
                { type: "timeline", payload: demo.timeline },
              ]
                .map((entry) => JSON.stringify(entry))
                .join("\n") + "\n";
            planning.end(
              `data: ${JSON.stringify({ choices: [{ delta: { content: rest } }] })}\n\ndata: [DONE]\n\n`,
            );
          }
        }
      }
      expect(suppliedFinal).toBe(true);
      const result = events.find((event) => event.type === "result");
      expect(result?.type === "result" && result.payload.run.status).toBe(
        "succeeded",
      );
      expect(events.at(-1)?.type).toBe("done");
    } finally {
      await reader?.cancel();
      await app.close();
      provider.closeAllConnections();
      await new Promise<void>((resolve) => provider.close(() => resolve()));
      resetRuntimeConfig();
      await flushRuntimeConfigStore();
      delete process.env.RUNTIME_CONFIG_DATA_DIR;
      delete process.env.PROMPT_DATA_DIR;
      await rm(directory, { recursive: true, force: true });
    }
  });
});
