import type { TimelineScene } from "@bod/shared";
import { TextOverlayScene } from "./TextOverlayScene";
import { ImageCardScene } from "./ImageCardScene";
import { TitleCardScene } from "./TitleCardScene";

export function renderScene(scene: TimelineScene) {
  const strategy = scene.gapHandledBy ?? "direct_asset";

  switch (strategy) {
    case "copywriting":
    case "packaging":
    case "aigc":
      return <TextOverlayScene scene={scene} />;
    case "direct_asset":
    case "reuse":
      return <ImageCardScene scene={scene} />;
    case "reorder":
    default:
      return <TitleCardScene scene={scene} />;
  }
}
