import { useEffect, useLayoutEffect } from "react";

import type { CalendarScreenState } from "../../features/calendar/hooks/useCalendarScreenState";
import type { TasksController } from "../../features/tasks/hooks/useTasksController";
import { applicationOperationLock } from "../../shared/applicationOperationLock";
import { registerPendingWrites } from "../../shared/pendingWrites";
import { canInstallUpdate } from "../updates/updateInstallGuard";
import { useUpdates } from "../updates/useUpdates";

export function useWorkspaceUpdateSafety(
  { overlay, store, reschedule, manipulating }: CalendarScreenState,
  { store: taskStore, editing, deleting, listDialog }: TasksController,
) {
  const { registerInstallSafety } = useUpdates();
  const editingTask = editing !== null || deleting !== null || listDialog !== null;

  useEffect(() => registerPendingWrites(taskStore.flush), [taskStore]);

  useLayoutEffect(
    () =>
      registerInstallSafety(() => {
        if (
          !canInstallUpdate({
            editing: overlay.editing || overlay.state.mode !== "closed" || editingTask,
            saving: overlay.busyRef.current || taskStore.getSnapshot().saving,
            manipulating,
            databaseBusy: store.isBusy(),
            rescheduling: Boolean(reschedule.pending),
          })
        ) {
          return null;
        }
        return applicationOperationLock.tryAcquire();
      }),
    [
      registerInstallSafety,
      overlay,
      store,
      reschedule.pending,
      manipulating,
      editingTask,
      taskStore,
    ],
  );
}
