import type { SidebarSectionId } from "../preferences/sidebarSections";
import type { RegionCommandId } from "../commands/regionCommand.types";
import type { KeyBinding } from "./keyboardEngine";

interface RegionBinding extends KeyBinding<RegionCommandId> {
  standard: readonly string[];
}

function go(command: RegionCommandId, vim: string, description: string): RegionBinding {
  return {
    keys: vim.split(" "),
    standard: [],
    modes: ["normal"],
    command,
    group: "Regions",
    description,
  };
}

export const REGION_BINDINGS: readonly RegionBinding[] = [
  go("workspace.next", "g w", "Next workspace"),
  go("tasks.region.views", "g v", "Views"),
  go("tasks.region.lists", "g l", "Lists"),
  go("tasks.region.tags", "g #", "Tags"),
  go("tasks.region.details", "g d", "Task details"),
  go("calendar.region.miniCalendar", "g m", "Small calendar"),
  go("calendar.region.timeline", "g l", "Timeline"),
  go("calendar.region.calendars", "g c", "Calendars"),
];

export const SECTION_COMMANDS: Record<SidebarSectionId, RegionCommandId | "tasks.sidebar"> = {
  views: "tasks.region.views",
  lists: "tasks.region.lists",
  tags: "tasks.region.tags",
  miniCalendar: "calendar.region.miniCalendar",
  timeline: "calendar.region.timeline",
  calendars: "calendar.region.calendars",
  tasks: "tasks.sidebar",
};
