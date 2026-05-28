import { Boxes } from "lucide-react";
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
}

export function MaterialPool({ materials, constraints }: MaterialPoolProps) {
  return (
    <section className="panel" aria-labelledby="materials-title">
      <div className="panel-heading">
        <Boxes size={18} aria-hidden="true" />
        <h2 id="materials-title">新素材</h2>
      </div>
      <div className="materials-list">
        {materials.map((asset) => (
          <MaterialPill asset={asset} key={asset.id} />
        ))}
      </div>
      <p className="hint">{constraints.join(" / ")}</p>
    </section>
  );
}
