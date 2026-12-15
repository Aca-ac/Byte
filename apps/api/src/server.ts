import { createApp } from "./app";
import { initRuntimeConfigStore } from "./config/runtimeConfigStore";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "0.0.0.0";
const app = createApp();
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    const deadline = setTimeout(() => process.exit(1), 10000);
    deadline.unref();
    void app
      .close()
      .then(() => clearTimeout(deadline))
      .catch((error: unknown) => {
        app.log.error(error);
        process.exitCode = 1;
      });
  });

try {
  await initRuntimeConfigStore();
  await app.listen({ port, host });
  app.log.info(`API listening on http://${host}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
