import { resolveArgument } from "../../../app/commands/commandArguments";
import { getCommandDefinition } from "../../../app/commands/commandCatalog";
import type {
  CommandId,
  CommandOutput,
  CommandRegistry,
} from "../../../app/commands/command.types";
import type { CalendarKeyBinding } from "../../../app/keyboard/keybindings";
import { useKeymap } from "../../../app/keyboard/useKeymap";
import { useKeyboard } from "../../../app/keyboard/useKeyboard";
import type { KeyboardMode } from "../../../app/keyboard/keyboardEngine";
import type { SearchRequest } from "../../../app/search/components/SearchDialog/searchDialog.types";
import type { useCalendarEventHints } from "./useCalendarEventHints";

export type RunCommand = (id: CommandId, count?: number, argument?: string) => void;

interface CalendarCommandDispatchOptions {
  calendarCommands: CommandRegistry;
  applicationCommands: CommandRegistry;
  editing: boolean;
  manipulating: boolean;
  installationLocked: boolean;
  searchOpen: boolean;
  isResizing: () => boolean;
  mode: KeyboardMode;
  eventHints: ReturnType<typeof useCalendarEventHints>;
  onOpenSearch: (request: SearchRequest) => void;
  showOutput: (output: CommandOutput) => void;
}

export function useCalendarCommandDispatch({
  calendarCommands,
  applicationCommands,
  editing,
  manipulating,
  installationLocked,
  searchOpen,
  isResizing,
  mode,
  eventHints,
  onOpenSearch,
  showOutput,
}: CalendarCommandDispatchOptions) {
  const keymap = useKeymap();
  const commands: CommandRegistry = { ...calendarCommands, ...applicationCommands };
  const { pending } = useKeyboard({
    commands,
    bindings: keymap.calendar,
    scoped: keymap.profile === "standard",
    enabled: !editing && !manipulating && !installationLocked && !searchOpen,
    mode,
    isBlocked: isResizing,
    interceptKeyDown: eventHints.handleKeyDown,
    onCustomBinding: runBinding,
  });

  function run(...[id, count, argument]: Parameters<RunCommand>) {
    if (!applicationCommands[id] && (installationLocked || isResizing())) return;

    if (eventHints.active) {
      eventHints.cancel();
      if (id === "event.escape") return;
    }

    const command = commands[id];
    const parameter = getCommandDefinition(id).argument;

    if (!command || command.enabled === false) return;
    if (parameter && !parameter.optional && argument === undefined) {
      return onOpenSearch({ mode: "palette", command: id });
    }

    command.execute(count, argument);
  }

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

  return { commands, keymap, pending, run };
}
