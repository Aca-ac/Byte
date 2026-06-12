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
      }}
    >
      <h2
        style={readableTextStyle({
          fontSize: 56,
          fontWeight: 700,
          color: "#fff",
          textAlign: "center",
          marginBottom: 40,
          transform: `translateY(${(1 - slideUp) * 30}px)`,
        })}
      >
        {scene.title}
      </h2>
      <p
        style={readableTextStyle({
          fontSize: 36,
          color: "#ccc",
          textAlign: "center",
          lineHeight: 1.6,
          maxWidth: 900,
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
                color: "#999",
                border: "1px solid #555",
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
