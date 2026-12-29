import { useId, useState } from "react";
import type { ComponentPropsWithRef, KeyboardEvent, ReactNode } from "react";
import { X } from "lucide-react";

import { getSuggestionId, SuggestionList } from "../../../design-system/components";
import type { TaskIndex } from "../utils/taskIndex";
import { addToken, getActiveToken, getTokenSuggestions } from "../utils/taskTokens";
import type { DateChoices, TaskTokenValue } from "../utils/taskTokens";
import { TaskTokenIcon } from "./TaskTokenIcon";
import "./TaskTokenField.css";

interface TaskTokenFieldProps extends Omit<
  ComponentPropsWithRef<"input">,
  "value" | "onChange" | "onKeyDown"
> {
  "aria-label": string;
  index: TaskIndex;
  dates: DateChoices;
  value: TaskTokenValue;
  create?: boolean;
  children?: ReactNode;
  onValueChange: (value: TaskTokenValue) => void;
  onConfirm: (value: TaskTokenValue) => void;
  onCancel: () => void;
}

export function TaskTokenField({
  index,
  dates,
  value,
  create = true,
  children,
  onValueChange,
  onConfirm,
  onCancel,
  ...props
}: TaskTokenFieldProps) {
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const { text, tokens } = value;
  const token = getActiveToken(text.slice(0, caret));
  const suggestions =
    token && token.start !== dismissed ? getTokenSuggestions(token, index, dates, create) : [];
  const open = suggestions.length > 0;

  function accept(position: number): TaskTokenValue {
    if (!token) return value;
    const before = text.slice(0, token.start);
    const after = text.slice(caret);

    return {
      text: before.endsWith(" ") ? before + after.trimStart() : before + after,
      tokens: addToken(tokens, suggestions[position]),
    };
  }

  function change(next: TaskTokenValue, at: number) {
    setCaret(at);
    setActive(0);
    onValueChange(next);
  }

  function pick(position: number) {
    change(accept(position), token?.start ?? 0);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const { selectionStart, selectionEnd } = event.currentTarget;
    const exact = suggestions.findIndex((suggestion) => suggestion.exact);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];

    if (open && step) {
      setActive((active + step + suggestions.length) % suggestions.length);
    } else if (open && event.key === " " && exact >= 0) {
      pick(exact);
    } else if (open && event.key === "Tab" && !event.shiftKey) {
      pick(active);
    } else if (event.key === "Enter") {
      if (!open || !token?.query) onConfirm(value);
      else if (suggestions[active].exact) onConfirm(accept(active));
      else pick(active);
    } else if (event.key === "Escape") {
      if (open && token) setDismissed(token.start);
      else onCancel();
    } else if (
      event.key === "Backspace" &&
      selectionStart === 0 &&
      selectionEnd === 0 &&
      tokens.length > 0
    ) {
      onValueChange({ text, tokens: tokens.slice(0, -1) });
    } else {
      if (event.key !== "Tab") event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <span className="task-token-field">
      <input
        {...props}
        className="task-token-field__input"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? getSuggestionId(listId, active) : undefined}
        autoComplete="off"
        value={text}
        onChange={({ target }) => {
          const at = target.selectionStart ?? target.value.length;
          const next = getActiveToken(target.value.slice(0, at));
          if (!next || next.start !== dismissed) setDismissed(null);
          change({ text: target.value, tokens }, at);
        }}
        onSelect={({ currentTarget }) => setCaret(currentTarget.selectionStart ?? 0)}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => event.stopPropagation()}
      />
      {tokens.map((item) => (
        <button
          key={`${item.kind}:${item.value}`}
          type="button"
          className="task-token"
          tabIndex={-1}
          aria-label={`Remove ${item.kind} ${item.label}`}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => onValueChange({ text, tokens: tokens.filter((other) => other !== item) })}
        >
          <TaskTokenIcon token={item} index={index} />
          {item.label}
          <X className="size-icon-sm" aria-hidden="true" />
        </button>
      ))}
      {children}
      {open && (
        <SuggestionList
          id={listId}
          label="Suggestions"
          active={active}
          items={suggestions.map((item) => ({
            id: `${item.kind}:${item.value}`,
            label: item.label,
            detail: item.detail,
            icon: <TaskTokenIcon token={item} index={index} />,
          }))}
          onHover={setActive}
          onPick={pick}
        />
      )}
    </span>
  );
}
