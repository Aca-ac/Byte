import { createApp } from "../../src/app";

const app = createApp({ aiProvider: "mock", seedanceProvider: "mock" });
const address = await app.listen({ host: "127.0.0.1", port: 0 });
console.info(`READY ${address}`);
process.once("SIGTERM", () => {
  void app.close();
});
