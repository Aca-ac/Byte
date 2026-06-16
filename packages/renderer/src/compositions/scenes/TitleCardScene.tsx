import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { TimelineScene } from "@bod/shared";
import { kickerChipStyle, readableTextStyle } from "../textStyles";

interface Props {
  scene: TimelineScene;
}

const ACCENT = "#f59e0b";

export function TitleCardScene({ scene }: Props) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 14 } });
  const scale = interpolate(enter, [0, 1], [0.92, 1]);

  return (
    <AbsoluteFill
      style={{
        ...readableTextStyle(),
        justifyContent: "center",
        alignItems: "center",
        padding: 110,
        background:
          "radial-gradient(circle at 80% 10%, rgba(245,158,11,0.28), transparent 42%), linear-gradient(135deg, #5b21b6 0%, #9333ea 48%, #db2777 100%)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 34,
          textAlign: "center",
          opacity: enter,
          transform: `scale(${scale})`,
          maxWidth: 920,
        }}
      >
        <span style={kickerChipStyle(ACCENT)}>
          {scene.packaging[0] ?? "结构卡点"}
        </span>
        <h1
          style={readableTextStyle({
            fontSize: 72,
            fontWeight: 800,
            lineHeight: 1.16,
            color: "#ffffff",
            margin: 0,
            textShadow: "0 6px 30px rgba(2,6,23,0.4)",
          })}
        >
          {scene.title}
        </h1>
        <div
          style={{
            width: 120,
            height: 6,
            borderRadius: 999,
            background: "rgba(255,255,255,0.85)",
          }}
        />
        <p
          style={readableTextStyle({
            fontSize: 36,
            lineHeight: 1.6,
            color: "rgba(255,255,255,0.92)",
            margin: 0,
            whiteSpace: "pre-wrap",
          })}
        >
          {scene.script}
        </p>
      </div>
    </AbsoluteFill>
  );
}
