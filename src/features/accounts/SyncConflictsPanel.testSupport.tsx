import { render } from "@testing-library/react";

import type { SyncConflict } from "./account.types";
import type { ConflictRepository } from "./conflictRepository";
import { SyncConflictsPanel } from "./SyncConflictsPanel";

export const conflict: SyncConflict = {
  summary: {
    id: "00000000-0000-4000-8000-000000000001",
    revision: "revision-one",
    accountId: "account-one",
    accountEmail: "person@example.com",
    calendarId: "calendar-one",
    calendarName: "Work",
    title: "Project review",
    kind: "updatedOnBoth",
    state: "open",
  },
  local: {
    title: "Local title",
    allDay: true,
    startsAt: "2026-12-07",
    endsAt: "2026-12-08",
    location: null,
    description: null,
  },
  remote: {
    title: "Google title",
    allDay: true,
    startsAt: "2026-12-08",
    endsAt: "2026-12-09",
    location: null,
    description: null,
  },
  localDeleted: false,
  remoteDeleted: false,
  canKeepLocal: true,
  canUseRemote: true,
  canKeepBoth: true,
};

export function renderPanel(repository: ConflictRepository) {
  return render(<SyncConflictsPanel repository={repository} onBack={() => undefined} />);
}
