import { describe, expect, it, vi } from "vitest";

const mockExecFile = vi.fn();

vi.mock("node:child_process", () => ({
  execFile: (
    cmd: string,
    args: string[],
    callback: (error: Error | null, stdout: string, stderr: string) => void,
  ) => mockExecFile(cmd, args, callback),
}));

import { analyzeVideo } from "../src/analysis";

describe("analyzeVideo resilience", () => {
  it("returns partial result when ffprobe fails", async () => {
    mockExecFile.mockImplementation(
      (
        _cmd: string,
        _args: string[],
        callback: (error: Error) => void,
      ) => {
        callback(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
      },
    );

    const result = await analyzeVideo("missing.mp4");
    expect(result.metadata).toBeUndefined();
    expect(result.scenes).toEqual([]);
  });
});
