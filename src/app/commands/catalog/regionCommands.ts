import type { CommandDefinition } from "../command.types";
import type { RegionCommandId } from "../regionCommand.types";

const REGION = { category: "Navigate" } as const;

export const REGION_COMMAND_DEFINITIONS = {
  "workspace.next": {
    ...REGION,
    label: "Next workspace",
    names: ["workspace"],
    keywords: ["switch", "calendar", "tasks"],
  },
  "tasks.region.views": { ...REGION, label: "Go to views", keywords: ["sidebar", "focus"] },
  "tasks.region.lists": { ...REGION, label: "Go to lists", keywords: ["sidebar", "focus"] },
  "tasks.region.tags": { ...REGION, label: "Go to tags", keywords: ["sidebar", "focus"] },
  "tasks.region.details": {
    ...REGION,
    label: "Go to task details",
    keywords: ["inspector", "focus"],
  },
  "calendar.region.miniCalendar": {
    ...REGION,
    label: "Go to the small calendar",
    keywords: ["sidebar", "focus", "month"],
  },
  "calendar.region.timeline": {
    ...REGION,
    label: "Go to the timeline",
    keywords: ["sidebar", "focus", "agenda"],
  },
  "calendar.region.calendars": {
    ...REGION,
    label: "Go to calendars",
    keywords: ["sidebar", "focus"],
  },
} satisfies Record<RegionCommandId, CommandDefinition>;
