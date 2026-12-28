import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { isApplePlatform } from "../../../../shared/platform";
import { getBindingToken } from "../../../../app/keyboard/keymapSequences";
import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { shortcutRecording } from "../../../../app/keyboard/recordingState";
import { getKeycaps } from "../../../../app/keyboard/sequenceFormat";
import { Keycaps } from "./Keycaps";

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Fn"]);

interface ShortcutRecorderProps {
  profile: KeyboardProfile;
  label: string;
  onCommit: (sequence: string) => void;
  onCancel: () => void;
}

function heldModifiers(event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">) {
  const apple = isApplePlatform();

  return [
    event.ctrlKey && (apple ? "Ctrl" : "Mod"),
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    event.metaKey && (apple ? "Mod" : "Meta"),
  ].filter(Boolean) as string[];
}

export function ShortcutRecorder({ profile, label, onCommit, onCancel }: ShortcutRecorderProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [held, setHeld] = useState<string[]>([]);
  const [tokens, setTokens] = useState<string[]>([]);
  const [candidate, setCandidate] = useState<string | null>(null);
  const sequence = profile === "vim";

  useEffect(() => {
    shortcutRecording.active = true;
    ref.current?.focus();

    return () => {
      shortcutRecording.active = false;
    };
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    event.stopPropagation();

    if (event.nativeEvent.isComposing) return;

    event.preventDefault();
    setHeld(heldModifiers(event));

    if (MODIFIER_KEYS.has(event.key) || event.repeat) return;

    const token = getBindingToken(event.nativeEvent);

    if (!token) return;

    if (token === "Escape") return onCancel();

    if (!sequence) return setCandidate(token);

    if (token === "Enter" || token === "Mod+Enter")
      return tokens.length > 0 ? onCommit(tokens.join(" ")) : undefined;

    setTokens(token === "Backspace" ? tokens.slice(0, -1) : [...tokens, token]);
  }

  function handleKeyUp(event: KeyboardEvent<HTMLSpanElement>) {
    event.stopPropagation();
    setHeld(heldModifiers(event));

    if (candidate && !sequence) onCommit(candidate);
  }

  const shown = candidate ?? (tokens.length > 0 ? tokens.join(" ") : null);
  const modifiers = held.length > 0 && !shown ? held.join("+") : null;

  return (
    <span
      ref={ref}
      tabIndex={0}
      role="textbox"
      aria-readonly="true"
      aria-label={`Press the new shortcut for ${label}`}
      aria-description={sequence ? "Enter confirms, Escape cancels" : "Escape cancels"}
      data-keyboard-ignore
      className="settings-keymap__recorder"
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={onCancel}
    >
      {shown ? (
        <Keycaps sequence={shown} />
      ) : modifiers ? (
        <span className="settings-keymap__caps">
          {getKeycaps(modifiers)[0]?.map((cap, index) => (
            <kbd key={index}>{cap}</kbd>
          ))}
        </span>
      ) : (
        <span className="settings-keymap__placeholder">
          {sequence ? "Press keys · Enter to confirm" : "Press shortcut"}
        </span>
      )}
    </span>
  );
}
