import { CalendarDays, Flag, Hourglass, List, Plus, Signal } from "lucide-react";

import { useKeymap } from "../../../../app/keyboard/useKeymap";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { PropertyRow, Select } from "../../../../design-system/components";
import type { TasksController } from "../../hooks/useTasksController";
import type { Task, TaskPriority } from "../../task.types";
import { describeEstimate, ESTIMATE_CHOICES } from "../../utils/taskEstimate";
import { TASK_PRIORITY_LABELS } from "../../utils/taskFilter";
import { isOverdue } from "../../utils/taskIndex";
import { getTaskLists } from "../../utils/taskLists";
import { getNextPlace } from "../../utils/taskDefaults";
import { TaskListIcon } from "../TaskListIcon";
import { INSPECTOR_ROW } from "./inspectorRow";
import { TaskBlockRow } from "./TaskBlockRow";
import { TaskDateRow } from "./TaskDateRow";
import { TaskTagsRow } from "./TaskTagsRow";

const NO_LIST = "none";
const PRIORITIES: readonly TaskPriority[] = [0, 1, 2, 3];

export function TaskProperties({ tasks, task }: { tasks: TasksController; task: Task }) {
  const { index, actions } = tasks;
  const { today } = index;
  const { taskBlockDuration } = usePreferences().preferences;
  const { hint } = useKeymap();
  const ids = [task.id];
  const estimates = [...new Set([...ESTIMATE_CHOICES, task.estimateMinutes ?? 15])].sort(
    (first, second) => first - second,
  );

  return (
    <div className="task-inspector__properties">
      <PropertyRow {...INSPECTOR_ROW} icon={List} data-hint={hint("task.move")}>
        <Select
          label="List"
          size="compact"
          className={`task-inspector__select ${task.listId ? "" : "text-secondary"}`}
          value={task.listId ?? NO_LIST}
          options={[
            { value: NO_LIST, label: "No list" },
            ...getTaskLists(index.data.lists).map((list) => ({
              value: list.id,
              label: list.name,
              indicator: <TaskListIcon list={list} className="size-icon-md" />,
            })),
          ]}
          onChange={(listId) => actions.moveToList(ids, listId === NO_LIST ? null : listId)}
        />
      </PropertyRow>
      <TaskDateRow
        icon={CalendarDays}
        hint={hint("task.schedule")}
        label="Scheduled"
        empty={task.someday ? "Someday" : "Schedule"}
        value={task.scheduledDate}
        today={today}
        onChange={(date) => actions.schedule(ids, date)}
      />
      {(index.blocks.get(task.id) ?? []).map((block) => (
        <TaskBlockRow
          key={block.id}
          block={block}
          today={today}
          onChange={actions.setBlockTimes}
          onRemove={actions.removeBlock}
        />
      ))}
      {!task.completedAt && (
        <PropertyRow {...INSPECTOR_ROW} icon={Plus} data-hint={hint("task.plan")}>
          <button
            type="button"
            className="task-inspector__add"
            onClick={() => actions.addBlock(task.id, getNextPlace(task, today, taskBlockDuration))}
          >
            Add time block
          </button>
        </PropertyRow>
      )}
      <TaskDateRow
        icon={Flag}
        hint={hint("task.due")}
        label="Due"
        empty="Add due date"
        value={task.dueDate}
        today={today}
        overdue={isOverdue(task, today)}
        onChange={(dueDate) => actions.edit(ids, { dueDate }, "Due date")}
      />
      <PropertyRow {...INSPECTOR_ROW} icon={Hourglass} data-hint={hint("task.estimate")}>
        <Select
          label="Estimate"
          size="compact"
          className={`task-inspector__select ${task.estimateMinutes ? "" : "text-secondary"}`}
          value={String(task.estimateMinutes ?? "")}
          placeholder="Add estimate"
          options={[
            ...(task.estimateMinutes ? [{ value: "0", label: "No estimate" }] : []),
            ...estimates.map((minutes) => ({
              value: String(minutes),
              label: describeEstimate(minutes),
            })),
          ]}
          onChange={(value) =>
            actions.edit(ids, { estimateMinutes: Number(value) || null }, "Estimate")
          }
        />
      </PropertyRow>
      <PropertyRow {...INSPECTOR_ROW} icon={Signal} data-hint={hint("task.priority.high")}>
        <Select
          label="Priority"
          size="compact"
          className={`task-inspector__select ${task.priority ? "" : "text-secondary"}`}
          value={String(task.priority)}
          options={PRIORITIES.map((priority) => ({
            value: String(priority),
            label: priority ? `${TASK_PRIORITY_LABELS[priority]} priority` : "No priority",
          }))}
          onChange={(value) =>
            actions.edit(ids, { priority: Number(value) as TaskPriority }, "Priority")
          }
        />
      </PropertyRow>
      <TaskTagsRow
        task={task}
        index={index}
        hint={hint("task.tag")}
        onToggle={(tag) => actions.toggleTag(ids, tag)}
      />
    </div>
  );
}
