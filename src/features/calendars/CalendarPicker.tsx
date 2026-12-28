import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown } from "lucide-react";

import type { Calendar } from "./calendar.types";
import { CalendarPickerSearch } from "./CalendarPickerSearch";
import { CalendarPickerDot, CalendarPickerList } from "./CalendarPickerList";
import { getCalendarLabels } from "./calendarLabels";
import { filterCalendarGroups, findCalendarByLetter } from "./groupCalendars";

const SEARCH_THRESHOLD = 8;

interface CalendarPickerProps {
  label: string;
  calendars: readonly Calendar[];
  value: string;
  onChange: (calendarId: string) => void;
  isDisabled?: (calendar: Calendar) => boolean;
  disabled?: boolean;
  placeholder?: string;
  size?: "compact" | "regular";
  className?: string;
}

export function CalendarPicker({
  label,
  calendars,
  value,
  onChange,
  isDisabled = () => false,
  disabled = false,
  placeholder = "Choose a calendar",
  size = "regular",
  className = "",
}: CalendarPickerProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState(value);
  const labels = getCalendarLabels(calendars);
  const selected = calendars.find((calendar) => calendar.id === value);
  const searchable = calendars.length > SEARCH_THRESHOLD;
  const groups = filterCalendarGroups(calendars, query);
  const options = groups
    .flatMap((group) => group.calendars)
    .filter((calendar) => !isDisabled(calendar));
  const active = options.find((calendar) => calendar.id === activeId) ?? options[0];
  const optionId = (calendarId: string) => `${id}-option-${calendarId}`;
  const activeOptionId = active && optionId(active.id);

  useEffect(() => {
    if (open && activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [open, activeOptionId]);

  function changeOpen(next: boolean) {
    if (next) {
      setQuery("");
      setActiveId(value);
    }

    setOpen(next && !disabled);
  }

  function close() {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  function choose(calendar: Calendar | undefined) {
    if (!calendar || isDisabled(calendar)) return;

    close();
    if (calendar.id !== value) onChange(calendar.id);
  }

  function handleTriggerKey(event: KeyboardEvent) {
    if (!["Enter", " ", "ArrowDown", "ArrowUp"].includes(event.key)) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    event.preventDefault();
    changeOpen(true);
  }

  function handleListKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey) return;

    const index = active ? options.indexOf(active) : -1;
    const targets: Partial<Record<string, number>> = {
      ArrowDown: (index + 1) % options.length,
      ArrowUp: (index - 1 + options.length) % options.length,
      ...(searchable ? {} : { Home: 0, End: options.length - 1 }),
    };
    const target = targets[event.key];

    if (target !== undefined) {
      event.preventDefault();
      if (options[target]) setActiveId(options[target].id);
    } else if (event.key === "Enter" || (event.key === " " && !searchable)) {
      event.preventDefault();
      if (!event.repeat) choose(active);
    } else if (event.key === "Tab") {
      event.preventDefault();
      close();
    } else if (!searchable && event.key.length === 1) {
      const match = findCalendarByLetter(options, index, event.key);

      if (match) setActiveId(match.id);
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          role="combobox"
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? `${id}-list` : undefined}
          disabled={disabled}
          data-keyboard-ignore
          className={`ds-field inline-flex min-w-0 cursor-pointer items-center gap-2 px-3 text-sm font-medium pointer-coarse:min-h-control-touch ${
            size === "compact"
              ? "min-h-control-compact compact:min-h-control-touch"
              : "min-h-control-regular"
          } ${className}`}
          onKeyDown={handleTriggerKey}
        >
          {selected && <CalendarPickerDot color={selected.color} />}
          <span className="min-w-0 flex-1 truncate text-left">
            {selected ? labels.get(selected.id) : placeholder}
          </span>
          <ChevronDown className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
          data-keyboard-ignore
          className="ds-popover ds-overlay-enter z-50 flex max-h-[min(22rem,var(--radix-popover-content-available-height))] w-[max(15rem,var(--radix-popover-trigger-width))] max-w-[calc(100vw-24px)] flex-col overflow-hidden"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (searchRef.current ?? listRef.current)?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (document.activeElement === document.body) {
              triggerRef.current?.focus({ preventScroll: true });
            }
          }}
        >
          {searchable && (
            <CalendarPickerSearch
              ref={searchRef}
              listId={`${id}-list`}
              activeOptionId={activeOptionId}
              value={query}
              onChange={setQuery}
              onKeyDown={handleListKey}
            />
          )}
          <div
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            aria-activedescendant={searchable ? undefined : activeOptionId}
            tabIndex={searchable ? undefined : 0}
            className="min-h-0 overflow-y-auto overscroll-contain p-1 outline-none"
            onKeyDown={searchable ? undefined : handleListKey}
          >
            <CalendarPickerList
              groups={groups}
              value={value}
              activeId={active?.id}
              optionId={optionId}
              isDisabled={isDisabled}
              onActivate={setActiveId}
              onChoose={choose}
            />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
