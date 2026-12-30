import type { ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { IconButton } from "../../design-system/components";
import { useKeymap } from "../keyboard/useKeymap";

interface AppToolbarProps {
  sidebarCollapsed: boolean;
  sidebarToggleDisabled: boolean;
  onToggleSidebar: () => void;
  heading: ReactNode;
  compactActions: ReactNode;
  children?: ReactNode;
}

export function AppToolbar({
  sidebarCollapsed,
  sidebarToggleDisabled,
  onToggleSidebar,
  heading,
  compactActions,
  children,
}: AppToolbarProps) {
  const hint = useKeymap().hint("sidebar.toggle");
  const label = sidebarCollapsed ? "Show sidebar" : "Hide sidebar";

  return (
    <div className="@container grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 compact:gap-y-1 short:min-[561px]:flex min-[769px]:flex">
      <div className="app-toolbar__leading flex min-w-0 items-center gap-2 min-[769px]:flex-1">
        <div className="app-toolbar__sidebar-toggle shrink-0 compact:hidden">
          <IconButton
            icon={sidebarCollapsed ? PanelLeftOpen : PanelLeftClose}
            size="compact"
            aria-label={label}
            aria-expanded={!sidebarCollapsed}
            aria-controls={sidebarCollapsed ? undefined : "app-sidebar"}
            title={hint ? `${label} (${hint})` : label}
            disabled={sidebarToggleDisabled}
            onClick={onToggleSidebar}
          />
        </div>

        {heading}
      </div>

      <div data-tauri-drag-region className="app-toolbar__drag-region" aria-hidden="true" />

      <div className="hidden items-center justify-self-end compact:flex short:min-[561px]:order-last">
        {compactActions}
      </div>

      {children && (
        <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 compact:col-span-2 compact:justify-between compact:gap-1">
          {children}
        </div>
      )}
    </div>
  );
}
