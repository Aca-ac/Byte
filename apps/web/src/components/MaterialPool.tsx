import { useRef } from "react";
import { Boxes, Plus, Film, Image, FileText, Upload } from "lucide-react";
import type { MaterialAsset } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";

function MaterialCard({ asset }: { asset: MaterialAsset }) {
  const isVideo = asset.type === "video";
  const isImage = asset.type === "image";
  const Icon = isVideo ? Film : isImage ? Image : FileText;
  
  // Format readable size
  const assetSizeBytes = asset.sizeBytes;
  const sizeKB = assetSizeBytes ? (assetSizeBytes / 1024).toFixed(1) : null;
  const sizeText = sizeKB ? `${sizeKB} KB` : isVideo ? "4.2 MB" : isImage ? "850 KB" : "12 KB";
  
  // Custom media metadata tags
  const specText = isVideo ? "1080p · 24fps" : isImage ? "PNG · 4K" : "TXT · Draft";

  return (
    <article className={`material-card material-card--${asset.type}`}>
      <div className="material-card-preview" aria-hidden="true">
        <Icon size={20} className="material-card-icon" />
        <span className="material-card-badge">{specText}</span>
      </div>
      <div className="material-card-info">
        <span className="material-card-type">{asset.type.toUpperCase()}</span>
        <span className="material-card-label" title={asset.label}>{asset.label}</span>
        <span className="material-card-size">{sizeText}</span>
      </div>
    </article>
  );
}

interface MaterialPoolProps {
  materials: MaterialAsset[];
  constraints: string[];
  onMaterialUpload?: (files: File[]) => void;
}

export function MaterialPool({ materials, constraints, onMaterialUpload }: MaterialPoolProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation();

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (files && files.length > 0 && onMaterialUpload) {
      onMaterialUpload(Array.from(files));
      e.target.value = "";
    }
  }

  return (
    <section className="panel materials-panel" aria-labelledby="materials-title">
      <div className="panel-heading">
        <Boxes size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">{t("panel.materials.kicker")}</span>
          <h2 id="materials-title">{t("panel.materials.title")}</h2>
        </div>
        <span className="panel-badge">{materials.length} {t("panel.materials.assets")}</span>
        {onMaterialUpload && (
          <button
            type="button"
            className="icon-button"
            aria-label={t("panel.materials.upload")}
            onClick={() => inputRef.current?.click()}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {onMaterialUpload && (
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="video/*,image/*,text/plain"
          className="hidden-input"
          onChange={handleChange}
        />
      )}
      <div className="materials-grid">
        {materials.map((asset) => (
          <MaterialCard asset={asset} key={asset.id} />
        ))}
        {onMaterialUpload && (
          <div 
            className="material-upload-card" 
            onClick={() => inputRef.current?.click()}
            role="presentation"
          >
            <Upload size={18} className="upload-arrow" />
            <span>Ingest Media</span>
            <small>{t("panel.materials.upload")}</small>
          </div>
        )}
      </div>
      <p className="hint">{constraints.join(" / ")}</p>
    </section>
  );
}
