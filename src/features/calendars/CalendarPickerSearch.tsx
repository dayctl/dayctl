import type { KeyboardEvent, Ref } from "react";

interface CalendarPickerSearchProps {
  ref: Ref<HTMLInputElement>;
  listId: string;
  activeOptionId?: string;
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

export function CalendarPickerSearch({
  ref,
  listId,
  activeOptionId,
  value,
  onChange,
  onKeyDown,
}: CalendarPickerSearchProps) {
  return (
    <input
      ref={ref}
      type="text"
      role="combobox"
      aria-label="Search calendars"
      aria-autocomplete="list"
      aria-expanded
      aria-controls={listId}
      aria-activedescendant={activeOptionId}
      autoComplete="off"
      spellCheck={false}
      placeholder="Search calendars"
      className="min-h-control-regular w-full shrink-0 border-0 border-b border-border bg-transparent px-3 text-sm text-primary outline-none placeholder:text-secondary"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}
