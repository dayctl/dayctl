import { useMemo, useRef, useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { TasksController } from "../../hooks/useTasksController";
import { useTaskListDrag } from "../../hooks/useTaskListDrag";
import type { TaskGroup } from "../../utils/taskGroups";
import { getTaskViewLabel, getViewListId } from "../../utils/taskViews";
import { TaskFilterBar } from "../TaskFilterBar";
import { getDraftPlace } from "./draftPlace";
import { TaskListDraft } from "./TaskListDraft";
import { TaskListEmpty } from "./TaskListEmpty";
import { TaskListHeading } from "./TaskListHeading";
import { TaskListHeader } from "./TaskListHeader";
import { TaskListMore } from "./TaskListMore";
import { TaskListNew } from "./TaskListNew";
import { TaskListRows } from "./TaskListRows";
import type { TaskMenuState } from "./TaskListMenu";
import { TaskListMenu } from "./TaskListMenu";
import { useTaskListFocus } from "./useTaskListFocus";
import { useTaskRowHandlers } from "./useTaskRowHandlers";
import "./TaskList.css";

export function TaskList({ tasks }: { tasks: TasksController }) {
  const { index, groups, ids, selection, editing } = tasks;
  const { view } = tasks.view;
  const { taskRowDetails: shownDetails, taskWidth, timeFormat } = usePreferences().preferences;
  const container = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<TaskMenuState | null>(null);
  const handlers = useTaskRowHandlers(tasks, setMenu);
  const starts = useMemo(() => getStarts(groups), [groups]);
  const showList = !getViewListId(view) && !groups.some(({ listId }) => listId !== undefined);
  const context = useMemo(
    () => ({ container, handlers, index, timeFormat, shownDetails, showList }),
    [handlers, index, timeFormat, shownDetails, showList],
  );
  const draft = editing?.kind === "new" ? editing : null;
  const draftAfter = draft && getDraftPlace(ids, index, draft.parentId, draft.after);
  const draftRow = draft && <TaskListDraft tasks={tasks} draft={draft} />;
  const single = groups.length === 1 ? groups[0].key : null;
  const titled = single !== "all" && single !== "unscheduled" && single !== "open";

  useTaskListFocus(container, tasks);
  useTaskListDrag(container, tasks);

  return (
    <div
      ref={container}
      className="task-list"
      role="treegrid"
      aria-label={getTaskViewLabel(index, view)}
      aria-multiselectable="true"
      aria-rowcount={ids.length}
      data-pan-scroll
      data-view={view}
      data-width={taskWidth}
      onClick={(event) => {
        if (event.target === event.currentTarget) selection.clear();
      }}
    >
      <div role="presentation">
        <TaskListHeader view={view} groups={groups} index={index} />
        <TaskFilterBar tasks={tasks} />
      </div>
      {groups.map((group, position) => (
        <div key={group.key} role="rowgroup" className="task-list__group">
          {titled && <TaskListHeading group={group} tasks={tasks} />}
          <TaskListRows
            context={context}
            rows={group.rows}
            start={starts[position]}
            knownDay={group.day ?? (view === "today" ? index.today : null)}
            cursor={selection.cursor}
            editing={editing?.kind === "title" ? editing.id : null}
            picked={selection.picked}
            draftAfter={draftAfter}
            draft={draftRow}
          />
        </div>
      ))}
      {!draftAfter && draftRow}
      {ids.length === 0 && !draft && <TaskListEmpty tasks={tasks} />}
      {!draft && <TaskListNew tasks={tasks} />}
      <TaskListMore tasks={tasks} container={container} />
      <TaskListMenu state={menu} onClose={() => setMenu(null)} tasks={tasks} />
    </div>
  );
}

function getStarts(groups: readonly TaskGroup[]): number[] {
  let start = 0;

  return groups.map(({ rows }) => {
    start += rows.length;
    return start - rows.length;
  });
}
