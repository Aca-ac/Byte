import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { TimelineScene } from "@bod/shared";
import type { RenderSceneInput } from "../types";
import { readableTextStyle } from "./textStyles";
import { SubtitleOverlay, useFontsReady } from "./sceneSupport";
import { MotionGraphicsScene } from "./scenes/MotionGraphicsScene";
import { TextOverlayScene } from "./scenes/TextOverlayScene";
import { TitleCardScene } from "./scenes/TitleCardScene";

export const FILM_COMPOSITION_ID = "FilmComposition";

interface Props {
  scenes: RenderSceneInput[];
  fps?: number;
}

/** Adapt a film scene into the TimelineScene shape the card components expect. */
function toCardScene(scene: RenderSceneInput): TimelineScene {
  return {
    id: scene.id,
    startSeconds: 0,
    durationSeconds: scene.durationSeconds,
    title: scene.title,
    script: scene.subtitle || scene.title,
    visualDirection: scene.subtitle || scene.title,
    sourceSlotIds: [scene.id],
    materialAssetIds: [],
    packaging: scene.packaging.length > 0 ? scene.packaging : ["标准包装"],
  };
}

function ClipScene({ scene }: { scene: RenderSceneInput }) {
  return (
    <AbsoluteFill style={{ ...readableTextStyle(), background: "#000000" }}>
      {scene.mediaUrl && (
        <OffthreadVideo src={scene.mediaUrl} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      )}
      <SubtitleOverlay
        title={scene.title}
        subtitle={scene.subtitle}
        packaging={scene.packaging}
        accent={scene.accent}
      />
    </AbsoluteFill>
  );
}

function ImageScene({ scene }: { scene: RenderSceneInput }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const zoom = interpolate(frame, [0, fps * Math.max(2, scene.durationSeconds)], [1.04, 1.16], {
    extrapolateRight: "clamp",
  });
  const fade = spring({ frame, fps, config: { damping: 20 } });
  return (
    <AbsoluteFill style={{ ...readableTextStyle(), background: "#0b1220" }}>
      {scene.mediaUrl && (
        <Img
          src={scene.mediaUrl}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${zoom})`,
            opacity: fade,
          }}
        />
      )}
      <SubtitleOverlay
        title={scene.title}
        subtitle={scene.subtitle}
        packaging={scene.packaging}
        accent={scene.accent}
      />
    </AbsoluteFill>
  );
}

export function renderFilmScene(scene: RenderSceneInput) {
  switch (scene.kind) {
    case "clip":
      return <ClipScene scene={scene} />;
    case "image":
      return <ImageScene scene={scene} />;
    case "motion":
      return <MotionGraphicsScene scene={scene} />;
    case "title":
      return <TitleCardScene scene={toCardScene(scene)} />;
    case "card":
    default:
      return <TextOverlayScene scene={toCardScene(scene)} />;
  }
}

export function FilmComposition({ scenes }: Props) {
  useFontsReady();
  const { fps } = useVideoConfig();

  let cursor = 0;
  return (
    <AbsoluteFill style={readableTextStyle({ background: "#05070f" })}>
      {scenes.map((scene) => {
        const durationFrames = Math.max(1, Math.round(scene.durationSeconds * fps));
        const from = cursor;
        cursor += durationFrames;
        return (
          <Sequence key={scene.id} from={from} durationInFrames={durationFrames}>
            {renderFilmScene(scene)}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
