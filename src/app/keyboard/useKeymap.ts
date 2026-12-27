import { useMemo } from "react";

import type { EventEditorCommandId } from "../../features/events/keyboard/eventEditorBindings";
import { usePreferences } from "../preferences/PreferencesProvider";
import { resolveCommandKeyboard } from "./commandBindings";
import { getBindingLabel } from "./keybindings";
import { APPLICATION_COMMANDS, buildBindings } from "./keymap";
import type { KeyboardProfile } from "./keymap";
import type { KeyBinding } from "./keyboardEngine";

export function useKeymap() {
  const { vimEnabled, keymap, commandAliases, keybindings, shortcutHints } =
    usePreferences().preferences;
  const profile: KeyboardProfile = vimEnabled ? "vim" : "standard";

  return useMemo(() => {
    const builtIn = buildBindings(profile, keymap);
    const { aliases, bindings: custom } = resolveCommandKeyboard({
      commandAliases,
      keybindings,
      keymap,
      vimEnabled,
    });
    const bindings = [...builtIn, ...custom];
    const isEditor = (command: string) => command.startsWith("editor.");
    const shortcuts: Record<string, string> = {};

    for (const binding of bindings) {
      if (!binding.argument) shortcuts[binding.command] ??= getBindingLabel(binding);
    }

    return {
      profile,
      aliases,
      custom,
      bindings,
      shortcuts,
      hint: (command: string) => (shortcutHints ? shortcuts[command] : undefined),
      calendar: [
        ...custom,
        ...builtIn.filter(
          ({ command }) => !APPLICATION_COMMANDS.has(command) && !isEditor(command),
        ),
      ],
      application: builtIn.filter(({ command }) => APPLICATION_COMMANDS.has(command)),
      editor: builtIn.filter(({ command }) =>
        isEditor(command),
      ) as unknown as readonly KeyBinding<EventEditorCommandId>[],
    };
  }, [profile, vimEnabled, keymap, commandAliases, keybindings, shortcutHints]);
}
