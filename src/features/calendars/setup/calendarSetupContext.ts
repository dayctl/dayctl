import { createContext, useContext } from "react";

import type { ServerPresetId, SetupServiceId } from "./calendarServices";
import type { ExportFormat } from "./transfer.types";

export type SetupView =
  | { id: "choice" }
  | { id: "signIn"; service: "google" | "outlook" }
  | { id: "server"; preset: ServerPresetId; url?: string; username?: string }
  | { id: "subscription"; name?: string }
  | { id: "calendars"; known: readonly string[]; service: SetupServiceId }
  | { id: "local" }
  | { id: "import"; file?: File };

export interface CalendarSetup {
  open: (view?: SetupView) => void;
  canImport: boolean;
  exportCalendar?: (calendarId: string, format: ExportFormat) => void;
}

export const CalendarSetupContext = createContext<CalendarSetup | null>(null);

export function useCalendarSetup(): CalendarSetup | null {
  return useContext(CalendarSetupContext);
}
