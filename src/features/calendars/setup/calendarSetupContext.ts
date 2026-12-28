import { createContext, useContext } from "react";

import type { ServerPresetId, SetupServiceId } from "./calendarServices";

export type SetupView =
  | { id: "choice" }
  | { id: "signIn"; service: "google" | "outlook" }
  | { id: "server"; preset: ServerPresetId; url?: string; username?: string }
  | { id: "subscription"; name?: string }
  | { id: "calendars"; known: readonly string[]; service: SetupServiceId }
  | { id: "local" };

export interface CalendarSetup {
  open: (view?: SetupView) => void;
}

export const CalendarSetupContext = createContext<CalendarSetup | null>(null);

export function useCalendarSetup(): CalendarSetup | null {
  return useContext(CalendarSetupContext);
}
