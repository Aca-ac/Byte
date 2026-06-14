import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { TimelineScene } from "@bod/shared";
import { readableTextStyle } from "../textStyles";

interface Props {
  scene: TimelineScene;
}

export function TextOverlayScene({ scene }: Props) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const opacity = spring({
    frame,
    fps,
    config: { damping: 12 },
  });

  const slideUp = spring({
    frame,
    fps,
    config: { damping: 15 },
  });

  return (
    <AbsoluteFill
      style={{
        fontFamily: readableTextStyle().fontFamily,
        justifyContent: "center",
        alignItems: "center",
        padding: 80,
        opacity,
        background:
          "radial-gradient(circle at 20% 15%, rgba(37, 99, 235, 0.24), transparent 32%), linear-gradient(160deg, #f8fafc 0%, #e0f2fe 48%, #fef3c7 100%)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 56,
          border: "3px solid rgba(15, 23, 42, 0.1)",
          borderRadius: 48,
        }}
      />
      <h2
        style={readableTextStyle({
          fontSize: 54,
          fontWeight: 700,
          color: "#0f172a",
          textAlign: "center",
          marginBottom: 40,
          transform: `translateY(${(1 - slideUp) * 30}px)`,
          maxWidth: 900,
        })}
      >
        {scene.title}
      </h2>
      <p
        style={readableTextStyle({
          fontSize: 34,
          color: "#334155",
          textAlign: "center",
          lineHeight: 1.6,
          maxWidth: 900,
          whiteSpace: "pre-wrap",
        })}
      >
        {scene.script}
      </p>
      {scene.packaging.length > 0 && (
        <div style={{ marginTop: 60, display: "flex", gap: 16, flexWrap: "wrap", justifyContent: "center" }}>
          {scene.packaging.map((tag: string, i: number) => (
            <span
              key={i}
              style={{
                fontFamily: readableTextStyle().fontFamily,
                fontSize: 24,
                color: "#1d4ed8",
                background: "rgba(255,255,255,0.72)",
                border: "1px solid rgba(29,78,216,0.22)",
                borderRadius: 8,
                padding: "8px 20px",
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </AbsoluteFill>
  );
}
