import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { RenderSceneInput } from "../../types";
import { kickerChipStyle, readableTextStyle } from "../textStyles";

interface Props {
  scene: RenderSceneInput;
}

// HyperFrames-style motion graphics, rendered with Remotion's HTML/CSS engine:
// staggered kinetic-typography reveal of the title, an animated underline, and
// a fading subtitle. This is the real output of the `hyperframes-html` route.
export function MotionGraphicsScene({ scene }: Props) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const accent = scene.accent ?? "#22d3ee";

  const words = scene.title.split(/(\s+)/).filter((w) => w.trim().length > 0);
  const underline = spring({ frame: frame - 6, fps, config: { damping: 200 } });
  const subtitleIn = spring({ frame: frame - 12, fps, config: { damping: 18 } });

  return (
    <AbsoluteFill
      style={{
        ...readableTextStyle(),
        justifyContent: "center",
        alignItems: "flex-start",
        padding: 110,
        background:
          "radial-gradient(circle at 12% 18%, rgba(34,211,238,0.22), transparent 42%), linear-gradient(150deg, #0b1220 0%, #111c44 55%, #1e1b4b 100%)",
      }}
    >
      <span style={{ ...kickerChipStyle(accent), marginBottom: 36 }}>
        {scene.packaging[0] ?? "图文动效"}
      </span>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0 22px", maxWidth: 940 }}>
        {words.map((word, i) => {
          const wordIn = spring({ frame: frame - i * 4, fps, config: { damping: 14 } });
          return (
            <span
              key={i}
              style={readableTextStyle({
                fontSize: 78,
                fontWeight: 800,
                lineHeight: 1.2,
                color: "#ffffff",
                opacity: wordIn,
                transform: `translateY(${interpolate(wordIn, [0, 1], [40, 0])}px)`,
              })}
            >
              {word}
            </span>
          );
        })}
      </div>

      <div
        style={{
          marginTop: 28,
          height: 8,
          width: interpolate(underline, [0, 1], [0, 360]),
          borderRadius: 999,
          background: accent,
        }}
      />

      {scene.subtitle && scene.subtitle !== scene.title && (
        <p
          style={readableTextStyle({
            marginTop: 36,
            fontSize: 38,
            lineHeight: 1.55,
            color: "rgba(226,232,240,0.96)",
            maxWidth: 880,
            whiteSpace: "pre-wrap",
            opacity: subtitleIn,
            transform: `translateY(${interpolate(subtitleIn, [0, 1], [24, 0])}px)`,
          })}
        >
          {scene.subtitle}
        </p>
      )}
    </AbsoluteFill>
  );
}
