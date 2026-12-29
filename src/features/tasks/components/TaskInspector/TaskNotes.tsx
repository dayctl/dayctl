import { useEffect, useRef, useState } from "react";

import { useAutosavedText } from "../../../../shared/useAutosavedText";
import type { Task } from "../../task.types";
import { TASK_NOTES_LIMIT } from "../../utils/taskValidation";
import { TaskMarkdown } from "./TaskMarkdown";
import "./TaskNotes.css";

const SAVE_DELAY = 500;

interface TaskNotesProps {
  task: Task;
  onSave: (notes: string) => void;
  onOpenLink: (url: string) => void;
}

export function TaskNotes({ task, onSave, onOpenLink }: TaskNotesProps) {
  const [editing, setEditing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const notes = useAutosavedText(task.notes, onSave, SAVE_DELAY);

  useEffect(() => {
    if (editing) {
      const end = field.current?.value.length ?? 0;
      field.current?.focus();
      field.current?.setSelectionRange(end, end);
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      reader.current?.focus();
    }
  }, [editing]);

  if (editing) {
    return (
      <textarea
        ref={field}
        className="ds-field task-notes__field"
        aria-label="Notes, Markdown"
        value={notes.text}
        maxLength={TASK_NOTES_LIMIT}
        onChange={(event) => notes.change(event.target.value)}
        onBlur={() => {
          notes.commit();
          setEditing(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          restoreFocus.current = true;
          event.currentTarget.blur();
        }}
      />
    );
  }

  return (
    <div className="task-notes">
      <div
        ref={reader}
        role="button"
        tabIndex={0}
        className="task-notes__edit"
        aria-label={task.notes ? "Edit notes" : "Add notes"}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
          setEditing(true);
        }}
        onClick={() => setEditing(true)}
      >
        {!task.notes && "Add notes"}
      </div>
      {task.notes && (
        <div
          className="task-notes__content"
          onClick={() => {
            if (window.getSelection()?.isCollapsed !== false) setEditing(true);
          }}
        >
          <TaskMarkdown text={task.notes} onOpenLink={onOpenLink} />
        </div>
      )}
    </div>
  );
}
