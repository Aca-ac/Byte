import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { TimelineScene } from "@bod/shared";
import { readableTextStyle } from "../textStyles";

interface Props {
  scene: TimelineScene;
}

export function TitleCardScene({ scene }: Props) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = spring({
    frame,
    fps,
    config: { damping: 12 },
  });

  return (
    <AbsoluteFill
      style={{
        fontFamily: readableTextStyle().fontFamily,
        justifyContent: "center",
        alignItems: "center",
        padding: 100,
        background:
          "linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)",
      }}
    >
      <h1
        style={readableTextStyle({
          fontSize: 64,
          fontWeight: 800,
          color: "#e94560",
          textAlign: "center",
          marginBottom: 32,
          transform: `scale(${0.9 + scale * 0.1})`,
        })}
      >
        {scene.title}
      </h1>
      <p
        style={readableTextStyle({
          fontSize: 34,
          color: "#a8a8b3",
          textAlign: "center",
          lineHeight: 1.6,
          maxWidth: 850,
        })}
      >
        {scene.script}
      </p>
    </AbsoluteFill>
  );
}
