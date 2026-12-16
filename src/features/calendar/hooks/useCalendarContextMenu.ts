import { useEffect, useState } from "react";

import { isApplePlatform } from "../../../app/keyboard/applicationShortcuts";
import { useStableCallback } from "../../../shared/useStableCallback";
import { resolveCommandTarget } from "../utils/calendarCommandTarget";
import type { CalendarCommandTarget } from "../utils/calendarCommandTarget";
import type { useCalendarCommands } from "./useCalendarCommands";
import type { useCalendarNavigation } from "./useCalendarNavigation";

type ContextMenuInput = "pointer" | "touch" | "keyboard";

export interface CalendarContextMenuState {
  id: number;
  open: boolean;
  target: CalendarCommandTarget;
  position: { x: number; y: number };
  input: ContextMenuInput;
  returnFocus: HTMLElement | null;
  availability: string;
}

interface UseCalendarContextMenuOptions {
  keyboard: Pick<ReturnType<typeof useCalendarCommands>, "getTargetActions">;
  navigation: Pick<ReturnType<typeof useCalendarNavigation>, "view" | "anchorDate">;
}

export function useCalendarContextMenu({ keyboard, navigation }: UseCalendarContextMenuOptions) {
  const { getTargetActions } = keyboard;
  const scope = `${navigation.view} ${navigation.anchorDate.getTime()}`;
  const [menu, setMenu] = useState<CalendarContextMenuState | null>(null);
  const describe = (target: CalendarCommandTarget) =>
    JSON.stringify([scope, getTargetActions(target)]);

  if (menu?.open && menu.availability !== describe(menu.target)) {
    setMenu({ ...menu, open: false });
  }

  const open = useStableCallback(
    (element: Element, x: number, y: number, input: ContextMenuInput) => {
      const target = resolveCommandTarget(element, x, y);

      if (!target || !getTargetActions(target)) return;

      const active = document.activeElement;

      setMenu((current) => ({
        id: (current?.id ?? 0) + 1,
        open: true,
        target,
        position: { x, y },
        input,
        returnFocus: active instanceof HTMLElement ? active : null,
        availability: describe(target),
      }));
    },
  );
  const close = useStableCallback(() =>
    setMenu((current) => current && { ...current, open: false }),
  );
  const isOpen = Boolean(menu?.open);

  useEffect(() => {
    function handleContextMenu(event: MouseEvent) {
      const element = event.target;

      if (event.defaultPrevented || !(element instanceof Element)) return;

      if (!resolveCommandTarget(element, event.clientX, event.clientY)) {
        if (isOpen && element === document.documentElement) event.preventDefault();
        return;
      }

      event.preventDefault();
      open(element, event.clientX, event.clientY, "pointer");
    }

    function handleKeyDown(event: KeyboardEvent) {
      const element = event.target;
      const invoked = event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");

      if (event.defaultPrevented || !invoked || !(element instanceof Element)) return;

      const bounds = element.getBoundingClientRect();
      const x = bounds.left + Math.min(bounds.width / 2, 12);
      const y = bounds.top + Math.min(bounds.height, 24);

      if (!resolveCommandTarget(element, x, y)) return;

      event.preventDefault();
      open(element, x, y, "keyboard");
    }

    function handleClick(event: MouseEvent) {
      if (!event.ctrlKey || !isApplePlatform() || !(event.target instanceof Element)) return;
      if (!resolveCommandTarget(event.target, event.clientX, event.clientY)) return;

      event.preventDefault();
      event.stopPropagation();
    }

    document.addEventListener("click", handleClick, true);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("click", handleClick, true);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, open]);

  return { menu, open, close };
}
