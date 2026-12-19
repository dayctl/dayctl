import { useMemo } from "react";

import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { COUNT_NOTE, getShortcutModeLabel } from "../../../../app/keyboard/shortcutReference";
import { getFixedShortcutGroups } from "../../search/fixedShortcutGroups";
import { getShortcutSearchId } from "../../search/settingsSearch";
import "./SettingsKeyboardShortcuts.css";

export function SettingsKeyboardShortcuts({ profile }: { profile: KeyboardProfile }) {
  const groups = useMemo(() => getFixedShortcutGroups(profile), [profile]);

  return (
    <section aria-label="Other shortcuts">
      <details className="settings-shortcuts">
        <summary className="settings-section__heading settings-shortcuts__summary">
          Other shortcuts
        </summary>

        {groups.map((group) => (
          <section key={`${group.context}:${group.name}`} className="settings-shortcuts__group">
            <h5 className="settings-shortcuts__heading">{group.name}</h5>

            <dl className="settings-shortcuts__list">
              {group.rows.map((row) => {
                const id = getShortcutSearchId(group, row);
                const commandOnly = row.modes.every((mode) => mode === "command");
                const modeLabel = commandOnly ? null : getShortcutModeLabel(row.modes);

                return (
                  <div
                    key={id}
                    id={id}
                    className="settings-shortcuts__row"
                    role="group"
                    data-command={commandOnly || undefined}
                    aria-label={`${row.description}: ${row.keys}`}
                  >
                    <dt className="settings-shortcuts__description">
                      {row.description}
                      {modeLabel && <span className="settings-shortcuts__mode">{modeLabel}</span>}
                    </dt>

                    <dd className="settings-shortcuts__binding">
                      <kbd className="settings-shortcuts__key">{row.keys}</kbd>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}

        {profile === "vim" && <p className="settings-shortcuts__note">{COUNT_NOTE}</p>}
      </details>
    </section>
  );
}
