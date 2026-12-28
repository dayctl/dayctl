import type { Calendar } from "../../calendars/calendar.types";
import { PROVIDER_TEXT } from "../../calendars/calendarProviders";

export function describeReminderSource(
  source: Calendar["source"] | undefined,
  synced: boolean,
): string | null {
  if (source === undefined || source === "local") return null;
  if (!synced) return "Only on this Mac.";

  return `From ${PROVIDER_TEXT[source].service}.`;
}
