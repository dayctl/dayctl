import type { CalendarAccount } from "../../accounts/account.types";
import type { Calendar } from "../calendar.types";

export function needsAccessPermission(
  { source, accountId }: Calendar,
  accounts: readonly CalendarAccount[],
): boolean {
  return (
    source === "google" && accounts.find(({ id }) => id === accountId)?.managesCalendars !== true
  );
}
