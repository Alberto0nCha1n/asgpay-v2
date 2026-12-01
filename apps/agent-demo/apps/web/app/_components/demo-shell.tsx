import type { ReactNode } from "react";
import { DemoPanel } from "./demo-panel";

export function DemoShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col lg:flex-row">
      <DemoPanel />
      {/* transform makes the chat's fixed header/composer stay inside this column */}
      <div className="relative min-h-0 flex-1 [transform:translateZ(0)]">{children}</div>
    </div>
  );
}
