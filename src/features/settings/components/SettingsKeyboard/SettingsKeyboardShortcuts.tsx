import {
  COUNT_NOTE,
  getShortcutGroups,
  getShortcutModeLabel,
} from "../../../../app/keyboard/shortcutReference";
import { getShortcutSearchId } from "../../search/settingsSearch";
import "./SettingsKeyboardShortcuts.css";

const GROUPS = getShortcutGroups();

export function SettingsKeyboardShortcuts() {
  return (
    <div className="settings-shortcuts">
      {GROUPS.map((group) => (
        <section key={`${group.context}:${group.name}`} className="settings-shortcuts__group">
          <h5 className="settings-shortcuts__heading">{group.name}</h5>

          <dl className="settings-shortcuts__list">
            {group.rows.map((row) => {
              const id = getShortcutSearchId(group, row);
              const commandOnly = row.modes.length === 1 && row.modes[0] === "command";

              const modeLabel = getShortcutModeLabel(row.modes);

              return (
                <div
                  key={id}
                  id={id}
                  className="settings-shortcuts__row"
                  role="group"
                  aria-label={`${row.description}: ${row.keys}`}
                  data-command={commandOnly || undefined}
                >
                  <dt className="settings-shortcuts__description">
                    {row.description}

                    {!commandOnly && modeLabel && (
                      <span className="settings-shortcuts__mode">{modeLabel}</span>
                    )}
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

      <p className="settings-shortcuts__note">{COUNT_NOTE}</p>
    </div>
  );
}
