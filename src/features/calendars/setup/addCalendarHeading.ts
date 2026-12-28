import { SERVER_PRESETS } from "./calendarServices";
import type { SetupServiceId } from "./calendarServices";
import type { SetupView } from "./calendarSetupContext";

interface AddCalendarHeading {
  title: string;
  description: string;
  service?: SetupServiceId;
}

export function getHeading(view: SetupView): AddCalendarHeading {
  switch (view.id) {
    case "choice":
      return { title: "Add calendar", description: "" };
    case "signIn":
      return {
        title: "Connect Google Calendar",
        description: "Sign in with Google in your browser, then come back here.",
        service: "google",
      };
    case "server":
      return {
        title: SERVER_PRESETS[view.preset].title,
        description: SERVER_PRESETS[view.preset].summary,
        service: view.preset,
      };
    case "calendars":
      return {
        title: "Choose calendars",
        description: "Select what to show. You can change this in the sidebar.",
        service: view.service,
      };
    case "subscription":
      return {
        title: view.name ? `Reconnect ${view.name}` : "Subscribe to a calendar",
        description: view.name
          ? "Enter the same address again. For a new address, add a new subscription and disconnect this one."
          : "You can see its events but not change them. The address is kept in the macOS Keychain.",
        service: "subscription",
      };
    case "local":
      return {
        title: "New local calendar",
        description: "Stays on this Mac and needs no account.",
        service: "local",
      };
  }
}
