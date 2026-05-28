import React from "react";
import { Composition } from "remotion";
import type { GeneratedTimeline } from "@bod/shared";
import {
  TimelineComposition,
  TIMELINE_COMPOSITION_ID,
} from "./compositions/TimelineComposition";

export function RemotionRoot() {
  return (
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
          fps: number;
        };
        return {
          durationInFrames: Math.ceil(timeline.totalDurationSeconds * fps),
        };
      }}
    />
  );
}
