export interface Calendar {
  id: string;
  name: string;
  color: string;
  source: "local" | "google" | "caldav";
  accessLevel: "owner" | "writer" | "reader" | "freeBusyReader";
  visible: boolean;
  isDefault: boolean;
  accountId: string | null;
  accountEmail: string | null;
}

export interface CalendarUpdate {
  id: string;
  name?: string;
  color?: string;
  visible?: boolean;
  isDefault?: boolean;
}
