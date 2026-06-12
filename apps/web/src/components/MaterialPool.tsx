import { useRef } from "react";
import { Boxes, Plus, Film, Image, FileText, Upload, CheckCircle2, Loader2, AlertTriangle, Clock, Music2 } from "lucide-react";
import type { MaterialAsset, AnalysisStatus } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";
import type { UploadAssetResponse } from "../api/client";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const analysisStatusConfig: Record<
  AnalysisStatus,
  { icon: typeof CheckCircle2; className: string; labelKey: string }
> = {
  pending: { icon: Clock, className: "analysis--pending", labelKey: "material.card.pending" },
  analyzing: { icon: Loader2, className: "analysis--analyzing", labelKey: "material.card.analyzing" },
  ready: { icon: CheckCircle2, className: "analysis--ready", labelKey: "material.card.analyzed" },
  error: { icon: AlertTriangle, className: "analysis--error", labelKey: "material.card.error" },
};

function MaterialCard({ asset }: { asset: MaterialAsset }) {
  const { t } = useTranslation();
  const isVideo = asset.type === "video";
  const isImage = asset.type === "image";
  const isAudio = asset.type === "audio";
  const Icon = isVideo ? Film : isImage ? Image : isAudio ? Music2 : FileText;

  // Get extended fields if available (from UploadAssetResponse)
  const extended = asset as Partial<UploadAssetResponse>;
  const sizeText = formatFileSize(asset.sizeBytes);
  const previewUrl = asset.publicUrl ?? extended.previewUrl;
  const mimeType = extended.mimeType;
  const analysisStatus = asset.analysisStatus;

  const analysisConfig = analysisStatus ? analysisStatusConfig[analysisStatus] : null;

  return (
    <article className={`material-card material-card--${asset.type}`}>
      <div className="material-card-preview" aria-hidden="true">
        {isImage && previewUrl ? (
          <img
            src={previewUrl}
            alt={asset.label}
            className="material-card-thumbnail"
            loading="lazy"
          />
        ) : (
          <Icon size={20} className="material-card-icon" />
        )}
        {isVideo && <span className="material-card-video-badge"><Film size={10} /> Video</span>}
      </div>
      <div className="material-card-info">
        <span className="material-card-type">{asset.type.toUpperCase()}</span>
        <span className="material-card-label" title={asset.label}>{asset.label}</span>
        {sizeText && <span className="material-card-size">{sizeText}</span>}
        {mimeType && <span className="material-card-mime">{mimeType}</span>}
        {asset.tags.length > 0 && (
          <div className="material-card-tags">
            {asset.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="material-tag">{tag}</span>
            ))}
          </div>
        )}
        {analysisConfig && (() => {
          const StatusIcon = analysisConfig.icon;
          return (
            <div className={`material-card-analysis ${analysisConfig.className}`} data-testid="analysis-status">
              <StatusIcon size={10} aria-hidden="true" />
              <span>{t(analysisConfig.labelKey)}</span>
            </div>
          );
        })()}
      </div>
    </article>
  );
}

interface MaterialPoolProps {
  materials: MaterialAsset[];
  constraints: string[];
  onMaterialUpload?: (files: File[]) => void;
  uploadErrors?: { filename: string; error: string }[];
  uploadStatus?: string;
  uploadError?: string;
}

export function MaterialPool({ materials, constraints, onMaterialUpload, uploadErrors, uploadStatus, uploadError }: MaterialPoolProps) {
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
          accept="video/*,image/*,audio/*,text/plain"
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
            <span>{t("panel.materials.upload")}</span>
          </div>
        )}
      </div>
      {uploadStatus && uploadStatus !== "idle" && (
        <div className={`material-upload-status material-upload-status--${uploadStatus}`} data-testid="material-upload-status">
          {uploadStatus === "uploading" && <Loader2 size={12} className="spin-icon" />}
          {uploadStatus === "failed" && <AlertTriangle size={12} />}
          {uploadStatus === "partial-failed" && <AlertTriangle size={12} />}
          {uploadStatus === "uploaded" && <CheckCircle2 size={12} />}
          <span>{t(
            uploadStatus === "uploading" ? "material.status.uploading" :
            uploadStatus === "uploaded" ? "material.status.uploaded" :
            uploadStatus === "partial-failed" ? "material.status.partial" :
            "material.status.failed"
          )}</span>
        </div>
      )}
      {uploadError && (
        <div className="material-upload-error" data-testid="material-upload-error">
          <AlertTriangle size={12} />
          <span>{uploadError}</span>
        </div>
      )}
      {uploadErrors && uploadErrors.length > 0 && (
        <div className="material-upload-errors" data-testid="material-upload-errors">
          {uploadErrors.map((err, i) => (
            <div key={i} className="material-upload-error-item">
              <AlertTriangle size={10} />
              <span className="error-filename">{err.filename}:</span>
              <span className="error-message">{err.error}</span>
            </div>
          ))}
        </div>
      )}
      <p className="hint">{constraints.join(" / ")}</p>
    </section>
  );
}
