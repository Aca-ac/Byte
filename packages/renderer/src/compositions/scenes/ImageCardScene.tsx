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
          "linear-gradient(180deg, #eff6ff 0%, #bfdbfe 48%, #0f172a 100%)",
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
            textShadow: "0 3px 18px rgba(0,0,0,0.45)",
          })}
        >
          {scene.title}
        </h2>
        <p style={readableTextStyle({
          fontSize: 32,
          color: "#e2e8f0",
          lineHeight: 1.5,
          whiteSpace: "pre-wrap",
          textShadow: "0 2px 12px rgba(0,0,0,0.35)",
        })}>
          {scene.script}
        </p>
      </div>
    </AbsoluteFill>
  );
}
