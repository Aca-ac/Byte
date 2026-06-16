import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { TimelineScene } from "@bod/shared";
import { kickerChipStyle, lightPanelStyle, readableTextStyle } from "../textStyles";

interface Props {
  scene: TimelineScene;
}

const ACCENT = "#2563eb";

export function TextOverlayScene({ scene }: Props) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 16 } });
  const rise = interpolate(enter, [0, 1], [42, 0]);
  const kicker = scene.packaging[0] ?? "字幕包装";

  return (
    <AbsoluteFill
      style={{
        ...readableTextStyle(),
        justifyContent: "center",
        alignItems: "center",
        padding: 96,
        background:
          "radial-gradient(circle at 18% 12%, rgba(37,99,235,0.20), transparent 38%), radial-gradient(circle at 85% 88%, rgba(245,158,11,0.18), transparent 40%), linear-gradient(160deg, #eef2ff 0%, #e0f2fe 50%, #fef3c7 100%)",
      }}
    >
      <div
        style={{
          ...lightPanelStyle(),
          display: "flex",
          flexDirection: "column",
          gap: 28,
          maxWidth: 920,
          width: "100%",
          opacity: enter,
          transform: `translateY(${rise}px)`,
        }}
      >
        <span style={kickerChipStyle(ACCENT)}>{kicker}</span>
        <h2
          style={readableTextStyle({
            fontSize: 60,
            fontWeight: 800,
            lineHeight: 1.18,
            color: "#0f172a",
            margin: 0,
          })}
        >
          {scene.title}
        </h2>
        <p
          style={readableTextStyle({
            fontSize: 36,
            lineHeight: 1.6,
            color: "#334155",
            margin: 0,
            whiteSpace: "pre-wrap",
          })}
        >
          {scene.script}
        </p>
        {scene.packaging.length > 0 && (
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            {scene.packaging.map((tag, i) => (
              <span
                key={i}
                style={readableTextStyle({
                  fontSize: 24,
                  color: ACCENT,
                  background: "rgba(37,99,235,0.10)",
                  border: "1px solid rgba(37,99,235,0.24)",
                  borderRadius: 10,
                  padding: "8px 20px",
                })}
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
}
