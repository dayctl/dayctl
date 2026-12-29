import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Dialog, Input } from "../../../../design-system/components";
import type { TaskList } from "../../task.types";
import { TASK_LIST_NAME_LIMIT } from "../../utils/taskValidation";
import { getCalendarColorStyle } from "../../../calendars/calendarColor";
import { TASK_LIST_ICONS } from "../taskListIcons";
import "./TaskListDialog.css";

interface TaskListDialogProps {
  list?: TaskList;
  color: string;
  onSave: (fields: Pick<TaskList, "name" | "color" | "icon">) => string | null;
  onClose: () => void;
}

export function TaskListDialog({ list, color: initial, onSave, onClose }: TaskListDialogProps) {
  const [name, setName] = useState(list?.name ?? "");
  const [color, setColor] = useState(list?.color ?? initial);
  const [icon, setIcon] = useState(list?.icon ?? "list");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = onSave({ name, color, icon });
    if (problem) setError(problem);
    else onClose();
  }

  return (
    <Dialog
      open
      title={list ? "Edit list" : "New list"}
      description=""
      showCloseButton={false}
      onOpenChange={(open) => !open && onClose()}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <label className="grid gap-1 text-sm text-secondary">
          Name
          <Input
            autoFocus
            value={name}
            maxLength={TASK_LIST_NAME_LIMIT}
            aria-invalid={error !== null || undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm text-secondary">
          Color
          <Input
            type="color"
            value={color}
            onChange={(event) => setColor(event.target.value.toLowerCase())}
          />
        </label>
        <fieldset className="task-list-icons" style={getCalendarColorStyle(color)}>
          <legend>Icon</legend>
          {Object.entries(TASK_LIST_ICONS).map(([id, { label, icon: Icon }]) => (
            <label key={id} title={label}>
              <input
                type="radio"
                className="sr-only"
                name="task-list-icon"
                aria-label={label}
                checked={icon === id}
                onChange={() => setIcon(id)}
              />
              <Icon className="size-icon-md" aria-hidden="true" />
            </label>
          ))}
        </fieldset>
        {error && (
          <p className="m-0 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="accent" primary>
            {list ? "Save" : "Create"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
