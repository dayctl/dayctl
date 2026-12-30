import { useMemo } from "react";

import type { EventEditorCommandId } from "../../features/events/keyboard/eventEditorBindings";
import { tauriInterfaceScale } from "../../platform/tauri/interfaceScale";
import { usePreferences } from "../preferences/PreferencesProvider";
import { resolveCommandKeyboard } from "./commandBindings";
import { getBindingLabel } from "./keybindings";
import { buildBindings, clashes, getKeymapContext, yieldsToUser } from "./keymap";
import type { KeymapContext } from "./keymap";
import type { KeyboardProfile } from "./keymap";
import type { KeyBinding } from "./keyboardEngine";

export function useKeymap() {
  const { vimEnabled, keymap, commandAliases, keybindings, shortcutHints } =
    usePreferences().preferences;
  const profile: KeyboardProfile = vimEnabled ? "vim" : "standard";

  return useMemo(() => {
    const { aliases, bindings: custom } = resolveCommandKeyboard({
      commandAliases,
      keybindings,
      keymap,
      vimEnabled,
    });
    const customKeys = custom.map(({ keys }) => keys);
    const builtIn = buildBindings(profile, keymap).filter(
      ({ command, keys }) => !yieldsToUser(command) || !clashes(keys, customKeys),
    );
    const inContext = (...contexts: KeymapContext[]) =>
      builtIn.filter(({ command }) => contexts.includes(getKeymapContext(command)));
    const bindings = [...builtIn, ...custom];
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
      calendar: [...custom, ...inContext("calendar", "shared")],
      tasks: [...custom, ...inContext("tasks", "shared")],
      application: inContext("app").filter(
        ({ command }) => tauriInterfaceScale.supported() || !command.startsWith("scale."),
      ),
      editor: inContext("editor") as unknown as readonly KeyBinding<EventEditorCommandId>[],
    };
  }, [profile, vimEnabled, keymap, commandAliases, keybindings, shortcutHints]);
}
