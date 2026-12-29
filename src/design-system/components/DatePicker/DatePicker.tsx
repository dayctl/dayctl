import * as Popover from "@radix-ui/react-popover";
import { useId } from "react";
import type { ReactNode } from "react";

import type { WeekStart } from "../../../shared/calendarDate";
import type { DateFormat } from "../../../shared/dateFormat";
import { DEFAULT_DATE_FORMAT, formatCalendarDate } from "../../../shared/dateFormat";

import { DatePickerContent } from "./DatePickerContent";
import { DatePickerTrigger } from "./DatePickerTrigger";
import type { DatePickerVariant } from "./DatePickerTrigger";
import { parseDate, parseDateInput } from "./datePickerDates";
import { useDateInput } from "./useDateInput";
import { useDatePicker } from "./useDatePicker";
import { getInputLockProps } from "../../utils/inputLock";

export interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  variant?: DatePickerVariant;
  disabled?: boolean;
  minDate?: string;
  maxDate?: string;
  invalid?: boolean;
  errorMessage?: string;
  locale?: string;
  weekStart?: WeekStart;
  className?: string;
  displayValue?: ReactNode;
  dateFormat?: DateFormat;
  inputLocked?: boolean;
  openOnEnter?: boolean;
  preserveDraftOnEscape?: boolean;
  showWeekNumbers?: boolean;
}

export function DatePicker({
  value,
  onChange,
  label,
  variant = "field",
  disabled,
  minDate,
  maxDate,
  invalid,
  errorMessage,
  locale = "en-GB",
  weekStart,
  className,
  displayValue,
  dateFormat = DEFAULT_DATE_FORMAT,
  inputLocked = false,
  openOnEnter = false,
  preserveDraftOnEscape = false,
  showWeekNumbers = true,
}: DatePickerProps) {
  const range = { min: minDate, max: maxDate };
  const {
    ref: inputRef,
    text: inputText,
    invalid: draftInvalid,
    commit,
    change,
    blur,
    reset,
    keyDown,
  } = useDateInput(value, onChange, dateFormat, range, preserveDraftOnEscape);

  const { contentRef, picker } = useDatePicker(value, range, (next) => {
    reset();
    onChange(next);
  });

  const selected = parseDate(value);
  const id = useId();
  const editable = variant === "field" && displayValue === undefined;

  const text = displayValue ?? (selected ? formatCalendarDate(value, dateFormat) : "Choose date");

  function openPicker() {
    if (disabled || inputRef.current?.matches(":disabled")) {
      return;
    }

    const next = parseDateInput(inputText, dateFormat);

    if (next && commit(inputText)) {
      picker.changeOpen(true, next);
      return;
    }

    picker.changeOpen(true);
  }

  return (
    <Popover.Root open={picker.open && !disabled} onOpenChange={picker.changeOpen}>
      {editable ? (
        <Popover.Anchor asChild>
          <input
            ref={inputRef}
            type="text"
            inputMode="text"
            autoComplete="off"
            maxLength={/^[\d./-]*$/.test(inputText) ? 10 : 24}
            placeholder={dateFormat}
            className={`ds-field min-h-control-regular w-[6.75rem] min-w-0 px-2 text-center text-sm tabular-nums pointer-coarse:min-h-control-touch pointer-coarse:text-base ${
              className ?? ""
            }`}
            data-field-variant="inline"
            data-keyboard-ignore
            aria-label={label}
            aria-haspopup="dialog"
            aria-expanded={picker.open && !disabled}
            aria-invalid={invalid || draftInvalid || undefined}
            aria-describedby={errorMessage ? `${id}-error` : undefined}
            value={inputText}
            disabled={disabled}
            required
            onChange={(event) => {
              if (!inputLocked) {
                change(event.target.value);
              }
            }}
            onBlur={blur}
            onDoubleClick={openPicker}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) {
                return;
              }

              const shouldOpen =
                !event.metaKey &&
                !event.ctrlKey &&
                !event.altKey &&
                !event.shiftKey &&
                (event.key === "ArrowDown" || (openOnEnter && event.key === "Enter"));

              if (shouldOpen) {
                event.preventDefault();
                event.stopPropagation();
                openPicker();
                return;
              }

              keyDown(event);
            }}
            {...getInputLockProps(inputLocked)}
          />
        </Popover.Anchor>
      ) : (
        <DatePickerTrigger
          text={text}
          variant={variant}
          className={className}
          disabled={disabled}
          aria-label={label}
          aria-invalid={invalid || (value !== "" && !selected) || undefined}
          aria-describedby={errorMessage ? `${id}-value ${id}-error` : `${id}-value`}
        />
      )}

      <DatePickerContent
        contentRef={contentRef}
        picker={picker}
        range={range}
        value={value}
        label={label}
        locale={locale}
        dateFormat={dateFormat}
        weekStart={weekStart}
        showWeekNumbers={showWeekNumbers}
        inputRef={editable ? inputRef : undefined}
      />

      {errorMessage && (
        <span id={`${id}-error`} className="sr-only">
          {errorMessage}
        </span>
      )}

      {!editable && (
        <span id={`${id}-value`} className="sr-only">
          {text}
        </span>
      )}
    </Popover.Root>
  );
}
