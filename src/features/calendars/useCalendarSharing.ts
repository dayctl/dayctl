import { useOptionalCalendarAccounts } from "../accounts/hooks/CalendarAccountsProvider";
import type { Calendar } from "./calendar.types";

export function useCalendarSharing(
  capability: "listAccess" | "manageAccess" = "listAccess",
): (calendar: Calendar) => boolean {
  const providers = useOptionalCalendarAccounts()?.providers ?? [];

  return ({ source, accessLevel, accessLost }) =>
    accessLevel === "owner" &&
    !accessLost &&
    providers.some(
      ({ provider, availability, capabilities }) =>
        provider === source && availability.available && capabilities[capability] === true,
    );
}
