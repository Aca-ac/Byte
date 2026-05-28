import { describe, expect, it, vi } from "vitest";

const mockExecFile = vi.fn();

vi.mock("node:child_process", () => ({
  execFile: (
    cmd: string,
    args: string[],
    callback: (error: Error | null, stdout: string, stderr: string) => void,
  ) => mockExecFile(cmd, args, callback),
}));

import { getVideoMetadata } from "../src/analysis/ffprobe";
import { detectSceneBoundaries } from "../src/analysis/sceneDetection";
import { FfprobeError } from "../src/analysis/types";

describe("getVideoMetadata", () => {
  it("parses valid ffprobe JSON correctly", async () => {
    mockExecFile.mockImplementationOnce(
      (
        _cmd: string,
        _args: string[],
        callback: (error: null, stdout: string, stderr: string) => void,
      ) => {
        callback(
          null,
          JSON.stringify({
            streams: [
              {
                codec_type: "video",
                codec_name: "h264",
                width: 1920,
                height: 1080,
                r_frame_rate: "30000/1001",
                bit_rate: "5000000",
              },
            ],
            format: {
              format_name: "mov,mp4,m4a,3gp,3g2,mj2",
              duration: "30.5",
            },
          }),
          "",
        );
      },
    );

    const result = await getVideoMetadata("test.mp4");
    expect(result.durationSeconds).toBe(30.5);
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);
    expect(result.fps).toBeCloseTo(29.97, 1);
    expect(result.codec).toBe("h264");
    expect(result.bitrate).toBe(5000000);
    expect(result.format).toContain("mov");
  });

  it("throws FfprobeError when ffprobe fails", async () => {
    const err = Object.assign(new Error("ENOENT"), {
      code: "ENOENT",
      stderr: "ffprobe: not found",
    });
    mockExecFile.mockImplementationOnce(
      (
        _cmd: string,
        _args: string[],
        callback: (error: Error) => void,
      ) => {
        callback(err);
      },
    );

    await expect(getVideoMetadata("nonexistent.mp4")).rejects.toThrow(
      FfprobeError,
    );
  });

  it("throws when no video stream exists", async () => {
    mockExecFile.mockImplementationOnce(
      (
        _cmd: string,
        _args: string[],
        callback: (error: null, stdout: string, stderr: string) => void,
      ) => {
        callback(
          null,
          JSON.stringify({
            streams: [{ codec_type: "audio", codec_name: "aac" }],
            format: { format_name: "mp4", duration: "10" },
          }),
          "",
        );
      },
    );

    await expect(getVideoMetadata("audio-only.mp4")).rejects.toThrow(
      FfprobeError,
    );
  });

  it("parses simple FPS format", async () => {
    mockExecFile.mockImplementationOnce(
      (
        _cmd: string,
        _args: string[],
        callback: (error: null, stdout: string, stderr: string) => void,
      ) => {
        callback(
          null,
          JSON.stringify({
            streams: [
              {
                codec_type: "video",
                codec_name: "vp9",
                width: 3840,
                height: 2160,
                r_frame_rate: "30/1",
              },
            ],
            format: { format_name: "webm", duration: "60" },
          }),
          "",
        );
      },
    );

    const result = await getVideoMetadata("test.webm");
    expect(result.fps).toBe(30);
  });
});

describe("detectSceneBoundaries", () => {
  it("parses scene timestamps from ffmpeg stderr", async () => {
    const stderr = [
      "[Parsed_showinfo_1 @ 0x7f] n:0 pts:0 pts_time:0",
      "[Parsed_showinfo_1 @ 0x7f] n:1 pts:90000 pts_time:3",
      "[Parsed_showinfo_1 @ 0x7f] n:2 pts:210000 pts_time:7",
      "[Parsed_showinfo_1 @ 0x7f] n:3 pts:330000 pts_time:11",
    ].join("\n");

    const err = Object.assign(new Error("ffmpeg exited"), { stderr });
    mockExecFile.mockImplementationOnce(
      (
        _cmd: string,
        _args: string[],
        callback: (error: Error) => void,
      ) => {
        callback(err);
      },
    );

    const boundaries = await detectSceneBoundaries("test.mp4");
    expect(boundaries.length).toBe(3);
    expect(boundaries[0]).toEqual({
      sceneIndex: 0,
      startTimeSeconds: 0,
      endTimeSeconds: 3,
    });
    expect(boundaries[2]).toEqual({
      sceneIndex: 2,
      startTimeSeconds: 7,
      endTimeSeconds: 11,
    });
  });

  it("returns empty array for static video (no scene changes)", async () => {
    const err = Object.assign(new Error("ffmpeg exited"), {
      stderr: "[Parsed_showinfo_1 @ 0x7f] n:0 pts:0 pts_time:0\n",
    });
    mockExecFile.mockImplementationOnce(
      (
        _cmd: string,
        _args: string[],
        callback: (error: Error) => void,
      ) => {
        callback(err);
      },
    );

    const boundaries = await detectSceneBoundaries("static.mp4");
    expect(boundaries.length).toBe(0);
  });
});
