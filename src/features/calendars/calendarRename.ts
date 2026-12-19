import type { Calendar } from "./calendar.types";

export function canRenameCalendar(calendar: Calendar): boolean {
  if (calendar.source === "local") return true;
  if (calendar.renameScope === "personal") return true;
  return calendar.renameScope === "shared" && ["owner", "writer"].includes(calendar.accessLevel);
}
