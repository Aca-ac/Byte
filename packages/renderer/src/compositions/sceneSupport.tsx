import { useEffect, useState } from "react";
import { continueRender, delayRender, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { darkPanelStyle, kickerChipStyle, readableTextStyle } from "./textStyles";

// Weights/sizes used by the scene components. We explicitly load each before the
// headless renderer captures frames; otherwise CJK glyphs render as tofu boxes
// because @font-face CSS loads asynchronously.
const FONT_PROBES = ["400 48px 'Noto Sans SC'", "700 48px 'Noto Sans SC'", "800 48px 'Noto Sans SC'"];

/** Block frame capture until the bundled CJK font weights are loaded. */
export function useFontsReady(): void {
  const [handle] = useState(() => delayRender("Loading CJK fonts"));

  useEffect(() => {
    let active = true;
    const waitForFonts = async () => {
      try {
        const fontSet = (globalThis as { document?: Document }).document?.fonts;
        if (fontSet) {
          await Promise.all(FONT_PROBES.map((probe) => fontSet.load(probe, "中文样例")));
          await fontSet.ready;
        }
      } catch {
        // Never hang the render on a font failure — fall back to system fonts.
      } finally {
        if (active) continueRender(handle);
      }
    };
    void waitForFonts();
    return () => {
      active = false;
    };
  }, [handle]);
}

interface SubtitleOverlayProps {
  title: string;
  subtitle: string;
  packaging: string[];
  accent?: string;
}

/**
 * Lower-third caption panel drawn over footage/images so subtitles and
 * packaging stay legible on top of real Seedance clips.
 */
export function SubtitleOverlay({ title, subtitle, packaging, accent = "#38bdf8" }: SubtitleOverlayProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 18 } });
  const rise = interpolate(enter, [0, 1], [40, 0]);

  return (
    <>
      {/* Bottom scrim improves contrast regardless of the underlying clip. */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: "46%",
          background: "linear-gradient(180deg, rgba(2,6,23,0) 0%, rgba(2,6,23,0.72) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 72,
          right: 72,
          bottom: 96,
          opacity: enter,
          transform: `translateY(${rise}px)`,
        }}
      >
        <div style={{ ...darkPanelStyle({ padding: "40px 48px" }), display: "flex", flexDirection: "column", gap: 18 }}>
          {(packaging[0] || title) && (
            <span style={kickerChipStyle(accent)}>{packaging[0] ?? title}</span>
          )}
          <h2
            style={readableTextStyle({
              fontSize: 52,
              fontWeight: 800,
              lineHeight: 1.18,
              color: "#ffffff",
              margin: 0,
              textShadow: "0 3px 18px rgba(0,0,0,0.5)",
            })}
          >
            {title}
          </h2>
          {subtitle && subtitle !== title && (
            <p
              style={readableTextStyle({
                fontSize: 32,
                lineHeight: 1.5,
                color: "#e2e8f0",
                margin: 0,
                whiteSpace: "pre-wrap",
                textShadow: "0 2px 12px rgba(0,0,0,0.45)",
              })}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
