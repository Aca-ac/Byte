import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { GeneratedTimeline } from "@bod/shared";
import { TIMELINE_COMPOSITION_ID } from "./compositions/TimelineComposition";
import { FILM_COMPOSITION_ID } from "./compositions/FilmComposition";
import type { RenderSceneInput } from "./types";

// P1 — interface reserved. Full MP4 export pending issue #8 decision.
// The render pipeline is wired and testable, but not part of the P0 demo scope.

let cachedBundleUrl: string | null = null;
let pendingBundle: Promise<string> | null = null;
let rendererModule: Promise<typeof import("@remotion/renderer")> | null = null;
let bundlerModule: Promise<typeof import("@remotion/bundler")> | null = null;

export function clearRenderCache(): void {
  cachedBundleUrl = null;
  pendingBundle = null;
}

async function getBundleUrl(): Promise<string> {
  if (cachedBundleUrl) return cachedBundleUrl;
  if (pendingBundle) return pendingBundle;
  pendingBundle = buildBundle().finally(() => { pendingBundle = null; });
  return pendingBundle;
}

async function buildBundle(): Promise<string> {

  const { bundle } = await (bundlerModule ??= import("@remotion/bundler"));
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  // In production (tsc → dist/), entry is at ../src/remotion-entry.ts
  // In development (tsx), __dirname is src/, so ../src/ goes up then back in
  const candidates = [
    path.resolve(__dirname, "..", "src", "remotion-entry.ts"),
    path.resolve(__dirname, "remotion-entry.ts"),
  ];

  const entryPoint = candidates.find((c) => existsSync(c));
  if (!entryPoint) {
    throw new Error(
      `Cannot find remotion-entry.ts. Tried: ${candidates.join(", ")}`,
    );
  }

  cachedBundleUrl = await bundle({
    entryPoint,
  });

  return cachedBundleUrl;
}

export interface RenderTimelineInput {
  timeline: GeneratedTimeline;
  outputPath: string;
  onProgress?: (percent: number) => void;
  codec?: "h264" | "h265";
  fps?: number;
}

export interface RenderTimelineOutput {
  outputPath: string;
  durationSeconds: number;
}

export async function renderTimeline(
  input: RenderTimelineInput,
): Promise<RenderTimelineOutput> {
  const { renderMedia, selectComposition } = await (rendererModule ??= import("@remotion/renderer"));

  const serveUrl = await getBundleUrl();
  const fps = input.fps ?? 30;

  const composition = await selectComposition({
    serveUrl,
    id: TIMELINE_COMPOSITION_ID,
    inputProps: { timeline: input.timeline, fps },
  });

  await renderMedia({
    concurrency: Math.max(1, Math.min(8, Number(process.env.REMOTION_CONCURRENCY) || 1)),
    composition,
    serveUrl,
    codec: input.codec ?? "h264",
    outputLocation: input.outputPath,
    inputProps: { timeline: input.timeline, fps },
    onProgress: ({ progress }) => {
      input.onProgress?.(Math.round(progress * 100));
    },
  });

  return {
    outputPath: input.outputPath,
    durationSeconds: composition.durationInFrames / fps,
  };
}

export interface RenderFilmInput {
  scenes: RenderSceneInput[];
  outputPath: string;
  onProgress?: (percent: number) => void;
  codec?: "h264" | "h265";
  fps?: number;
}

/**
 * Stitch resolved scenes (Seedance/reused clips + cards + motion graphics) into
 * one MP4 using Remotion as the compositor.
 */
export async function renderFilm(
  input: RenderFilmInput,
): Promise<RenderTimelineOutput> {
  const { renderMedia, selectComposition } = await (rendererModule ??= import("@remotion/renderer"));

  const serveUrl = await getBundleUrl();
  const fps = input.fps ?? 30;
  const inputProps = { scenes: input.scenes, fps };

  const composition = await selectComposition({
    serveUrl,
    id: FILM_COMPOSITION_ID,
    inputProps,
  });

  await renderMedia({
    concurrency: Math.max(1, Math.min(8, Number(process.env.REMOTION_CONCURRENCY) || 1)),
    composition,
    serveUrl,
    codec: input.codec ?? "h264",
    outputLocation: input.outputPath,
    inputProps,
    onProgress: ({ progress }) => {
      input.onProgress?.(Math.round(progress * 100));
    },
  });

  return {
    outputPath: input.outputPath,
    durationSeconds: composition.durationInFrames / fps,
  };
}
