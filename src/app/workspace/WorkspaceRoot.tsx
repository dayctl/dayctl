import { use } from "react";

import { CalendarAccountsProvider } from "../../features/accounts/hooks/CalendarAccountsProvider";
import type { CalendarRepository } from "../../features/calendars/calendarRepository";
import { CalendarSetupProvider } from "../../features/calendars/setup/CalendarSetupProvider";
import type { EventRepository } from "../../features/events/repositories/eventRepository";
import type { TaskStore } from "../../features/tasks/store/taskStore";
import { tauriAccountRepository } from "../../platform/tauri/tauriAccountRepository";
import { tauriConflictRepository } from "../../platform/tauri/tauriConflictRepository";
import { tauriTransferRepository } from "../../platform/tauri/tauriTransferRepository";
import { WorkspaceScreen } from "./WorkspaceScreen";

interface WorkspaceRootProps {
  eventRepository: EventRepository;
  calendarRepository: CalendarRepository;
  taskStore: TaskStore;
  ready?: Promise<void> | null;
}

export function WorkspaceRoot({
  eventRepository,
  calendarRepository,
  taskStore,
  ready,
}: WorkspaceRootProps) {
  if (ready) use(ready);

  return (
    <CalendarAccountsProvider repository={tauriAccountRepository}>
      <CalendarSetupProvider
        calendarRepository={calendarRepository}
        transferRepository={tauriTransferRepository}
      >
        <WorkspaceScreen
          repository={eventRepository}
          calendarRepository={calendarRepository}
          conflictRepository={tauriConflictRepository}
          taskStore={taskStore}
        />
      </CalendarSetupProvider>
    </CalendarAccountsProvider>
  );
}
