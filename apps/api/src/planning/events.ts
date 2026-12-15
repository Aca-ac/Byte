import { setTimeout as delay } from "node:timers/promises";
import type { FastifyRequest, FastifyReply } from "fastify";
import { RedisPlanningRunRepository } from "./redisRepository";
import { beginSse } from "../services/sse";

export async function servePlanningEvents(
  repository: RedisPlanningRunRepository,
  runId: string,
  owner: string,
  request: FastifyRequest,
  reply: FastifyReply,
  streams: Set<() => void>,
) {
  const record = await repository.get(runId, owner);
  if (!record)
    return reply
      .code(404)
      .send({ error: "Planning run not found", code: "NOT_FOUND" });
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
          "Planning event stream duration exceeded; reconnect with Last-Event-ID",
        ),
      ),
    600000,
  );
  timeout.unref();
  try {
    for (;;) {
      const current = await repository.read(runId);
      if (!current || current.ownerId !== owner) break;
      for (let index = after; index < current.events.length; index += 1) {
        await stream.send(current.events[index], String(index));
        after = index + 1;
      }
      if (["succeeded", "fallback", "failed"].includes(current.status)) {
        if (current.result)
          await stream.send(
            { type: "result", payload: current.result },
            String(after++),
          );
        await stream.send({ type: "done" }, String(after++));
        break;
      }
      await delay(250, undefined, { signal: stream.signal });
    }
  } catch (error) {
    if (!stream.signal.aborted)
      request.log.error({ err: error }, "Planning events interrupted");
  } finally {
    clearTimeout(timeout);
    streams.delete(stream.end);
    stream.end();
  }
}
