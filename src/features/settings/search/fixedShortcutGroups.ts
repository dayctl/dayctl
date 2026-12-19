import type { KeyboardProfile } from "../../../app/keyboard/keymap";
import { getShortcutGroups } from "../../../app/keyboard/shortcutReference";
import type { ShortcutReferenceGroup } from "../../../app/keyboard/shortcutReference";

export function getFixedShortcutGroups(profile: KeyboardProfile): ShortcutReferenceGroup[] {
  return getShortcutGroups()
    .map((group) => ({
      ...group,
      rows: group.rows.filter(
        (row) =>
          !row.command && (profile === "vim" || row.modes.some((mode) => mode !== "command")),
      ),
    }))
    .filter((group) => group.rows.length > 0);
}
