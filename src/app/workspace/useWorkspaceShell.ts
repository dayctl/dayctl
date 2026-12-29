import { useCallback, useRef, useState } from "react";

import { useApplicationOperationLock } from "../../shared/useApplicationOperationLock";
import { useCompactLayout } from "../../shared/useCompactLayout";
import { useSidebarLayout } from "../layouts/useSidebarLayout";
import { usePreferences } from "../preferences/PreferencesProvider";
import type { SearchRequest } from "../search/components/SearchDialog/searchDialog.types";
import { useWorkspaceCommandLine } from "./useWorkspaceCommandLine";
import { loadStartupWorkspace, saveLastWorkspace } from "./startupWorkspace";
import type { RunCommand, WorkspaceId } from "./workspace.types";

export function useWorkspaceShell() {
  const compact = useCompactLayout();
  const sidebar = useSidebarLayout(compact);
  const { vimEnabled, startupWorkspace } = usePreferences().preferences;
  const [active, setActive] = useState(() => loadStartupWorkspace(startupWorkspace));
  const { closePanel } = sidebar;
  const commandLine = useWorkspaceCommandLine(vimEnabled);
  const [searchRequest, setSearchRequest] = useState<SearchRequest | null>(null);
  const installationLocked = useApplicationOperationLock();
  const dispatcher = useRef<RunCommand>(() => {});
  const run = useCallback<RunCommand>((...call) => dispatcher.current(...call), []);
  const connectDispatcher = useCallback((next: RunCommand) => {
    dispatcher.current = next;
  }, []);

  const openWorkspace = useCallback(
    (id: WorkspaceId) => {
      setActive(id);
      saveLastWorkspace(id);
      closePanel();
    },
    [closePanel],
  );

  return {
    active,
    openWorkspace,
    compact,
    sidebar,
    commandLine,
    searchRequest,
    setSearchRequest,
    installationLocked,
    run,
    connectDispatcher,
  };
}

export type WorkspaceShell = ReturnType<typeof useWorkspaceShell>;
