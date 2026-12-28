export type CalendarProvider = "google" | "caldav" | "ics";

export interface Calendar {
  id: string;
  name: string;
  color: string;
  source: "local" | CalendarProvider;
  accessLevel: "owner" | "writer" | "reader" | "freeBusyReader";
  visible: boolean;
  isDefault: boolean;
  accountId: string | null;
  accountEmail: string | null;
  renameScope?: "shared" | "personal" | null;
  renamePending?: boolean;
  renameFailed?: boolean;
  canMoveEvents?: boolean;
  accessLost?: boolean;
}

export interface CalendarUpdate {
  id: string;
  name?: string;
  color?: string;
  visible?: boolean;
  isDefault?: boolean;
}
