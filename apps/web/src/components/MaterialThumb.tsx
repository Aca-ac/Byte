import type { CSSProperties } from "react";
import { Film, Image as ImageIcon, Music2, FileText, Play } from "lucide-react";
import type { MaterialAsset } from "@bod/shared";

// Uploaded assets carry a frontend-only blob `previewUrl`; persisted ones only
// keep `publicUrl` (`/media/<file>`, same-origin). Prefer the blob when present
// because it renders instantly without a network round-trip.
type ThumbnailAsset = MaterialAsset & { previewUrl?: string };

export function materialThumbUrl(asset: MaterialAsset): string | undefined {
  const extended = asset as ThumbnailAsset;
  return extended.previewUrl ?? asset.publicUrl ?? undefined;
}

const TYPE_ICON: Record<MaterialAsset["type"], typeof Film> = {
  video: Film,
  image: ImageIcon,
  audio: Music2,
  text: FileText,
};

interface MaterialThumbProps {
  asset: MaterialAsset;
  /** Square edge length in px. */
  size?: number;
  className?: string;
}

/**
 * Compact square preview for a material asset: real cover for image/video,
 * a typed icon tile for audio/text. Used wherever the UI previously showed a
 * raw id or filename, so users recognise their footage at a glance.
 */
export function MaterialThumb({ asset, size = 40, className = "" }: MaterialThumbProps) {
  const url = materialThumbUrl(asset);
  const Icon = TYPE_ICON[asset.type] ?? FileText;
  const style: CSSProperties = { width: size, height: size };
  const base = `material-thumb material-thumb--${asset.type} ${className}`.trim();
  const iconSize = Math.max(13, Math.round(size * 0.4));

  if (asset.type === "image" && url) {
    return (
      <span className={base} style={style}>
        <img src={url} alt={asset.label} loading="lazy" />
      </span>
    );
  }

  if (asset.type === "video" && url) {
    return (
      <span className={base} style={style}>
        {/* `#t=0.5` nudges the element to render a frame as a poster. */}
        <video src={`${url}#t=0.5`} muted playsInline preload="metadata" />
        <span className="material-thumb-play" aria-hidden="true">
          <Play size={Math.max(9, Math.round(size * 0.26))} />
        </span>
      </span>
    );
  }

  return (
    <span className={`${base} material-thumb--icon`} style={style} aria-hidden="true">
      <Icon size={iconSize} />
    </span>
  );
}
