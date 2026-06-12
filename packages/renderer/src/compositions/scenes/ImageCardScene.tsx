import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { TimelineScene } from "@bod/shared";
import { readableTextStyle } from "../textStyles";

interface Props {
  scene: TimelineScene;
}

export function ImageCardScene({ scene }: Props) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fadeIn = spring({ frame, fps, config: { damping: 20 } });

  return (
    <AbsoluteFill
      style={{
        fontFamily: readableTextStyle().fontFamily,
        justifyContent: "flex-end",
        background:
          "linear-gradient(0deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.3) 50%, rgba(0,0,0,0.1) 100%)",
        opacity: fadeIn,
      }}
    >
      <div style={{ padding: 80, paddingBottom: 120 }}>
        <h2
          style={readableTextStyle({
            fontSize: 52,
            fontWeight: 700,
            color: "#fff",
            marginBottom: 24,
          })}
        >
          {scene.title}
        </h2>
        <p style={readableTextStyle({ fontSize: 32, color: "#ddd", lineHeight: 1.5 })}>
          {scene.script}
        </p>
      </div>
    </AbsoluteFill>
  );
}
