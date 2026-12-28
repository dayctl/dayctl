import { useEffect, useMemo, useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { findConflicts, getSequences } from "../../../../app/keyboard/keymap";
import { isValidSequence } from "../../../../app/keyboard/keymapSequences";
import { RESERVED_SEQUENCES } from "../../../../app/keyboard/keymapSequences";
import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { SettingsSection } from "../SettingsSection";
import { SettingsKeymapReset } from "./SettingsKeymapReset";
import {
  groupCommands,
  KEYMAP_TARGET_EVENT,
  replaceConflict,
  withSequence,
  withSequences,
} from "./keymapEdits";
import type { Conflict, Edit, KeymapFilter, Slot } from "./keymapEdits";
import { focusSlot } from "./keymapFocus";
import { navigate } from "./keymapNavigation";
import { SettingsKeymapTools } from "./SettingsKeymapTools";
import { SettingsKeymapRow } from "./SettingsKeymapRow";
import "./SettingsKeymap.css";
import "./SettingsKeymapBindings.css";

const EMPTY_MESSAGES: Record<KeymapFilter, string> = {
  all: "No shortcuts.",
  customized: "No customized shortcuts.",
  unassigned: "All shortcuts are assigned.",
  conflicting: "No conflicting shortcuts.",
};

export function SettingsKeymap({ profile }: { profile: KeyboardProfile }) {
  const { preferences, update } = usePreferences();
  const { keymap } = preferences;

  const [filter, setFilter] = useState<KeymapFilter>("all");
  const [edit, setEdit] = useState<Edit | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [resetting, setResetting] = useState(false);
  const [stop, setStop] = useState("");

  const groups = useMemo(() => groupCommands(profile, keymap, filter), [profile, keymap, filter]);
  const keys = groups.flatMap(([group, ids]) => [`group:${group}`, ...ids]);
  const active = keys.includes(stop) ? stop : keys[0];
  const customized = Object.keys(keymap[profile] ?? {}).length > 0;

  function save(id: string, sequences: readonly string[], slot: Slot = 0) {
    update({ keymap: withSequences(keymap, profile, id, sequences) });
    focusSlot(id, slot);
  }

  function finish(id: string, slot: Slot) {
    setEdit(null);
    setConflict(null);
    focusSlot(id, slot);
  }

  function commit({ id, slot }: Edit, sequence: string) {
    const current = getSequences(profile, keymap, id);

    setEdit(null);

    if (!isValidSequence(sequence, profile) || current.includes(sequence)) {
      return focusSlot(id, slot);
    }

    const reserved = RESERVED_SEQUENCES.has(sequence);
    const commands = reserved ? [] : findConflicts(profile, keymap, id, sequence);

    if (reserved || commands.length > 0) {
      return setConflict({ id, slot, sequence, commands });
    }

    update({ keymap: withSequence(keymap, profile, id, slot, sequence) });
    focusSlot(id, slot === "new" ? current.length : slot);
  }

  function replace(pending: Conflict) {
    const current = getSequences(profile, keymap, pending.id);

    update({ keymap: replaceConflict(keymap, profile, pending) });
    finish(pending.id, pending.slot === "new" ? current.length : pending.slot);
  }

  function changeFilter(next: KeymapFilter) {
    setFilter(next);
    setEdit(null);
    setConflict(null);
  }

  function resetProfile() {
    setEdit(null);
    setConflict(null);
    update({ keymap: { ...keymap, [profile]: {} } });
  }

  function beginEdit(id: string, slot: Slot) {
    setConflict(null);
    setEdit({ id, slot });
  }

  useEffect(() => {
    function open(event: Event) {
      const { command } = (event as CustomEvent<{ command: string }>).detail;

      setFilter("all");
      setEdit(null);
      setConflict(null);
      focusSlot(command, 0);
    }

    window.addEventListener(KEYMAP_TARGET_EVENT, open);

    return () => window.removeEventListener(KEYMAP_TARGET_EVENT, open);
  }, []);

  return (
    <SettingsSection
      title="Keybindings"
      action={
        <SettingsKeymapTools
          filter={filter}
          profile={profile}
          customized={customized}
          onFilterChange={changeFilter}
          onReset={() => setResetting(true)}
        />
      }
    >
      <div
        className="settings-keymap"
        onKeyDown={(event) => navigate(event, { profile, keymap, beginEdit, save })}
        onFocus={(event) => {
          const key = (event.target as HTMLElement).closest<HTMLElement>("[data-keymap-nav]");
          if (key?.dataset.keymapNav) setStop(key.dataset.keymapNav);
        }}
      >
        <div className="settings-keymap__columns" aria-hidden="true">
          <span>Action</span>
          <span>Binding</span>
        </div>

        {groups.map(([group, ids]) => (
          <details key={group} className="settings-keymap__group" open>
            <summary
              className="settings-keymap__heading"
              data-keymap-nav={`group:${group}`}
              tabIndex={active === `group:${group}` ? 0 : -1}
            >
              {group}
            </summary>

            <ul className="settings-keymap__list" aria-label={group}>
              {ids.map((id) => (
                <SettingsKeymapRow
                  key={id}
                  id={id}
                  profile={profile}
                  sequences={getSequences(profile, keymap, id)}
                  custom={keymap[profile]?.[id] !== undefined}
                  tabIndex={active === id ? 0 : -1}
                  editing={edit?.id === id ? edit.slot : null}
                  pending={conflict?.id === id ? conflict : null}
                  onEdit={(slot) => beginEdit(id, slot)}
                  onCommit={(slot, sequence) => commit({ id, slot }, sequence)}
                  onFinish={(slot) => finish(id, slot)}
                  onSave={(sequences, slot) => save(id, sequences, slot)}
                  onReplace={replace}
                />
              ))}
            </ul>
          </details>
        ))}

        {groups.length === 0 && (
          <p role="status" className="settings-keymap__empty">
            {EMPTY_MESSAGES[filter]}
          </p>
        )}
      </div>

      <SettingsKeymapReset
        profile={profile}
        open={resetting}
        onOpenChange={setResetting}
        onReset={resetProfile}
      />
    </SettingsSection>
  );
}
