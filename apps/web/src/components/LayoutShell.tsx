import type { ReactNode } from "react";
import { Zap, Monitor, Smartphone } from "lucide-react";

interface LayoutShellProps {
  leftRail: ReactNode;
  mainContent: ReactNode;
}

export function LayoutShell({ leftRail, mainContent }: LayoutShellProps) {
  return (
    <div className="app-root">
      <header className="top-bar">
        <div className="top-bar-left">
          <div className="window-controls" aria-hidden="true">
            <span className="control-dot close" />
            <span className="control-dot minimize" />
            <span className="control-dot expand" />
          </div>
          <Zap size={13} aria-hidden="true" />
          <span className="app-title">ByteDance OneDragon</span>
        </div>
        <div className="top-bar-center">
          <span className="env-badge">WORKBENCH</span>
          <span className="engine-badge" aria-label="Composition engine status">
            Remotion Core v1.2.0
          </span>
        </div>
        <div className="top-bar-right">
          <div className="api-status">
            <span className="pulse-dot" />
            <span>API Online</span>
          </div>
          <div className="divider" />
          <button type="button" className="top-bar-btn" aria-label="Desktop view">
            <Monitor size={13} aria-hidden="true" />
          </button>
          <button type="button" className="top-bar-btn" aria-label="Mobile view">
            <Smartphone size={13} aria-hidden="true" />
          </button>
        </div>
      </header>
      <main className="app-shell">
        {leftRail}
        <section className="workspace-main">
          {mainContent}
        </section>
      </main>
    </div>
  );
}
