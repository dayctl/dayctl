import type { Command, CommandRegistry } from "../commands/command.types";
import type { SearchRequest } from "../search/components/SearchDialog/searchDialog.types";
import { SETTINGS_SECTIONS, findSettingsSection } from "../../features/settings/settingsSections";
import { createRegionCommands } from "./regionCommands";
import type { WorkspaceShell } from "./useWorkspaceShell";
import type { WorkspaceId, WorkspaceKeyboard } from "./workspace.types";

export function createWorkspaceCommands(
  shell: WorkspaceShell,
  order: readonly WorkspaceId[],
  { busy, panelsLocked, searchUnavailable }: WorkspaceKeyboard,
  openSearch: (request: SearchRequest) => void,
  openTasks: Command | undefined,
): CommandRegistry {
  const { active, openWorkspace, compact, sidebar, commandLine } = shell;
  const panelsAvailable = !panelsLocked;
  const search = {
    enabled: !searchUnavailable,
    unavailable: "Finish the current action first.",
  };

  function open(workspace: WorkspaceId) {
    if (workspace === active) sidebar.openPanel("workspace");
    else openWorkspace(workspace);
  }

  return {
    ...createRegionCommands(shell, order, panelsAvailable, open),
    "search.open": {
      ...search,
      resolve: (text) => ({ ok: true, value: text, description: `Search for “${text}”` }),
      execute: (_, query) => openSearch({ mode: "search", query }),
    },
    "palette.open": { ...search, execute: () => openSearch({ mode: "palette" }) },
    "sidebar.toggle": {
      enabled: !compact && panelsAvailable,
      execute: () => sidebar.toggle(),
    },
    "commandLine.open": { enabled: !busy, execute: commandLine.show },
    "help.open": {
      enabled: panelsAvailable,
      execute: () => sidebar.openPanel("settings", "keyboard"),
    },
    "notifications.settings": {
      enabled: panelsAvailable,
      execute: () => sidebar.openPanel("settings", "notifications"),
    },
    "calendar.open": { enabled: panelsAvailable, execute: () => open("calendar") },
    "tasks.open": {
      options: openTasks?.options,
      enabled: panelsAvailable,
      execute: (count, view) => {
        if (view === undefined) open("tasks");
        else openTasks?.execute(count, view);
      },
    },
    "keyboard.customize": {
      enabled: panelsAvailable,
      execute: () => {
        sidebar.openPanel("settings", "keyboard");
        setTimeout(
          () => document.querySelector<HTMLElement>('[data-keymap-nav][tabindex="0"]')?.focus(),
          50,
        );
      },
    },
    "settings.open": {
      enabled: panelsAvailable,
      options: () =>
        SETTINGS_SECTIONS.map(({ id, label }) => ({
          value: id,
          label,
          title: `Open ${label} settings`,
        })),
      execute: (_, section) => sidebar.openPanel("settings", findSettingsSection(section)),
    },
  };
}
