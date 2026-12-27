import type { Calendar } from "../../calendars/calendar.types";
import { isProviderSource } from "./seriesCapabilities";

export function describeReminderSource(
  source: Calendar["source"] | undefined,
  synced: boolean,
): string | null {
  if (!isProviderSource(source)) return null;
  if (!synced) return "Only on this Mac.";

  return source === "google" ? "From Google Calendar." : "From the calendar server.";
}
