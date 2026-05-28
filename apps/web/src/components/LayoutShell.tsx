import type { ReactNode } from "react";

interface LayoutShellProps {
  leftRail: ReactNode;
  mainContent: ReactNode;
}

export function LayoutShell({ leftRail, mainContent }: LayoutShellProps) {
  return (
    <main className="app-shell">
      {leftRail}
      <section className="workspace-main">
        {mainContent}
      </section>
    </main>
  );
}
