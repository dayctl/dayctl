import { CalendarDays, CircleCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { WorkspaceId } from "./workspace.types";

interface WorkspaceDefinition {
  label: string;
  icon: LucideIcon;
  command: "calendar.open" | "tasks.open";
}

export const WORKSPACES: Readonly<Record<WorkspaceId, WorkspaceDefinition>> = {
  calendar: { label: "Calendar", icon: CalendarDays, command: "calendar.open" },
  tasks: { label: "Tasks", icon: CircleCheck, command: "tasks.open" },
};
