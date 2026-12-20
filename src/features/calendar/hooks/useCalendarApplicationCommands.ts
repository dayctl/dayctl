import { useApplicationCommands } from "../../../app/commands/useApplicationCommands";
import type { CommandId, CommandRegistry } from "../../../app/commands/command.types";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { Preferences } from "../../../app/preferences/preferences";
import { useUpdates } from "../../../app/updates/useUpdates";
import { useApplicationOperationLock } from "../../../shared/useApplicationOperationLock";

const PREFERENCE_COMMANDS: Partial<Record<CommandId, [string, Partial<Preferences>]>> = {
  "appearance.system": ["Use system appearance", { appearance: "system" }],
  "appearance.light": ["Use light appearance", { appearance: "light" }],
  "appearance.dark": ["Use dark appearance", { appearance: "dark" }],
  "keyboard.standard": ["Use Standard keyboard profile", { vimEnabled: false }],
  "keyboard.vim": ["Use Vim keyboard profile", { vimEnabled: true }],
};

const TOGGLE_COMMANDS: Partial<Record<CommandId, [string, "showStatusBar" | "showCursor"]>> = {
  "view.toggleStatusBar": ["Toggle status bar", "showStatusBar"],
  "view.toggleCursor": ["Toggle keyboard cursor", "showCursor"],
};

const SETTINGS_JUMPS: Partial<Record<CommandId, [string, string]>> = {
  "keyboard.customize": ["Customize keyboard shortcuts", '[data-keymap-nav][tabindex="0"]'],
};

export function useCalendarApplicationCommands(
  run: (id: CommandId) => void,
  dismiss: (id: CommandId) => boolean,
) {
  const updates = useUpdates();
  const installationLocked = useApplicationOperationLock();
  const { preferences, update } = usePreferences();

  function toggle(key: "showStatusBar" | "showCursor") {
    update({ [key]: !preferences[key] });
  }

  const commands: CommandRegistry = {
    ...Object.fromEntries(
      Object.entries(SETTINGS_JUMPS).map(([id, [label]]) => [
        id,
        { label, execute: () => undefined },
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(PREFERENCE_COMMANDS).map(([id, [label, patch]]) => [
        id,
        { label, execute: () => update(patch) },
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(TOGGLE_COMMANDS).map(([id, [label, key]]) => [
        id,
        { label, execute: () => toggle(key) },
      ]),
    ),
    "updates.check": {
      label: "Check for updates",
      enabled: !installationLocked,
      execute: () => void updates.check(),
    },
  };

  const dispatch = useApplicationCommands((id) => {
    const preference = PREFERENCE_COMMANDS[id];

    const jump = SETTINGS_JUMPS[id];

    if (jump) {
      run("help.open");
      setTimeout(() => document.querySelector<HTMLElement>(jump[1])?.focus(), 50);
    } else if (preference) {
      update(preference[1]);
    } else if (TOGGLE_COMMANDS[id]) {
      toggle(TOGGLE_COMMANDS[id][1]);
    } else if (id === "updates.check") {
      void updates.check();
    } else if (id === "application.quit") {
      void updates.requestQuit();
    } else {
      run(id);
    }
  }, dismiss);

  return { commands, dispatch };
}
