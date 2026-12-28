import { CalendarPrivacyLink } from "../CalendarPrivacyLink";

export function AddCalendarSignInDisclosure() {
  return (
    <div className="grid gap-2 text-sm text-secondary">
      <p className="m-0">
        dayctl reads your email address, calendar list and events, including guests, to show your
        calendar, send reminders and sync your changes.
      </p>
      <p className="m-0">
        A copy is stored on this Mac in a database that dayctl does not encrypt. Sync goes directly
        between this Mac and Google.
      </p>
      <p className="m-0">Sharing or renaming calendars asks for more permission when you use it.</p>
      <CalendarPrivacyLink />
    </div>
  );
}
