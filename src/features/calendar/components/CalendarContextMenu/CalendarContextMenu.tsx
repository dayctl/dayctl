import { useRef } from "react";
import type { KeyboardEvent } from "react";
import {
  CalendarPlus,
  CircleCheck,
  ClipboardPaste,
  Copy,
  Maximize2,
  MoveVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { getBindingLabel } from "../../../../app/keyboard/keybindings";
import type { CalendarKeyBinding } from "../../../../app/keyboard/keybindings";
import { useKeymap } from "../../../../app/keyboard/useKeymap";
import {
  getKeyToken,
  INITIAL_KEY_STATE,
  resolveKey,
} from "../../../../app/keyboard/keyboardEngine";
import type { KeyBinding, KeyEngineState } from "../../../../app/keyboard/keyboardEngine";
import { ContextMenu } from "../../../../design-system/components";
import type { ContextMenuItem } from "../../../../design-system/components";
import type { CalendarEvent } from "../../../events/event.types";
import type { useCalendarCommands } from "../../hooks/useCalendarCommands";
import type { useCalendarNavigation } from "../../hooks/useCalendarNavigation";
import type { useCalendarTouch } from "../../hooks/useCalendarTouch";
import type { TargetCommandId } from "../../utils/calendarTargetCommands";

const ACTIONS: Record<TargetCommandId, { label: string; icon: LucideIcon }> = {
  "event.open": { label: "Open event", icon: Maximize2 },
  "event.edit": { label: "Edit event", icon: Pencil },
  "event.copy": { label: "Copy event", icon: Copy },
  "event.delete": { label: "Delete event", icon: Trash2 },
  "task.toggle": { label: "Complete task", icon: CircleCheck },
  "task.delete": { label: "Delete task", icon: Trash2 },
  "task.plan": { label: "Place with the cursor", icon: CalendarPlus },
  "event.create": { label: "New event", icon: Plus },
  "task.place": { label: "Place a task", icon: CalendarPlus },
  "event.paste": { label: "Paste event", icon: ClipboardPaste },
};

function getTaskLabel(id: TargetCommandId, { task, allDay }: CalendarEvent): string {
  if (id === "event.open") return "Open task";
  if (id === "event.delete") return allDay ? "Remove due date" : "Remove time block";
  if (id === "task.toggle" && task?.completed) return "Reopen task";

  return ACTIONS[id].label;
}

function getMenuBindings(bindings: readonly CalendarKeyBinding[], ids: readonly TargetCommandId[]) {
  return bindings.filter(
    (binding): binding is KeyBinding<TargetCommandId> =>
      ids.some((id) => id === binding.command) &&
      binding.modes.includes("normal") &&
      binding.keys.length > 0 &&
      binding.keys.every((key) => key.length === 1 && key !== " "),
  );
}

interface CalendarContextMenuProps {
  keyboard: ReturnType<typeof useCalendarCommands>;
  touch: ReturnType<typeof useCalendarTouch>;
  events: readonly CalendarEvent[];
  view: ReturnType<typeof useCalendarNavigation>["view"];
}

export function CalendarContextMenu({ keyboard, touch, events, view }: CalendarContextMenuProps) {
  const { calendar } = useKeymap();
  const { menu, close } = touch.contextMenu;

  const sequence = useRef<{
    menuId: number;
    state: KeyEngineState;
  } | null>(null);

  if (!menu) return null;

  const { id: menuId, target, input, open } = menu;
  const actions = keyboard.getTargetActions(target) ?? {};
  const ids = Object.keys(actions) as TargetCommandId[];
  const shortcutsEnabled = input !== "touch";
  const bindings = shortcutsEnabled ? getMenuBindings(calendar, ids) : [];

  function runAction(id: TargetCommandId) {
    if (!open || !actions[id]) return;

    close();
    keyboard.runTarget(target, id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      !open ||
      !shortcutsEnabled ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      sequence.current = null;
      return;
    }

    const token = getKeyToken(event.nativeEvent);

    if (!token || token.length !== 1 || token === " ") {
      sequence.current = null;
      return;
    }

    const state = sequence.current?.menuId === menuId ? sequence.current.state : INITIAL_KEY_STATE;

    const result = resolveKey(bindings, state, {
      token,
      mode: "normal",
      repeat: event.repeat,
      now: event.timeStamp,
    });

    sequence.current = {
      menuId,
      state: result.state,
    };

    if (result.outcome.type === "ignore") return;

    event.preventDefault();
    event.stopPropagation();

    if (result.outcome.type === "run") {
      runAction(result.outcome.binding.command);
    }
  }

  const item = target.kind === "event" && events.find(({ id }) => id === target.eventId);
  const items: ContextMenuItem[] = ids.map((id) => {
    const binding = (input === "touch" ? [] : calendar).find((item) => item.command === id);

    return {
      id,
      ...ACTIONS[id],
      ...(item && item.task && { label: getTaskLabel(id, item) }),
      shortcut: binding ? getBindingLabel(binding) : undefined,
      disabled: !actions[id],
      destructive: id === (item && item.task ? "task.delete" : "event.delete"),
      separatorBefore: id === "event.delete",
      onSelect: () => runAction(id),
    };
  });

  if (input === "touch" && target.kind === "event" && view !== "month") {
    const event = events.find((item) => item.id === target.eventId);

    if (event && !event.allDay && !event.readOnly && actions["event.edit"]) {
      items.splice(-1, 0, {
        id: "resize",
        label: "Resize",
        icon: MoveVertical,
        onSelect: () => {
          close();
          touch.resize(event.id);
        },
      });
    }
  }

  return (
    <ContextMenu
      key={menuId}
      open={open}
      position={menu.position}
      label={target.kind === "event" ? "Event actions" : "Calendar actions"}
      items={items}
      focusFirst={input === "keyboard"}
      returnFocus={menu.returnFocus}
      onKeyDownCapture={handleKeyDown}
      onClose={close}
    />
  );
}
