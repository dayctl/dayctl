import { AlertCircle, CalendarDays, Check, CloudOff, CloudUpload, RefreshCw } from "lucide-react";
import { PanelsTopLeft, Settings } from "lucide-react";

import { IconButton, Tooltip } from "../../../../design-system/components";
import type { OpenSidebarPanel, SidebarPanel } from "../../../../app/layouts/useSidebarLayout";
import type { OpenSidebarMenu } from "./CalendarSidebarMenu";
import {
  CALENDAR_SHORTCUT,
  formatApplicationShortcut,
} from "../../../../app/keyboard/applicationShortcuts";
import { isApplePlatform } from "../../../../shared/platform";
import { useOptionalCalendarAccounts } from "../../../accounts/hooks/CalendarAccountsProvider";
import { getSyncSummary } from "../../../accounts/syncSummary";

const SYNC_ICONS = {
  action: { icon: AlertCircle, className: "text-warning" },
  syncing: { icon: RefreshCw, className: "motion-safe:animate-spin" },
  offline: { icon: CloudOff, className: "" },
  pending: { icon: CloudUpload, className: "" },
  synced: { icon: Check, className: "" },
} as const;

interface CalendarSidebarFooterProps {
  panel: SidebarPanel;
  settingsShortcut: string;
  disabled?: boolean;
  onChange: OpenSidebarPanel;
  onOpenMenu: OpenSidebarMenu;
}

export function CalendarSidebarFooter({
  panel,
  settingsShortcut,
  disabled,
  onChange,
  onOpenMenu,
}: CalendarSidebarFooterProps) {
  const accounts = useOptionalCalendarAccounts();
  const sync = accounts ? getSyncSummary(accounts.accounts, accounts.operation) : null;
  const status = sync ? SYNC_ICONS[sync.state] : null;

  return (
    <nav
      className="flex shrink-0 items-center gap-1 border-t border-border px-2 py-1"
      aria-label="Sidebar navigation"
    >
      <div className="min-w-0 flex-1">
        {sync && status && (
          <button
            type="button"
            className="flex min-h-control-compact max-w-full cursor-pointer items-center gap-1.5 rounded-control border-0 bg-transparent px-1.5 text-xs text-secondary hover:bg-surface-hover"
            title="Show accounts"
            disabled={disabled}
            onClick={() => onChange("settings", "accounts")}
          >
            <status.icon
              className={`size-icon-sm shrink-0 ${status.className}`}
              aria-hidden="true"
            />
            <span className="truncate">{sync.label}</span>
          </button>
        )}
      </div>

      {panel === "calendar" && (
        <Tooltip content="Customize sidebar">
          <IconButton
            icon={PanelsTopLeft}
            size="compact"
            aria-label="Customize sidebar"
            aria-haspopup="menu"
            disabled={disabled}
            onClick={(event) => onOpenMenu(event.currentTarget)}
          />
        </Tooltip>
      )}
      <Tooltip
        content="Calendar"
        shortcut={formatApplicationShortcut(CALENDAR_SHORTCUT, isApplePlatform())}
      >
        <IconButton
          icon={CalendarDays}
          size="compact"
          aria-label="Calendar"
          aria-current={panel === "calendar" ? "page" : undefined}
          className="aria-[current=page]:bg-[var(--surface-pressed)] aria-[current=page]:text-primary"
          disabled={disabled}
          onClick={() => onChange("calendar")}
        />
      </Tooltip>
      <Tooltip content="Settings" shortcut={settingsShortcut}>
        <IconButton
          icon={Settings}
          size="compact"
          aria-label="Settings"
          aria-current={panel === "settings" ? "page" : undefined}
          className="aria-[current=page]:bg-[var(--surface-pressed)] aria-[current=page]:text-primary"
          disabled={disabled}
          onClick={() => onChange(panel === "settings" ? "calendar" : "settings")}
        />
      </Tooltip>
    </nav>
  );
}
