import { describe, expect, it, vi } from "vitest";

const mockExecFile = vi.fn();

vi.mock("node:child_process", () => ({
  execFile: (
    cmd: string,
    args: string[],
    optionsOrCallback:
      | object
      | ((error: Error | null, stdout: string, stderr: string) => void),
    callback?: (error: Error | null, stdout: string, stderr: string) => void,
  ) =>
    mockExecFile(
      cmd,
      args,
      typeof optionsOrCallback === "function" ? optionsOrCallback : callback,
    ),
}));

import { detectSilence } from "../src/analysis/audioAnalysis";
import { getVideoMetadata } from "../src/analysis/ffprobe";
import { scoreHighlights } from "../src/analysis/highlightDetection";
import { detectSceneBoundaries } from "../src/analysis/sceneDetection";
import { recommendSegments } from "../src/analysis/segmentRecommendation";
import { classifyShots } from "../src/analysis/shotClassification";
import { FfprobeError } from "../src/analysis/types";
import type {
  AudioAnalysisResult,
  SceneBoundary,
  ShotClassification,
} from "../src/analysis/types";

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
      (_cmd: string, _args: string[], callback: (error: Error) => void) => {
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
      (_cmd: string, _args: string[], callback: (error: Error) => void) => {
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
      (_cmd: string, _args: string[], callback: (error: Error) => void) => {
        callback(err);
      },
    );

    const boundaries = await detectSceneBoundaries("static.mp4");
    expect(boundaries.length).toBe(0);
  });
});

// ---- new analysis modules ------------------------------------------------

describe("detectSilence", () => {
  it("detects silence segments from ffmpeg output", async () => {
    // ffprobe call to check audio stream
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
              { codec_type: "video", codec_name: "h264" },
              { codec_type: "audio", codec_name: "aac" },
            ],
          }),
          "",
        );
      },
    );

    // ffmpeg silence detection
    const silentStderr = [
      "silence_start: 0.5",
      "silence_end: 2.3 | silence_duration: 1.8",
      "silence_start: 15.0",
      "silence_end: 16.2 | silence_duration: 1.2",
    ].join("\n");
    const err = Object.assign(new Error("ffmpeg"), { stderr: silentStderr });
    mockExecFile.mockImplementationOnce(
      (_cmd: string, _args: string[], callback: (error: Error) => void) => {
        callback(err);
      },
    );

    const result = await detectSilence("test.mp4");
    expect(result.hasAudio).toBe(true);
    expect(result.silenceSegments.length).toBe(2);
    expect(result.silenceSegments[0].startSeconds).toBe(0.5);
    expect(result.silenceSegments[0].endSeconds).toBe(2.3);
    expect(result.energySegments.length).toBeGreaterThan(0);
  });

  it("returns hasAudio=false for video without audio track", async () => {
    mockExecFile.mockImplementationOnce(
      (
        _cmd: string,
        _args: string[],
        callback: (error: null, stdout: string, stderr: string) => void,
      ) => {
        callback(
          null,
          JSON.stringify({
            streams: [{ codec_type: "video", codec_name: "h264" }],
          }),
          "",
        );
      },
    );

    const result = await detectSilence("no-audio.mp4");
    expect(result.hasAudio).toBe(false);
    expect(result.silenceSegments.length).toBe(0);
  });
});

describe("classifyShots", () => {
  it("classifies shots by duration and motion", () => {
    const scenes: SceneBoundary[] = [
      { sceneIndex: 0, startTimeSeconds: 0, endTimeSeconds: 1 },
      { sceneIndex: 1, startTimeSeconds: 1, endTimeSeconds: 5 },
      { sceneIndex: 2, startTimeSeconds: 5, endTimeSeconds: 10 },
      { sceneIndex: 3, startTimeSeconds: 10, endTimeSeconds: 18 },
    ];

    const result = classifyShots(scenes);
    expect(result.length).toBe(4);

    // Short scene → fast_cut
    expect(result[0].shotType).toBe("fast_cut");
    expect(result[0].motionScore).toBeGreaterThan(0.5);

    // Each result has all required fields
    for (const c of result) {
      expect(c.sceneIndex).toBeGreaterThanOrEqual(0);
      expect(c.durationSeconds).toBeGreaterThan(0);
      expect(c.brightnessMean).toBeGreaterThan(0);
      expect(c.motionScore).toBeGreaterThanOrEqual(0);
      expect(c.motionScore).toBeLessThanOrEqual(1);
    }
  });

  it("returns empty array for empty input", () => {
    expect(classifyShots([])).toEqual([]);
  });
});

