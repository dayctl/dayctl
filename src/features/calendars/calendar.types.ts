export type CalendarProvider = "google" | "caldav" | "outlook" | "ics";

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
  groupId?: string | null;
  groupVisible?: boolean;
  accessLost?: boolean;
}

export interface CalendarUpdate {
  id: string;
  name?: string;
  color?: string;
  visible?: boolean;
  isDefault?: boolean;
}

export interface UserCalendarGroup {
  id: string;
  name: string;
  collapsed: boolean;
  visible: boolean;
}

export interface CalendarPlacement {
  id: string;
  groupId: string | null;
  order: string[];
}

export type CalendarGroupUpdate = Pick<UserCalendarGroup, "id"> &
  Partial<Omit<UserCalendarGroup, "id">>;

export type GrantedRole = "freeBusyReader" | "reader" | "writer" | "owner";

export interface AccessRule {
  id: string;
  kind: string;
  address: string | null;
  role: string;
  editable: boolean;
}

export type AccessChange =
  | { kind: "invite"; address: string; role: GrantedRole; notify: boolean }
  | { kind: "update"; id: string; role: GrantedRole; notify: boolean }
  | { kind: "remove"; id: string };
