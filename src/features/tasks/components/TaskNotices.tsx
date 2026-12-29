import { useKeymap } from "../../../app/keyboard/useKeymap";
import { Button, Snackbar } from "../../../design-system/components";
import type { TasksController } from "../hooks/useTasksController";

export function TaskNotices({ tasks }: { tasks: TasksController }) {
  const { notice, dismiss } = tasks.notice;
  const { hint } = useKeymap();
  const { failure } = tasks.snapshot;
  const undoKey = hint("task.undo");

  if (failure) {
    return (
      <Snackbar
        label="Task changes not saved"
        title="Your last change to tasks was not saved."
        detail={failure.message}
        urgent
        onClose={tasks.store.dismissFailure}
      >
        <Button size="compact" onClick={tasks.store.retry}>
          Try again
        </Button>
      </Snackbar>
    );
  }

  return notice ? (
    <Snackbar label="Tasks" title={notice.title} detail={notice.detail} onClose={() => dismiss()}>
      {notice.undo && (
        <Button
          size="compact"
          title={undoKey ? `Undo (${undoKey})` : undefined}
          onClick={() => tasks.actions.undo()}
        >
          Undo
        </Button>
      )}
    </Snackbar>
  ) : null;
}
