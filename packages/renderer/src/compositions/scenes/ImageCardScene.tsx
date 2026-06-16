import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { TimelineScene } from "@bod/shared";
import { darkPanelStyle, kickerChipStyle, readableTextStyle } from "../textStyles";

interface Props {
  scene: TimelineScene;
}

const ACCENT = "#38bdf8";

export function ImageCardScene({ scene }: Props) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 18 } });
  const rise = interpolate(enter, [0, 1], [48, 0]);
  // Subtle slow zoom on the backdrop to imply real footage motion.
  const zoom = interpolate(frame, [0, fps * 6], [1.04, 1.12], {
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ ...readableTextStyle(), background: "#0b1220" }}>
      <AbsoluteFill
        style={{
          transform: `scale(${zoom})`,
          background:
            "radial-gradient(circle at 30% 22%, rgba(56,189,248,0.34), transparent 46%), linear-gradient(165deg, #0b1f4d 0%, #1d4ed8 52%, #0ea5e9 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          justifyContent: "flex-end",
          alignItems: "stretch",
          padding: 80,
          paddingBottom: 110,
        }}
      >
        <div
          style={{
            ...darkPanelStyle(),
            display: "flex",
            flexDirection: "column",
            gap: 24,
            opacity: enter,
            transform: `translateY(${rise}px)`,
          }}
        >
          <span style={kickerChipStyle(ACCENT)}>
            {scene.packaging[0] ?? "实拍复用"}
          </span>
          <h2
            style={readableTextStyle({
              fontSize: 58,
              fontWeight: 800,
              lineHeight: 1.18,
              color: "#ffffff",
              margin: 0,
              textShadow: "0 4px 22px rgba(0,0,0,0.45)",
            })}
          >
            {scene.title}
          </h2>
          <p
            style={readableTextStyle({
              fontSize: 34,
              lineHeight: 1.55,
              color: "#e2e8f0",
              margin: 0,
              whiteSpace: "pre-wrap",
              textShadow: "0 2px 14px rgba(0,0,0,0.4)",
            })}
          >
            {scene.script}
          </p>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
