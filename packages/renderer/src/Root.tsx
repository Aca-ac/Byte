import React from "react";
import { Composition } from "remotion";
import type { GeneratedTimeline } from "@bod/shared";
import {
  TimelineComposition,
  TIMELINE_COMPOSITION_ID,
} from "./compositions/TimelineComposition";
import {
  FilmComposition,
  FILM_COMPOSITION_ID,
} from "./compositions/FilmComposition";
import type { RenderSceneInput } from "./types";

export function RemotionRoot() {
  return (
    <>
      <Composition
        id={TIMELINE_COMPOSITION_ID}
        component={TimelineComposition as React.FC}
        fps={30}
        width={1080}
        height={1920}
        durationInFrames={30}
        calculateMetadata={({ props }) => {
          const { timeline, fps } = props as {
            timeline: GeneratedTimeline;
            fps?: number;
          };
          const effectiveFps = fps && fps > 0 ? fps : 30;
          return {
            // Keep the composition fps in lock-step with the render fps so scene
            // sequence offsets and spring animations agree (was 30 vs render 24).
            fps: effectiveFps,
            durationInFrames: Math.max(
              1,
              Math.ceil(timeline.totalDurationSeconds * effectiveFps),
            ),
          };
        }}
      />
      <Composition
        id={FILM_COMPOSITION_ID}
        component={FilmComposition as React.FC}
        fps={30}
        width={1080}
        height={1920}
        durationInFrames={30}
        calculateMetadata={({ props }) => {
          const { scenes, fps } = props as {
            scenes: RenderSceneInput[];
            fps?: number;
          };
          const effectiveFps = fps && fps > 0 ? fps : 30;
          const totalSeconds = scenes.reduce(
            (sum, scene) => sum + Math.max(0.1, scene.durationSeconds),
            0,
          );
          return {
            fps: effectiveFps,
            durationInFrames: Math.max(1, Math.ceil(totalSeconds * effectiveFps)),
          };
        }}
      />
    </>
  );
}
