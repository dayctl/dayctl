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
  renameScope?: "shared" | "personal" | null;
  renamePending?: boolean;
  renameFailed?: boolean;
}

export interface CalendarUpdate {
  id: string;
  name?: string;
  color?: string;
  visible?: boolean;
  isDefault?: boolean;
}
