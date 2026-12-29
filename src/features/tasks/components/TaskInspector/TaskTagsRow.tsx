import { useId, useState } from "react";
import { Hash, X } from "lucide-react";

import { getSuggestionId, PropertyRow, SuggestionList } from "../../../../design-system/components";
import type { Task } from "../../task.types";
import type { TaskIndex } from "../../utils/taskIndex";
import { getTokenSuggestions } from "../../utils/taskTokens";
import { TASK_TAG_LIMIT, isTaskTag } from "../../utils/taskValidation";
import { hasTag } from "../../utils/taskViews";
import { INSPECTOR_ROW } from "./inspectorRow";

interface TaskTagsRowProps {
  task: Task;
  index: TaskIndex;
  hint?: string;
  onToggle: (tag: string) => void;
}

export function TaskTagsRow({ task, index, hint, onToggle }: TaskTagsRowProps) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const query = text.trim().replace(/^#/, "");
  const invalid = query !== "" && !isTaskTag(query);
  const suggestions = open
    ? getTokenSuggestions({ kind: "tag", query }, index, () => []).filter(
        ({ value }) => !hasTag(task, value),
      )
    : [];

  function pick(position: number) {
    const chosen = suggestions[position];
    if (chosen) onToggle(chosen.value);
    setText("");
    setActive(0);
  }

  return (
    <PropertyRow {...INSPECTOR_ROW} icon={Hash} label="Tags" data-hint={hint}>
      <span className="task-inspector__tag-entry">
        <input
          className="ds-field task-inspector__tag-field"
          data-field-variant="inline"
          role="combobox"
          aria-label="Add tag"
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0}
          aria-controls={suggestions.length > 0 ? listId : undefined}
          aria-activedescendant={
            suggestions.length > 0 ? getSuggestionId(listId, active) : undefined
          }
          aria-invalid={invalid || undefined}
          autoComplete="off"
          placeholder="Add tag"
          maxLength={TASK_TAG_LIMIT + 1}
          value={text}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onBlur={() => {
            const exact = suggestions.findIndex((suggestion) => suggestion.exact);
            if (query && exact >= 0) pick(exact);
            setText("");
            setOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            const count = suggestions.length;

            if (step && count > 0) setActive((active + step + count) % count);
            else if (event.key === "Enter" || event.key === ",") pick(active);
            else if (event.key === "Escape" && count > 0 && query) setText("");
            else return;
            event.preventDefault();
            event.stopPropagation();
          }}
        />
        {suggestions.length > 0 && (
          <SuggestionList
            id={listId}
            label="Tags"
            active={active}
            items={suggestions.map(({ value, label, detail }) => ({
              id: value,
              label,
              detail,
              icon: <Hash aria-hidden="true" />,
            }))}
            onHover={setActive}
            onPick={pick}
          />
        )}
      </span>
      {task.tags.map((name) => (
        <button
          key={name}
          type="button"
          className="task-inspector__tag"
          aria-label={`Remove tag ${name}`}
          onClick={() => onToggle(name)}
        >
          {name}
          <X className="size-icon-sm" aria-hidden="true" />
        </button>
      ))}
    </PropertyRow>
  );
}
