import type { Slot } from "./keymapEdits";

export function focusSlot(id: string, slot: Slot) {
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>(`[data-keymap-id="${CSS.escape(id)}"]`);

    row?.closest("details")?.setAttribute("open", "");

    const target =
      row?.querySelector<HTMLElement>(`[data-keymap-slot="${slot}"]`) ??
      row?.querySelector<HTMLElement>("[data-keymap-slot]") ??
      row;

    target?.focus();
  });
}
