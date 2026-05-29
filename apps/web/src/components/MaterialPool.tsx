import { useRef } from "react";
import { Boxes, Plus } from "lucide-react";
import type { MaterialAsset } from "@bod/shared";

function MaterialPill({ asset }: { asset: MaterialAsset }) {
  return (
    <span className="material-pill">
      {asset.type.toUpperCase()} · {asset.label}
    </span>
  );
}

interface MaterialPoolProps {
  materials: MaterialAsset[];
  constraints: string[];
  onMaterialUpload?: (files: File[]) => void;
}

export function MaterialPool({ materials, constraints, onMaterialUpload }: MaterialPoolProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (files && files.length > 0 && onMaterialUpload) {
      onMaterialUpload(Array.from(files));
      e.target.value = "";
    }
  }

  return (
    <section className="panel" aria-labelledby="materials-title">
      <div className="panel-heading">
        <Boxes size={18} aria-hidden="true" />
        <div>
          <span className="panel-kicker">Material Pool</span>
          <h2 id="materials-title">新素材</h2>
        </div>
        {onMaterialUpload && (
          <button
            type="button"
            className="icon-button"
            aria-label="上传素材"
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
      <div className="materials-list">
        {materials.map((asset) => (
          <MaterialPill asset={asset} key={asset.id} />
        ))}
      </div>
      <p className="hint">{constraints.join(" / ")}</p>
    </section>
  );
}
