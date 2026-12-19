import { Button, isPrimaryActionChord } from "../../../../design-system/components";
import {
  formatSequence,
  getCommandMeta,
  getDefaultSequences,
} from "../../../../app/keyboard/keymap";
import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { Keycaps } from "./Keycaps";
import { ShortcutRecorder } from "./ShortcutRecorder";
import type { Conflict, Slot } from "./keymapEdits";

interface SettingsKeymapRowProps {
  id: string;
  profile: KeyboardProfile;
  sequences: readonly string[];
  custom: boolean;
  tabIndex: number;
  editing: Slot | null;
  pending: Conflict | null;
  onEdit: (slot: Slot) => void;
  onCommit: (slot: Slot, sequence: string) => void;
  onFinish: (slot: Slot) => void;
  onSave: (sequences: readonly string[], slot?: Slot) => void;
  onReplace: (conflict: Conflict) => void;
}

export function SettingsKeymapRow({
  id,
  profile,
  sequences,
  custom,
  tabIndex,
  editing,
  pending,
  onEdit,
  onCommit,
  onFinish,
  onSave,
  onReplace,
}: SettingsKeymapRowProps) {
  const meta = getCommandMeta(id)!;
  const recorder = (slot: Slot) => (
    <ShortcutRecorder
      key="recorder"
      profile={profile}
      label={meta.description}
      onCommit={(sequence) => onCommit(slot, sequence)}
      onCancel={() => onFinish(slot)}
    />
  );

  return (
    <li
      className="settings-keymap__row"
      data-keymap-id={id}
      data-keymap-nav={id}
      tabIndex={tabIndex}
      aria-label={`${meta.description}: ${sequences.map((sequence) => formatSequence(sequence)).join(", ") || "Unassigned"}`}
      aria-description="Enter edits the shortcut. Right arrow selects individual shortcuts."
    >
      <span className="settings-keymap__label">
        {meta.description}
        {custom && <span role="img" aria-label="Customized" className="settings-keymap__dot" />}
      </span>

      <span className="settings-keymap__bindings">
        {sequences.map((sequence, index) =>
          editing === index ? (
            recorder(index)
          ) : (
            <span key={sequence} className="settings-keymap__binding">
              <button
                type="button"
                className="settings-keymap__chip"
                tabIndex={-1}
                data-keymap-slot={index}
                data-keymap-sequence={sequence}
                aria-label={`${formatSequence(sequence)}, shortcut for ${meta.description}`}
                aria-description="Enter changes it, Delete removes it"
                onClick={() => onEdit(index)}
              >
                <Keycaps sequence={sequence} />
              </button>
              <button
                type="button"
                className="settings-keymap__action settings-keymap__action--remove"
                tabIndex={-1}
                data-keymap-tool
                aria-label={`Remove ${formatSequence(sequence)} from ${meta.description}`}
                onClick={() =>
                  onSave(
                    sequences.filter((value) => value !== sequence),
                    Math.max(0, index - 1),
                  )
                }
              >
                ×
              </button>
            </span>
          ),
        )}

        {editing === "new"
          ? recorder("new")
          : sequences.length === 0 && (
              <button
                type="button"
                className="settings-keymap__chip settings-keymap__chip--empty"
                tabIndex={-1}
                data-keymap-slot="new"
                aria-label={`Assign a shortcut to ${meta.description}`}
                onClick={() => onEdit("new")}
              >
                Unassigned
              </button>
            )}
      </span>

      <span className="settings-keymap__tools">
        {sequences.length > 0 && editing !== "new" && (
          <button
            type="button"
            className="settings-keymap__action"
            tabIndex={-1}
            data-keymap-tool
            data-keymap-slot="new"
            aria-label={`Add shortcut for ${meta.description}`}
            onClick={() => onEdit("new")}
          >
            +
          </button>
        )}

        {custom && (
          <button
            type="button"
            className="settings-keymap__action"
            tabIndex={-1}
            data-keymap-tool
            aria-label={`Reset ${meta.description}`}
            onClick={() => onSave(getDefaultSequences(profile, id))}
          >
            ↺
          </button>
        )}
      </span>

      {pending && (
        <div
          role="alert"
          className="settings-keymap__conflict"
          onKeyDown={(event) => {
            if (isPrimaryActionChord({ ...event, isComposing: event.nativeEvent.isComposing })) {
              event.preventDefault();
              event.stopPropagation();
              if (!event.repeat && event.target instanceof HTMLButtonElement) event.target.click();
              return;
            }
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            onFinish(pending.slot);
          }}
        >
          <span>
            {formatSequence(pending.sequence)}{" "}
            {pending.commands.length === 0
              ? "is reserved and cannot be assigned."
              : `is assigned to ${pending.commands.map((other) => getCommandMeta(other)?.description).join(", ")}.`}
          </span>

          <span className="settings-keymap__actions">
            <Button size="compact" autoFocus onClick={() => onEdit(pending.slot)}>
              Use another shortcut
            </Button>
            {pending.commands.length > 0 && (
              <Button size="compact" variant="accent" onClick={() => onReplace(pending)}>
                Replace
              </Button>
            )}
            <Button size="compact" variant="quiet" onClick={() => onFinish(pending.slot)}>
              Cancel
            </Button>
          </span>
        </div>
      )}
    </li>
  );
}
