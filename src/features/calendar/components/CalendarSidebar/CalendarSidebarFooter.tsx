import { CalendarDays, Keyboard, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { IconButton, Tooltip } from "../../../../design-system/components";
import type { SidebarPanel } from "../../../../app/layouts/useSidebarLayout";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import {
  CALENDAR_SHORTCUT,
  formatApplicationShortcut,
  isApplePlatform,
} from "../../../../app/keyboard/applicationShortcuts";
import { KEY_BINDINGS, getBindingLabel } from "../../../../app/keyboard/keybindings";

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
  const { preferences } = usePreferences();

  const calendarShortcut = formatApplicationShortcut(CALENDAR_SHORTCUT, isApplePlatform());

  const helpBinding = KEY_BINDINGS.find((binding) => binding.command === "help.open");

  const shortcutsShortcut =
    preferences.vimEnabled && helpBinding ? getBindingLabel(helpBinding) : undefined;

  const items: readonly {
    panel: SidebarPanel;
    label: string;
    shortcut?: string;
    icon: LucideIcon;
  }[] = [
    {
      panel: "calendar",
      label: "Calendar",
      shortcut: calendarShortcut,
      icon: CalendarDays,
    },
    {
      panel: "shortcuts",
      label: "Shortcuts",
      shortcut: shortcutsShortcut,
      icon: Keyboard,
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
      className="flex shrink-0 items-center gap-1 border-t border-border px-2 py-1"
      aria-label="Sidebar navigation"
    >
      {items.map((item) => (
        <Tooltip key={item.panel} content={item.label} shortcut={item.shortcut}>
          <IconButton
            icon={item.icon}
            size="compact"
            aria-label={item.label}
            aria-current={
              panel === item.panel || (panel === "changelog" && item.panel === "settings")
                ? "page"
                : undefined
            }
            className={`aria-[current=page]:bg-accent-subtle aria-[current=page]:text-primary ${
              item.panel === "settings" ? "ml-auto" : ""
            }`}
            disabled={disabled}
            onClick={() => onChange(item.panel)}
          />
        </Tooltip>
      ))}
    </nav>
  );
}
