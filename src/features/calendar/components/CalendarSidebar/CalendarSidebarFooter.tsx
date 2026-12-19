import { CalendarDays, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { IconButton, Tooltip } from "../../../../design-system/components";
import type { SidebarPanel } from "../../../../app/layouts/useSidebarLayout";
import {
  CALENDAR_SHORTCUT,
  formatApplicationShortcut,
} from "../../../../app/keyboard/applicationShortcuts";
import { isApplePlatform } from "../../../../shared/platform";

interface CalendarSidebarFooterProps {
  panel: SidebarPanel;
  settingsShortcut: string;
  disabled?: boolean;
  onChange: (panel: SidebarPanel) => void;
}

export function CalendarSidebarFooter({
  panel,
  settingsShortcut,
  disabled,
  onChange,
}: CalendarSidebarFooterProps) {
  const items: readonly {
    panel: SidebarPanel;
    label: string;
    shortcut: string;
    icon: LucideIcon;
  }[] = [
    {
      panel: "calendar",
      label: "Calendar",
      shortcut: formatApplicationShortcut(CALENDAR_SHORTCUT, isApplePlatform()),
      icon: CalendarDays,
    },
    {
      panel: "settings",
      label: "Settings",
      shortcut: settingsShortcut,
      icon: Settings,
    },
  ];

  return (
    <nav
      className="flex shrink-0 items-center justify-between gap-1 border-t border-border px-2 py-1"
      aria-label="Sidebar navigation"
    >
      {items.map((item) => (
        <Tooltip key={item.panel} content={item.label} shortcut={item.shortcut}>
          <IconButton
            icon={item.icon}
            size="compact"
            aria-label={item.label}
            aria-current={panel === item.panel ? "page" : undefined}
            className="aria-[current=page]:bg-accent-subtle aria-[current=page]:text-primary"
            disabled={disabled}
            onClick={() => onChange(item.panel)}
          />
        </Tooltip>
      ))}
    </nav>
  );
}
