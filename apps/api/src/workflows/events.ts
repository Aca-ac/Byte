import { setTimeout as delay } from "node:timers/promises";
import type { FastifyRequest, FastifyReply } from "fastify";
import { RedisWorkflowRepository } from "./redisRepository";
import { beginSse } from "../services/sse";

export async function serveDurableEvents(
  repository: RedisWorkflowRepository,
  jobId: string,
  owner: string,
  request: FastifyRequest,
  reply: FastifyReply,
  streams: Set<() => void>,
) {
  const job = await repository.get(jobId, owner);
  if (!job)
    return reply
      .code(404)
      .send({ error: "Workflow not found", code: "NOT_FOUND" });
  const cursor = request.headers["last-event-id"] ?? "0";
  if (
    typeof cursor !== "string" ||
    !/^\d+$/.test(cursor) ||
    !Number.isSafeInteger(Number(cursor))
  )
    return reply.code(400).send({ error: "Invalid event cursor" });
  let after = Number(cursor);
  if (streams.size >= 100)
    return reply
      .code(503)
      .header("retry-after", "1")
      .send({ error: "Event stream capacity reached" });
  const stream = beginSse(reply);
  streams.add(stream.end);
  const timeout = setTimeout(
    () =>
      stream.abort(
        new Error(
          "Event stream duration exceeded; reconnect with Last-Event-ID",
        ),
      ),
    600000,
  );
  timeout.unref();
  try {
    for (;;) {
      const current = await repository.read(jobId);
      if (!current || current.job.ownerId !== owner) break;
      const events = current.events.filter((event) => event.id > after);
      for (const event of events) {
        await stream.send(event, String(event.id));
        after = event.id;
      }
      if (
        ["succeeded", "failed", "fallback"].includes(current.job.status.status)
      )
        break;
      await delay(250, undefined, { signal: stream.signal });
    }
  } catch (error) {
    if (!stream.signal.aborted)
      request.log.error({ err: error }, "Durable events interrupted");
  } finally {
    clearTimeout(timeout);
    streams.delete(stream.end);
    stream.end();
  }
}
