import { once } from "node:events";
import type { FastifyReply } from "fastify";

export function beginSse(reply: FastifyReply): {
  signal: AbortSignal;
  send: (event: unknown, id?: string) => Promise<void>;
  end: () => void;
  abort: (reason: Error) => void;
} {
  reply.hijack();
  reply.raw.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  const controller = new AbortController();
  const close = () => controller.abort(new Error("Client disconnected"));
  reply.raw.once("close", close);
  const heartbeat = setInterval(() => {
    if (!reply.raw.destroyed && reply.raw.writableLength < 64_000)
      reply.raw.write(": heartbeat\n\n");
  }, 15000);
  heartbeat.unref();
  const cleanup = () => clearInterval(heartbeat);
  reply.raw.once("close", cleanup);
  return {
    abort(reason) {
      controller.abort(reason);
      cleanup();
      reply.raw.end();
    },
    signal: controller.signal,
    async send(event, id) {
      controller.signal.throwIfAborted();
      if (
        !reply.raw.write(
          `${id ? `id: ${id}\n` : ""}data: ${JSON.stringify(event)}\n\n`,
        )
      )
        await once(reply.raw, "drain", { signal: controller.signal });
    },
    end() {
      controller.abort(new Error("Stream ended"));
      cleanup();
      reply.raw.removeListener("close", close);
      reply.raw.end();
    },
  };
}
