import { incrementMetric } from "./observability";

export class CapacityError extends Error {
  readonly statusCode = 503;
  readonly code = "CAPACITY_EXCEEDED";
  constructor() { super("Work capacity reached; retry later"); }
}

interface WaitingWork { start: () => void; reject: (reason: Error) => void; }

export class BoundedQueue {
  private active = 0;
  private waiting: WaitingWork[] = [];
  private closed = false;
  constructor(private readonly concurrency: number, private readonly maxWaiting: number) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || !Number.isInteger(maxWaiting) || maxWaiting < 0) throw new Error("Invalid queue capacity");
  }
  stats(): { running: number; waiting: number } { return { running: this.active, waiting: this.waiting.length }; }
  hasCapacity(): boolean { return !this.closed && (this.active < this.concurrency || this.waiting.length < this.maxWaiting); }
  run<Result>(operation: () => Promise<Result>): Promise<Result> {
    if (!this.hasCapacity()) { incrementMetric("overload"); return Promise.reject(new CapacityError()); }
    return new Promise<Result>((resolve, reject) => {
      const start = () => {
        this.active += 1;
        void Promise.resolve().then(operation).then(resolve, reject).finally(() => {
          this.active -= 1;
          this.waiting.shift()?.start();
        });
      };
      if (this.active < this.concurrency) start();
      else this.waiting.push({ start, reject });
    });
  }
  close(): void {
    this.closed = true;
    for (const item of this.waiting.splice(0)) item.reject(new CapacityError());
  }
}

function setting(name: string, fallback: number, minimum = 1): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= minimum && value <= 1024 ? value : fallback;
}

export const ioQueue = new BoundedQueue(setting("AI_IO_CONCURRENCY", 8), setting("AI_IO_QUEUE_SIZE", 32, 0));
export const renderQueue = new BoundedQueue(setting("RENDER_CONCURRENCY", 1), setting("RENDER_QUEUE_SIZE", 8, 0));

export function createWorkflowQueue(): BoundedQueue {
  return new BoundedQueue(setting("WORKFLOW_CONCURRENCY", 2), setting("WORKFLOW_QUEUE_SIZE", 8, 0));
}
