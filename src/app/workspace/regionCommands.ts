import { flushSync } from "react-dom";

import type { CommandId, CommandRegistry } from "../commands/command.types";
import { focusRegion } from "../keyboard/regions";
import { SECTION_COMMANDS } from "../keyboard/regionBindings";
import { WORKSPACE_SECTIONS } from "../preferences/sidebarSections";
import type { WorkspaceShell } from "./useWorkspaceShell";
import type { WorkspaceId } from "./workspace.types";

export function createRegionCommands(
  { active, compact, sidebar }: WorkspaceShell,
  order: readonly WorkspaceId[],
  available: boolean,
  open: (workspace: WorkspaceId) => void,
): CommandRegistry {
  const sections = WORKSPACE_SECTIONS[active].all.map(({ id }): [CommandId, object] => [
    SECTION_COMMANDS[id],
    {
      enabled: available && !compact,
      execute: () => {
        flushSync(() => sidebar.openPanel("workspace"));
        focusRegion(id);
      },
    },
  ]);

  return {
    ...(Object.fromEntries(sections) as CommandRegistry),
    "workspace.next": {
      enabled: available,
      execute: () => open(order[(order.indexOf(active) + 1) % order.length]),
    },
  };
}
