import { AbsoluteFill, Sequence } from "remotion";
import type { GeneratedTimeline } from "@bod/shared";
import { renderScene } from "./scenes";
import { readableTextStyle } from "./textStyles";

export const TIMELINE_COMPOSITION_ID = "TimelineComposition";

interface Props {
  timeline: GeneratedTimeline;
  fps: number;
}

export function TimelineComposition({ timeline, fps }: Props) {
  return (
    <AbsoluteFill
      style={readableTextStyle({ backgroundColor: "#0a0a0a" })}
    >
      {timeline.scenes.map((scene) => {
        const startFrame = Math.round(scene.startSeconds * fps);
        const durationFrames = Math.max(
          1,
          Math.round(scene.durationSeconds * fps),
        );

        return (
          <Sequence
            key={scene.id}
            from={startFrame}
            durationInFrames={durationFrames}
          >
            {renderScene(scene)}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
