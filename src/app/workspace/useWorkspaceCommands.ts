import { useLayoutEffect } from "react";

import { resolveArgument } from "../commands/commandArguments";
import { getCommandDefinition } from "../commands/commandCatalog";
import { createRegistryCommandLine } from "../commands/commandLine/registryCommandLine";
import type { CommandOutput, CommandRegistry } from "../commands/command.types";
import type { CalendarKeyBinding } from "../keyboard/keybindings";
import { getKeyContinuations } from "../keyboard/keyContinuations";
import { useKeyboard } from "../keyboard/useKeyboard";
import { useKeymap } from "../keyboard/useKeymap";
import { usePreferences } from "../preferences/PreferencesProvider";
import type { SearchRequest } from "../search/components/SearchDialog/searchDialog.types";
import type { WorkspaceShell } from "./useWorkspaceShell";
import type { RunCommand, WorkspaceKeyboard } from "./workspace.types";
import { createWorkspaceCommands } from "./workspaceCommands";

interface WorkspaceCommandsOptions {
  shell: WorkspaceShell;
  workspace: WorkspaceKeyboard;
  crossCommands: CommandRegistry;
  applicationCommands: CommandRegistry;
  showOutput: (output: CommandOutput) => void;
}

export function useWorkspaceCommands({
  shell,
  workspace,
  crossCommands,
  applicationCommands,
  showOutput,
}: WorkspaceCommandsOptions) {
  const { sidebar, commandLine, searchRequest, setSearchRequest, installationLocked } = shell;
  const { isResizing } = sidebar;
  const keymap = useKeymap();
  const { workspaceOrder } = usePreferences().preferences;
  const openSearch = (request: SearchRequest) => {
    if (!workspace.searchUnavailable && !isResizing()) setSearchRequest(request);
  };
  const own: CommandRegistry = { ...crossCommands, ...workspace.commands };
  const commands: CommandRegistry = {
    ...own,
    ...createWorkspaceCommands(shell, workspaceOrder, workspace, openSearch, own["tasks.open"]),
    ...applicationCommands,
  };
  const { pending, pendingKeys } = useKeyboard({
    commands,
    bindings: keymap[shell.active],
    scoped: keymap.profile === "standard",
    enabled: workspace.enabled && !installationLocked && searchRequest === null,
    mode: workspace.mode,
    isBlocked: isResizing,
    interceptKeyDown: workspace.interceptKeyDown,
    onCustomBinding: runBinding,
  });

  const run: RunCommand = (id, count, argument) => {
    if (!applicationCommands[id] && (installationLocked || isResizing())) return;
    if (workspace.beforeRun?.(id) === false) return;

    const command = commands[id];
    const parameter = getCommandDefinition(id).argument;

    if (!command || command.enabled === false) return;
    if (parameter && !parameter.optional && argument === undefined) {
      return openSearch({ mode: "palette", command: id });
    }

    command.execute(count, argument);
  };

  function runBinding({ command: id, argument = "", keys }: CalendarKeyBinding) {
    const command = commands[id];

    if (!command || command.enabled === false) return;
    if (!argument) return run(id);

    const result = resolveArgument(id, command, argument);

    if (result.ok) return run(id, undefined, result.argument);
    showOutput({
      title: getCommandDefinition(id).label,
      description: `The shortcut ${keys.join(" ")} could not run. ${result.message}`,
      rows: [],
    });
  }

  useLayoutEffect(() => shell.connectDispatcher(run));

  return {
    commands,
    keymap,
    run,
    pending: workspace.pending ?? pending,
    continuations: getKeyContinuations(keymap[shell.active], pendingKeys, workspace.mode),
    searchBlocked: workspace.searchUnavailable || commandLine.open,
    commandLine: commandLine.connect(
      createRegistryCommandLine(
        commands,
        keymap.aliases,
        shell.active === "tasks" ? "task" : undefined,
      ),
      run,
    ),
  };
}

export type WorkspaceCommands = ReturnType<typeof useWorkspaceCommands>;
