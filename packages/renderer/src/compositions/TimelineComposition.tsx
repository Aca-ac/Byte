import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import type { GeneratedTimeline } from "@bod/shared";
import { renderScene } from "./scenes";
import { readableTextStyle } from "./textStyles";
import { useFontsReady } from "./sceneSupport";

export const TIMELINE_COMPOSITION_ID = "TimelineComposition";

interface Props {
  timeline: GeneratedTimeline;
  fps?: number;
}

export function TimelineComposition({ timeline }: Props) {
  useFontsReady();
  // Drive frame math from the actual composition fps (set by calculateMetadata)
  // so it always matches the render fps.
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill
      style={readableTextStyle({
        background:
          "linear-gradient(180deg, #f8fafc 0%, #dbeafe 52%, #eef2ff 100%)",
      })}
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
