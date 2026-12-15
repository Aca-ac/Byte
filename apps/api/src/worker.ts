import { enabledQueues, pulseWorker, release } from "./services/readiness";
import type { Redis } from "ioredis";
import type { Worker } from "bullmq";
import { initRuntimeConfigStore } from "./config/runtimeConfigStore";
import { createVideoQuota } from "./services/videoQuota";
import { resolveSeedanceProvider } from "./providers/resolveProviders";
import {
  durableMode,
  redisConnection,
  workflowConfig,
} from "./workflows/config";
import { RedisWorkflowRepository } from "./workflows/redisRepository";
import { startWorkflowWorker } from "./workflows/worker";
import {
  agentConfig,
  agentDurableMode,
  agentRedisConnection,
} from "./agent/config";
import { RedisAgentRunRepository } from "./agent/redisRepository";
import { startAgentWorker } from "./agent/worker";
import {
  planningConfig,
  planningDurableMode,
  planningRedisConnection,
} from "./planning/config";
import { RedisPlanningRunRepository } from "./planning/redisRepository";
import { startPlanningWorker } from "./planning/worker";
import { createServer } from "node:http";
import { metricsText } from "./services/observability";

const videoEnabled = durableMode();
const agentEnabled = agentDurableMode();
const planningEnabled = planningDurableMode();
if (!videoEnabled && !agentEnabled && !planningEnabled)
  throw new Error(
    "Worker requires WORKFLOW_BACKEND=redis, AGENT_BACKEND=redis, or PLANNING_BACKEND=redis",
  );
await initRuntimeConfigStore();
const videoQuota = createVideoQuota();

const services: Array<{ worker: Worker; close: () => Promise<void> }> = [];
const connections: Redis[] = [];

if (videoEnabled) {
  const connection = redisConnection(true);
  connection.on("error", (error) => console.error(error.message));
  connections.push(connection);
  const config = workflowConfig();
  services.push(
    await startWorkflowWorker({
      repository: new RedisWorkflowRepository(connection, config),
      config,
      seedance: videoQuota.wrap(resolveSeedanceProvider()),
      onError: (error) => console.error(error),
    }),
  );
  console.info(`Workflow worker ready: prefix=${config.prefix}`);
}

if (agentEnabled) {
  const connection = agentRedisConnection(true);
  connection.on("error", (error) => console.error(error.message));
  connections.push(connection);
  const config = agentConfig();
  services.push(
    await startAgentWorker({
      repository: new RedisAgentRunRepository(connection, config),
      config,
      seedance: videoQuota.wrap(resolveSeedanceProvider()),
      onError: (error) => console.error(error),
    }),
  );
  console.info(`Agent worker ready: prefix=${config.prefix}`);
}

if (planningEnabled) {
  const connection = planningRedisConnection(true);
  connection.on("error", (error) => console.error(error.message));
  connections.push(connection);
  const config = planningConfig();
  services.push(
    await startPlanningWorker({
      repository: new RedisPlanningRunRepository(connection, config),
      config,
      onError: (error) => console.error(error),
    }),
  );
  console.info(`Planning worker ready: prefix=${config.prefix}`);
}

const queues = enabledQueues();
let pulsing = false;
async function heartbeat() {
  if (pulsing || connections.some(redis => redis.status !== "ready") ||
      services.some(service => !service.worker.isRunning() || service.worker.isPaused())) return;
  pulsing = true;
  try {
    await pulseWorker(connections[0], queues, release);
  } finally {
    pulsing = false;
  }
}
await heartbeat();
const timer = setInterval(() => void heartbeat().catch(() => console.error("Worker heartbeat failed")), 5000);
timer.unref();

const metrics = process.env.WORKFLOW_METRICS_PORT
  ? createServer((request, response) => {
      if (request.url !== "/metrics") {
        response.writeHead(404).end();
        return;
      }
      response
        .writeHead(200, {
          "content-type": "text/plain; version=0.0.4; charset=utf-8",
        })
        .end(metricsText());
    })
  : undefined;
if (metrics) {
  const metricsPort = Number(process.env.WORKFLOW_METRICS_PORT);
  if (!Number.isInteger(metricsPort) || metricsPort < 1 || metricsPort > 65535)
    throw new Error("Invalid WORKFLOW_METRICS_PORT");
  metrics.listen(metricsPort, "127.0.0.1");
}
let closing = false;
const shutdown = async () => {
  if (closing) return;
  closing = true;
  clearInterval(timer);
  const deadline = setTimeout(() => process.exit(1), 10000);
  deadline.unref();
  await Promise.all(services.map((service) => service.close().catch(() => undefined)));
  for (const connection of connections) connection.disconnect();
  videoQuota.close();
  if (metrics)
    await new Promise<void>((done, reject) =>
      metrics.close((error) => (error ? reject(error) : done())),
    );
  clearTimeout(deadline);
};
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    void shutdown().catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    });
  });