describe("scoreHighlights", () => {
  const scenes: SceneBoundary[] = [
    { sceneIndex: 0, startTimeSeconds: 0, endTimeSeconds: 2 },
    { sceneIndex: 1, startTimeSeconds: 2, endTimeSeconds: 6 },
    { sceneIndex: 2, startTimeSeconds: 6, endTimeSeconds: 10 },
  ];

  const classifications: ShotClassification[] = [
    {
      sceneIndex: 0,
      startTimeSeconds: 0,
      endTimeSeconds: 2,
      durationSeconds: 2,
      shotType: "fast_cut",
      motionScore: 0.85,
      brightnessMean: 140,
    },
    {
      sceneIndex: 1,
      startTimeSeconds: 2,
      endTimeSeconds: 6,
      durationSeconds: 4,
      shotType: "medium",
      motionScore: 0.45,
      brightnessMean: 180,
    },
    {
      sceneIndex: 2,
      startTimeSeconds: 6,
      endTimeSeconds: 10,
      durationSeconds: 4,
      shotType: "wide_static",
      motionScore: 0.2,
      brightnessMean: 90,
    },
  ];

  it("scores all scenes between 0-1", () => {
    const result = scoreHighlights(scenes, classifications);
    expect(result.length).toBe(3);
    for (const h of result) {
      expect(h.score).toBeGreaterThanOrEqual(0);
      expect(h.score).toBeLessThanOrEqual(1);
      expect(h.factors.motionIntensity).toBeGreaterThanOrEqual(0);
      expect(h.factors.audioPresence).toBeGreaterThanOrEqual(0);
    }
  });

  it("gives higher scores to fast_cut shots than wide_static", () => {
    const result = scoreHighlights(scenes, classifications);
    const fastCut = result.find((r) => r.sceneIndex === 0)!;
    const wideStatic = result.find((r) => r.sceneIndex === 2)!;
    expect(fastCut.score).toBeGreaterThan(wideStatic.score);
  });

  it("incorporates audio data when available", () => {
    const audio: AudioAnalysisResult = {
      hasAudio: true,
      silenceSegments: [],
      energySegments: [
        { startSeconds: 0, endSeconds: 3, rms: 0.8 },
        { startSeconds: 3, endSeconds: 10, rms: 0.3 },
      ],
    };
    const result = scoreHighlights(scenes, classifications, audio);
    // first segment has higher audio energy → should score higher
    expect(result[0].factors.audioPresence).toBeGreaterThan(0.5);
  });

  it("returns empty array for empty input", () => {
    expect(scoreHighlights([], [])).toEqual([]);
  });
});

describe("recommendSegments", () => {
  const highlights = [
    {
      sceneIndex: 0,
      startTimeSeconds: 0,
      endTimeSeconds: 2,
      score: 0.82,
      factors: {
        motionIntensity: 0.9,
        audioPresence: 0.7,
        visualVariety: 0.6,
        positionBonus: 0.3,
      },
    },
    {
      sceneIndex: 1,
      startTimeSeconds: 2,
      endTimeSeconds: 6,
      score: 0.55,
      factors: {
        motionIntensity: 0.5,
        audioPresence: 0.5,
        visualVariety: 0.5,
        positionBonus: 0.2,
      },
    },
    {
      sceneIndex: 2,
      startTimeSeconds: 6,
      endTimeSeconds: 10,
      score: 0.35,
      factors: {
        motionIntensity: 0.2,
        audioPresence: 0.4,
        visualVariety: 0.3,
        positionBonus: 0.05,
      },
    },
  ];

  const classifications: ShotClassification[] = [
    {
      sceneIndex: 0,
      startTimeSeconds: 0,
      endTimeSeconds: 2,
      durationSeconds: 2,
      shotType: "fast_cut",
      motionScore: 0.85,
      brightnessMean: 140,
    },
    {
      sceneIndex: 1,
      startTimeSeconds: 2,
      endTimeSeconds: 6,
      durationSeconds: 4,
      shotType: "medium",
      motionScore: 0.45,
      brightnessMean: 180,
    },
    {
      sceneIndex: 2,
      startTimeSeconds: 6,
      endTimeSeconds: 10,
      durationSeconds: 4,
      shotType: "wide_static",
      motionScore: 0.2,
      brightnessMean: 90,
    },
  ];

  it("recommends hook-adjacent phases for early high-energy shots", () => {
    const result = recommendSegments(highlights, classifications);
    // high-energy opening shot should be recommended for hook
    const first = result[0];
    expect(first.suitableFor).toContain("hook");
    expect(first.reason.length).toBeGreaterThan(0);
  });

  it("recommends CTA for late wide_static shots", () => {
    const result = recommendSegments(highlights, classifications);
    // late wide_static shot should be recommended for cta
    const last = result.find((r) => r.sceneIndex === 2);
    expect(last).toBeDefined();
    expect(
      last!.suitableFor.some((s) => s === "cta" || s === "transition"),
    ).toBe(true);
  });

  it("sorts results with hook candidates first", () => {
    const result = recommendSegments(highlights, classifications);
    expect(result.length).toBe(3);
    // hook candidates should appear before non-hook
    const firstHookIdx = result.findIndex((r) =>
      r.suitableFor.includes("hook"),
    );
    const firstNonHookIdx = result.findIndex(
      (r) => !r.suitableFor.includes("hook"),
    );
    if (firstHookIdx >= 0 && firstNonHookIdx >= 0) {
      expect(firstHookIdx).toBeLessThan(firstNonHookIdx);
    }
  });

  it("returns empty array for empty input", () => {
    expect(recommendSegments([], [])).toEqual([]);
  });
});
