import type { ReactNode } from "react";

import { Button } from "../../../../design-system/components";
import type { TasksController } from "../../hooks/useTasksController";
import { isFiltering } from "../../utils/taskFilter";
import { getTaskViewLabel, getViewTag } from "../../utils/taskViews";

export function TaskListEmpty({ tasks }: { tasks: TasksController }) {
  const { view, index, snapshot } = tasks;
  const label = getTaskViewLabel(index, view.view);

  if (snapshot.loadError) {
    return (
      <EmptyMessage alert text={`${snapshot.loadError} Your tasks were not changed.`}>
        <Button
          onClick={() =>
            void (snapshot.status === "failed" ? tasks.store.load() : tasks.store.loadCompleted())
          }
        >
          Try again
        </Button>
      </EmptyMessage>
    );
  }
  if (snapshot.status !== "ready" || (view.view === "completed" && snapshot.completed === "none")) {
    return (
      <p className="task-list__loading" role="status">
        Loading tasks…
      </p>
    );
  }
  if (isFiltering(view.filter)) {
    return (
      <EmptyMessage text="No tasks match this filter.">
        <Button onClick={() => view.setFilter(null)}>Clear filter</Button>
      </EmptyMessage>
    );
  }

  switch (view.view) {
    case "today":
      return (
        <EmptyMessage text="Nothing planned for today.">
          <Button onClick={() => tasks.open("anytime")}>Choose from Anytime</Button>
        </EmptyMessage>
      );
    case "upcoming":
      return <EmptyMessage text="Nothing is planned or due after today." />;
    case "anytime":
      return <EmptyMessage text="No open tasks. Tasks with a list appear here." />;
    case "someday":
      return <EmptyMessage text="Nothing is waiting for later." />;
    case "completed":
      return <EmptyMessage text="Completed tasks appear here." />;
    case "inbox":
      return <EmptyMessage text="Inbox is empty." />;
    default:
      return (
        <EmptyMessage
          text={getViewTag(view.view) ? `No tasks with #${label}.` : `No tasks in ${label}.`}
        />
      );
  }
}

interface EmptyMessageProps {
  text: string;
  alert?: boolean;
  children?: ReactNode;
}

function EmptyMessage({ text, alert, children }: EmptyMessageProps) {
  return (
    <div className="task-list__empty">
      <p role={alert ? "alert" : "status"}>{text}</p>
      {children}
    </div>
  );
}
