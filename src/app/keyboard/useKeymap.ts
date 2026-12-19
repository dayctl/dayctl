import { useMemo } from "react";

import type { EventEditorCommandId } from "../../features/events/keyboard/eventEditorBindings";
import { getBindingLabel } from "./keybindings";
import { usePreferences } from "../preferences/PreferencesProvider";
import { APPLICATION_COMMANDS, buildBindings } from "./keymap";
import type { KeyboardProfile } from "./keymap";
import type { KeyBinding } from "./keyboardEngine";

export function useKeymap() {
  const { vimEnabled, keymap, shortcutHints } = usePreferences().preferences;
  const profile: KeyboardProfile = vimEnabled ? "vim" : "standard";

  return useMemo(() => {
    const bindings = buildBindings(profile, keymap);
    const isEditor = (command: string) => command.startsWith("editor.");

    const hint = (command: string) => {
      const binding = shortcutHints ? bindings.find((item) => item.command === command) : undefined;

      return binding ? getBindingLabel(binding) : undefined;
    };

    return {
      profile,
      hint,
      bindings,
      calendar: bindings.filter(
        ({ command }) => !APPLICATION_COMMANDS.has(command) && !isEditor(command),
      ),
      application: bindings.filter(({ command }) => APPLICATION_COMMANDS.has(command)),
      editor: bindings.filter(({ command }) =>
        isEditor(command),
      ) as unknown as readonly KeyBinding<EventEditorCommandId>[],
    };
  }, [profile, keymap, shortcutHints]);
}
