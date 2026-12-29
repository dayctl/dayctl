import { Archive, CalendarRange, CircleCheck, Inbox, Layers, Sun } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { BuiltInTaskView } from "../utils/taskViews";

export const TASK_VIEW_ICONS: Readonly<Record<BuiltInTaskView, LucideIcon>> = {
  inbox: Inbox,
  today: Sun,
  upcoming: CalendarRange,
  anytime: Layers,
  someday: Archive,
  completed: CircleCheck,
};
