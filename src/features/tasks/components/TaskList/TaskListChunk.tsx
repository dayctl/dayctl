import { Fragment, memo, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";

import type { TaskRowDetail } from "../../../../app/preferences/taskPreferences";
import type { TimeFormat } from "../../../../shared/formatters";
import type { TaskRow } from "../../utils/taskGroups";
import type { TaskIndex } from "../../utils/taskIndex";
import { TaskListRow } from "./TaskListRow";
import type { TaskRowHandlers } from "./TaskListRow";

export interface TaskListContext {
  container: RefObject<HTMLElement | null>;
  handlers: TaskRowHandlers;
  index: TaskIndex;
  timeFormat: TimeFormat;
  shownDetails: readonly TaskRowDetail[];
  showList: boolean;
}

interface TaskListChunkProps {
  context: TaskListContext;
  rows: readonly TaskRow[];
  start: number;
  knownDay: string | null;
  cursor: string | null;
  editing: string | null;
  picked: ReadonlySet<string>;
  draftAfter: string | null;
  draft: ReactNode;
}

export const TaskListChunk = memo(function TaskListChunk({
  context: { container, handlers, index, timeFormat, shownDetails, showList },
  rows,
  start,
  knownDay,
  cursor,
  editing,
  picked,
  draftAfter,
  draft,
}: TaskListChunkProps) {
  const element = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const shown = near || Boolean(cursor ?? editing ?? draftAfter);
  const { lists, tasks } = index.data;

  useEffect(() => {
    if (!element.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries[entries.length - 1].isIntersecting),
      { root: container.current, rootMargin: "600px 0px" },
    );
    observer.observe(element.current);

    return () => observer.disconnect();
  }, [container]);

  return (
    <div
      ref={element}
      role="presentation"
      className="task-list__chunk"
      data-placeholder={!shown || undefined}
      style={{ "--chunk-size": rows.length } as CSSProperties}
    >
      {shown &&
        rows.map(({ task, depth, block, subtasks, expanded }, offset) => (
          <Fragment key={task.id}>
            <TaskListRow
              {...handlers}
              task={task}
              depth={depth}
              block={block}
              subtasksDone={subtasks?.done ?? 0}
              subtasksTotal={subtasks?.total ?? 0}
              expanded={expanded}
              position={start + offset + 1}
              selected={picked.has(task.id)}
              current={cursor === task.id}
              editing={editing === task.id}
              today={index.today}
              knownDay={knownDay}
              timeFormat={timeFormat}
              shownDetails={shownDetails}
              list={(showList && lists.get(task.listId ?? "")) || null}
              parent={(depth === 0 && tasks.get(task.parentId ?? "")?.title) || null}
            />
            {draftAfter === task.id && draft}
          </Fragment>
        ))}
    </div>
  );
});
