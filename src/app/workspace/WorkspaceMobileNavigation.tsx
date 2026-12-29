import { usePreferences } from "../preferences/PreferencesProvider";
import type { RunCommand, WorkspaceId } from "./workspace.types";

import { WORKSPACES } from "./workspaces";

interface WorkspaceMobileNavigationProps {
  active: WorkspaceId;
  run: RunCommand;
}

export function WorkspaceMobileNavigation({ active, run }: WorkspaceMobileNavigationProps) {
  const { workspaceOrder } = usePreferences().preferences;

  return workspaceOrder.map((id) => {
    const { label, icon: Icon, command } = WORKSPACES[id];

    return (
      <button
        key={id}
        type="button"
        className="flex min-h-control-touch flex-1 cursor-pointer items-center justify-center gap-2 rounded-control border-0 bg-transparent text-sm text-secondary focus-visible:bg-focus-background focus-visible:outline-none aria-[current=page]:font-medium aria-[current=page]:text-primary"
        aria-current={active === id ? "page" : undefined}
        onClick={() => run(command)}
      >
        <Icon className="size-icon-md" aria-hidden="true" />
        {label}
      </button>
    );
  });
}
