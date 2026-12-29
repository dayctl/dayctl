import { AlertCircle, Check, CloudOff, CloudUpload, RefreshCw, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { IconButton, Tooltip } from "../../design-system/components";
import { useOptionalCalendarAccounts } from "../../features/accounts/hooks/CalendarAccountsProvider";
import { getSyncSummary } from "../../features/accounts/syncSummary";
import { useKeymap } from "../keyboard/useKeymap";
import type { OpenSidebarPanel, SidebarPanel } from "../layouts/useSidebarLayout";
import { usePreferences } from "../preferences/PreferencesProvider";
import type { RunCommand, WorkspaceId } from "./workspace.types";
import { WORKSPACES } from "./workspaces";
import "./WorkspaceSidebarFooter.css";

const SYNC_ICONS = {
  action: { icon: AlertCircle, className: "text-warning" },
  syncing: { icon: RefreshCw, className: "motion-safe:animate-spin" },
  offline: { icon: CloudOff, className: "" },
  pending: { icon: CloudUpload, className: "" },
  synced: { icon: Check, className: "" },
} as const;

interface WorkspaceSidebarFooterProps {
  active: WorkspaceId;
  panel: SidebarPanel;
  run: RunCommand;
  disabled?: boolean;
  onChange: OpenSidebarPanel;
}

export function WorkspaceSidebarFooter({
  active,
  panel,
  run,
  disabled,
  onChange,
}: WorkspaceSidebarFooterProps) {
  const accounts = useOptionalCalendarAccounts();
  const { workspaceOrder } = usePreferences().preferences;
  const { hint } = useKeymap();
  const sync = accounts ? getSyncSummary(accounts.accounts, accounts.operation) : null;
  const status = sync ? SYNC_ICONS[sync.state] : null;

  return (
    <nav className="workspace-footer" aria-label="Sidebar navigation">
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
      {workspaceOrder.map((id) => {
        const { label, icon, command } = WORKSPACES[id];

        return (
          <FooterButton
            key={id}
            icon={icon}
            label={label}
            shortcut={hint(command)}
            current={panel === "workspace" && active === id}
            disabled={disabled}
            onSelect={() => run(command)}
          />
        );
      })}
      <FooterButton
        icon={Settings}
        label="Settings"
        shortcut={hint("settings.open")}
        current={panel === "settings"}
        disabled={disabled}
        onSelect={() => onChange(panel === "settings" ? "workspace" : "settings")}
      />
    </nav>
  );
}

interface FooterButtonProps {
  icon: LucideIcon;
  label: string;
  shortcut: string | undefined;
  current: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

function FooterButton({ icon, label, shortcut, current, disabled, onSelect }: FooterButtonProps) {
  return (
    <Tooltip content={label} shortcut={shortcut}>
      <IconButton
        icon={icon}
        size="compact"
        aria-label={label}
        aria-current={current ? "page" : undefined}
        className="workspace-footer__button"
        disabled={disabled}
        onClick={onSelect}
      />
    </Tooltip>
  );
}
