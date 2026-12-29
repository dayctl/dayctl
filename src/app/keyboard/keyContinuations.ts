import { formatKeyLabel } from "./keybindings";
import type { KeyBinding, KeyboardMode } from "./keyboardEngine";

interface KeyContinuation {
  keys: string;
  description: string;
}

export function getKeyContinuations(
  bindings: readonly KeyBinding[],
  pending: readonly string[],
  mode: KeyboardMode,
): readonly KeyContinuation[] {
  if (pending.length === 0) return [];

  const found = new Map<string, string>();
  for (const { keys, modes, description } of bindings) {
    if (!modes.includes(mode) || keys.length <= pending.length) continue;
    if (!pending.every((key, index) => key === keys[index])) continue;

    const label = formatKeyLabel(keys.slice(pending.length));
    if (!found.has(label)) found.set(label, description);
  }

  return [...found].map(([keys, description]) => ({ keys, description }));
}
