import type { TasksController } from "../../hooks/useTasksController";
import { describeTasks } from "../../utils/taskActions";
import { createTaskList, getNextListColor, updateTaskList } from "../../utils/taskLists";
import { getViewTag, isSameTag } from "../../utils/taskViews";
import { TaskConfirmDialog } from "./TaskConfirmDialog";
import { TaskListDialog } from "./TaskListDialog";
import { TaskRenameTagDialog } from "./TaskRenameTagDialog";

export function TaskDialogs({ tasks }: { tasks: TasksController }) {
  const { deleting, setDeleting, listDialog, setListDialog, store, index, actions, notice } = tasks;
  const close = () => setListDialog(null);

  async function renameTag(from: string, to: string | null) {
    await store.renameTag(from, to);
    const shown = getViewTag(tasks.view.view);
    if (shown && isSameTag(shown, from)) tasks.view.show(to ? `tag:${to}` : "inbox");
  }

  if (deleting) {
    const nested = new Set(
      deleting.flatMap((id) => (index.children.get(id) ?? []).map((task) => task.id)),
    ).size;

    return (
      <TaskConfirmDialog
        title={`Delete ${describeTasks(deleting.length).toLowerCase()}?`}
        description={
          nested > 0
            ? `This also deletes ${nested === 1 ? "1 subtask" : `${nested} subtasks`} and any time blocks.`
            : "This also deletes any time blocks."
        }
        action="Delete"
        onConfirm={() => actions.remove(deleting)}
        onClose={() => setDeleting(null)}
      />
    );
  }

  switch (listDialog?.mode) {
    case undefined:
      return null;
    case "create":
      return (
        <TaskListDialog
          color={getNextListColor(index.data.lists.size)}
          onSave={(fields) => createTaskList(store, fields)}
          onClose={close}
        />
      );
    case "edit":
      return (
        <TaskListDialog
          list={listDialog.list}
          color={listDialog.list.color}
          onSave={(fields) => updateTaskList(store, listDialog.list, fields)}
          onClose={close}
        />
      );
    case "delete":
      return (
        <TaskConfirmDialog
          title={`Delete “${listDialog.list.name}”?`}
          description="Its tasks are kept without a list. Tasks that have no date go back to Inbox."
          action="Delete list"
          onConfirm={() => {
            store.change({ removedLists: [listDialog.list.id] }, "Delete list");
            notice.show({ title: "List deleted", undo: true });
          }}
          onClose={close}
        />
      );
    case "renameTag":
      return (
        <TaskRenameTagDialog
          tag={listDialog.tag}
          onSave={(next) => renameTag(listDialog.tag, next)}
          onClose={close}
        />
      );
    case "removeTag":
      return (
        <TaskConfirmDialog
          title={`Remove #${listDialog.tag}?`}
          description="The tag is removed from every task. The tasks are kept. This cannot be undone."
          action="Remove tag"
          onConfirm={() => renameTag(listDialog.tag, null)}
          onClose={close}
        />
      );
  }
}
