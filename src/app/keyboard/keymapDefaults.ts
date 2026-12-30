import type { CommandId } from "../commands/command.types";
import { CALENDAR_VIEWS, getViewCommand } from "../../features/calendar/utils/calendarViews";
import { EVENT_EDITOR_BINDINGS } from "../../features/events/keyboard/eventEditorBindings";
import { KEY_BINDINGS } from "./keybindings";
import type { CalendarKeyBinding } from "./keybindings";
import { REGION_BINDINGS } from "./regionBindings";
import { CALENDAR_TASK_BINDINGS, TASK_BINDINGS } from "./taskBindings";

export const SHARED_DEFAULTS: Record<string, readonly string[]> = {
  "settings.open": ["Mod+,"],
  "search.open": ["Mod+Shift+f"],
  "palette.open": ["Mod+k"],
  "calendar.open": ["Mod+1"],
  "tasks.open": ["Mod+2"],
  "task.capture": ["Mod+Shift+n"],
  "scale.increase": ["Mod+=", "Mod++", "Mod+Shift++", "Mod+Shift+="],
  "scale.decrease": ["Mod+-"],
  "scale.reset": ["Mod+0"],
};

export const STANDARD_DEFAULTS: Record<string, readonly string[]> = {
  "calendar.previousDay": ["ArrowLeft"],
  "calendar.nextDay": ["ArrowRight"],
  "calendar.previousSlot": ["ArrowUp"],
  "calendar.nextSlot": ["ArrowDown"],
  "calendar.previousPeriod": ["PageUp"],
  "calendar.nextPeriod": ["PageDown"],
  "calendar.previousMonth": ["Shift+PageUp"],
  "calendar.nextMonth": ["Shift+PageDown"],
  "calendar.firstSlot": ["Home"],
  "calendar.lastSlot": ["End"],
  "calendar.today": ["Mod+t"],
  "calendar.view.day": ["Mod+Alt+1"],
  "calendar.view.week": ["Mod+Alt+2"],
  "calendar.view.month": ["Mod+Alt+3"],
  "event.create": ["Mod+n"],
  "event.open": ["Enter"],
  "event.edit": ["Mod+e"],
  "event.delete": ["Delete", "Backspace"],
  "event.copy": ["Mod+c"],
  "event.paste": ["Mod+v"],
  "event.undo": ["Mod+z"],
  "event.focus": ["Mod+f"],
  "event.next": ["Tab"],
  "event.previous": ["Shift+Tab"],
  "event.escape": ["Escape"],
  "sidebar.toggle": ["Mod+b"],
  "help.open": ["F1", "Mod+/"],
  "commandLine.open": ["Mod+Shift+k"],
  ...SHARED_DEFAULTS,
};

export const META = new Map<string, CalendarKeyBinding>();
export const VIM_DEFAULTS: Record<string, string[]> = {};

for (const binding of KEY_BINDINGS) {
  const known = META.get(binding.command);

  META.set(binding.command, known ?? binding);
  (VIM_DEFAULTS[binding.command] ??= []).push(binding.keys.join(" "));
}

for (const [command, sequences] of Object.entries(SHARED_DEFAULTS)) {
  VIM_DEFAULTS[command] = [...sequences];
}

VIM_DEFAULTS["search.open"].push("/");

const SHARED_META: Record<string, [string, string]> = {
  "settings.open": ["Application", "Open settings"],
  "search.open": ["Application", "Search events and tasks"],
  "palette.open": ["Application", "Command palette"],
  "calendar.open": ["Application", "Open calendar"],
  "tasks.open": ["Application", "Open tasks"],
  "task.capture": ["Application", "New task in Inbox"],
  "scale.increase": ["Application", "Increase interface scale"],
  "scale.decrease": ["Application", "Decrease interface scale"],
  "scale.reset": ["Application", "Reset interface scale"],
};

for (const [command, [group, description]] of Object.entries(SHARED_META)) {
  META.set(command, {
    keys: [],
    modes: ["normal"],
    command: command as CommandId,
    group,
    description,
  });
}

for (const { value, label } of CALENDAR_VIEWS) {
  const command = getViewCommand(value);

  META.set(command, { ...META.get(command)!, description: `${label} view` });
}

for (const binding of EVENT_EDITOR_BINDINGS) {
  META.set(
    binding.command,
    META.get(binding.command) ?? (binding as unknown as CalendarKeyBinding),
  );
  (VIM_DEFAULTS[binding.command] ??= []).push(binding.keys.join(" "));
}

for (const { standard, ...binding } of [
  ...TASK_BINDINGS,
  ...CALENDAR_TASK_BINDINGS,
  ...REGION_BINDINGS,
]) {
  META.set(binding.command, binding);
  VIM_DEFAULTS[binding.command] = binding.keys.length > 0 ? [binding.keys.join(" ")] : [];
  STANDARD_DEFAULTS[binding.command] = standard;
}
