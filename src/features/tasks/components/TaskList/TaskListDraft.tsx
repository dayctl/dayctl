import { useLayoutEffect, useRef, useState } from "react";

import type { NewTask, TasksController } from "../../hooks/useTasksController";
import { EMPTY_TOKEN_VALUE } from "../../utils/taskTokens";
import type { TaskTokenValue } from "../../utils/taskTokens";
import { TASK_TITLE_LIMIT } from "../../utils/taskValidation";
import { TaskTitleField } from "../TaskTitleField";
import { TaskTokenField } from "../TaskTokenField";

interface TaskListDraftProps {
  tasks: TasksController;
  draft: NewTask;
}

export function TaskListDraft({ tasks, draft }: TaskListDraftProps) {
  const nested = draft.parentId !== null;
  const cancel = () => tasks.setEditing(null);

  function save(value: TaskTokenValue, next: boolean): boolean {
    const id = tasks.add(value, draft);
    if (id && next) tasks.setEditing({ ...draft, after: id });

    return Boolean(id) && next;
  }

  return (
    <div
      role="row"
      className="task-row"
      data-draft=""
      data-depth={nested ? 1 : 0}
      aria-level={nested ? 2 : 1}
    >
      <span className="task-row__lead">
        <span className="task-row__disclosure" />
        <span className="ds-check-ring" aria-hidden="true" />
      </span>
      <span role="gridcell" className="task-row__title">
        {nested ? (
          <TaskTitleField
            key={draft.after ?? "end"}
            label="New subtask"
            placeholder="New subtask"
            onCommit={(text, next) => save({ text, tokens: [] }, next)}
            onCancel={cancel}
          />
        ) : (
          <TaskListDraftField
            key={draft.after ?? "end"}
            tasks={tasks}
            onSave={save}
            onCancel={cancel}
          />
        )}
      </span>
    </div>
  );
}

interface TaskListDraftFieldProps {
  tasks: TasksController;
  onSave: (value: TaskTokenValue, next: boolean) => boolean;
  onCancel: () => void;
}

function TaskListDraftField({ tasks, onSave, onCancel }: TaskListDraftFieldProps) {
  const [value, setValue] = useState(EMPTY_TOKEN_VALUE);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useLayoutEffect(() => {
    done.current = false;
    input.current?.focus({ preventScroll: true });
    input.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  function finish(next: TaskTokenValue, proceed: boolean) {
    if (done.current) return;
    done.current = true;
    if (!next.text.trim() || !onSave(next, proceed)) onCancel();
  }

  return (
    <TaskTokenField
      ref={input}
      aria-label="New task"
      placeholder="New task, with @list #tag !priority ^date"
      maxLength={TASK_TITLE_LIMIT}
      index={tasks.index}
      dates={tasks.dates}
      value={value}
      onValueChange={setValue}
      onConfirm={(next) => finish(next, true)}
      onCancel={() => {
        done.current = true;
        onCancel();
      }}
      onBlur={(event) => {
        if (document.activeElement !== event.currentTarget) finish(value, false);
      }}
    />
  );
}
