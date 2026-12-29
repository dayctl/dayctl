import type { Command, CommandId, CommandRegistry } from "../commands/command.types";
import type { WorkspaceId } from "./workspace.types";

const SHARED_COMMANDS: Readonly<Record<WorkspaceId, RegExp>> = {
  calendar: /^(calendar\.(goto|today|view(\..+)?)|event\.create)$/,
  tasks: /^(tasks\.(open|view\..+|newList)|task\.(create|capture))$/,
};

const STAYS_IN_PLACE: ReadonlySet<CommandId> = new Set(["task.capture", "tasks.newList"]);

export function getCrossWorkspaceCommands(
  source: WorkspaceId,
  commands: CommandRegistry,
  available: boolean,
  openWorkspace: (id: WorkspaceId) => void,
): CommandRegistry {
  const shared = (Object.keys(commands) as CommandId[]).filter((id) =>
    SHARED_COMMANDS[source].test(id),
  );

  return Object.fromEntries(
    shared.flatMap((id) => {
      const command = commands[id];
      if (!command) return [];

      const execute: Command["execute"] = (...call) => {
        if (!STAYS_IN_PLACE.has(id)) openWorkspace(source);
        command.execute(...call);
      };

      return [
        [
          id,
          {
            ...command,
            selected: undefined,
            enabled: available && command.enabled !== false,
            execute,
          },
        ],
      ];
    }),
  );
}
