import type { KeyboardEvent } from "react";

import { getSequences } from "../../../../app/keyboard/keymap";
import type { KeyboardProfile, KeymapOverrides } from "../../../../app/keyboard/keymap";
import type { Slot } from "./keymapEdits";

interface Actions {
  profile: KeyboardProfile;
  keymap: KeymapOverrides;
  beginEdit: (id: string, slot: Slot) => void;
  save: (id: string, sequences: readonly string[], slot?: Slot) => void;
}

const visible = (element: HTMLElement) => !element.closest("details:not([open]) > :not(summary)");

export function navigate(event: KeyboardEvent<HTMLElement>, actions: Actions) {
  const { profile, keymap, beginEdit, save } = actions;
  const target = event.target as HTMLElement;
  const current = target.closest<HTMLElement>("[data-keymap-nav]");
  const id = target.closest<HTMLElement>("[data-keymap-id]")?.dataset.keymapId;

  if (event.defaultPrevented || !current || target.closest('[role="textbox"], [role="alert"]')) {
    return;
  }

  const move = (element?: HTMLElement) => {
    event.preventDefault();
    element?.focus();
  };
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-keymap-nav]")].filter(
    visible,
  );
  const index = items.indexOf(current);
  const horizontal = event.key === "ArrowRight" || event.key === "ArrowLeft";

  if (event.key === "ArrowDown") return move(items[index + 1]);
  if (event.key === "ArrowUp") return move(items[index - 1]);
  if (event.key === "Home") return move(items[0]);
  if (event.key === "End") return move(items[items.length - 1]);

  if (id && horizontal) {
    const parts = [
      current,
      ...current.querySelectorAll<HTMLElement>("[data-keymap-slot], [data-keymap-tool]"),
    ];

    return move(parts[parts.indexOf(target) + (event.key === "ArrowRight" ? 1 : -1)]);
  }

  if (!id && horizontal) {
    event.preventDefault();
    current.parentElement?.toggleAttribute("open", event.key === "ArrowRight");
  } else if (id && target === current && event.key === "Enter") {
    event.preventDefault();
    beginEdit(id, getSequences(profile, keymap, id).length > 0 ? 0 : "new");
  } else if (id && target.dataset.keymapSequence && /^(Delete|Backspace)$/.test(event.key)) {
    event.preventDefault();
    save(
      id,
      getSequences(profile, keymap, id).filter((value) => value !== target.dataset.keymapSequence),
      Math.max(0, Number(target.dataset.keymapSlot) - 1),
    );
  }
}
