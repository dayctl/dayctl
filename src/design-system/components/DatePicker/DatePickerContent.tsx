import * as Popover from "@radix-ui/react-popover";
import { useId } from "react";
import type { RefObject } from "react";

import { getToday } from "../../../shared/calendarDate";
import type { DateFormat } from "../../../shared/dateFormat";
import { Button } from "../Button";
import type { WeekStart } from "../../../shared/calendarDate";
import { DatePickerCalendar } from "./DatePickerCalendar";
import { DatePickerHeader } from "./DatePickerHeader";
import { DatePickerMonthSelect } from "./DatePickerMonthSelect";
import { DatePickerYearSelect } from "./DatePickerYearSelect";
import { isWithinRange } from "./datePickerDates";
import type { DateRange } from "./datePickerDates";
import type { DatePickerState } from "./useDatePicker";

interface DatePickerContentProps {
  contentRef: RefObject<HTMLDivElement | null>;
  picker: DatePickerState;
  range: DateRange;
  value: string;
  label: string;
  locale: string;
  dateFormat: DateFormat;
  weekStart?: WeekStart;
  showWeekNumbers?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function DatePickerContent({
  contentRef,
  picker,
  range,
  value,
  label,
  locale,
  dateFormat,
  weekStart,
  showWeekNumbers = true,
  inputRef,
}: DatePickerContentProps) {
  const headingId = useId();
  const { focusedDate, panel } = picker;
  const today = getToday();
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(focusedDate);

  return (
    <Popover.Portal>
      <Popover.Content
        ref={contentRef}
        align="start"
        sideOffset={6}
        collisionPadding={8}
        aria-label={`${label} date picker`}
        className="ds-popover ds-overlay-enter z-50 max-h-[var(--radix-popover-content-available-height)] w-[min(18rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain p-2 pointer-coarse:w-[min(21rem,calc(100vw-1rem))]"
        data-keyboard-ignore
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          picker.focusCurrent();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Tab") picker.setRestoreFocusOnClose(false);
        }}
        onEscapeKeyDown={() => picker.setRestoreFocusOnClose(true)}
        onCloseAutoFocus={(event) => {
          if (!inputRef) return;
          event.preventDefault();
          if (picker.consumeRestoreFocusOnClose()) {
            inputRef.current?.focus({ preventScroll: true });
          }
        }}
        onInteractOutside={(event) => {
          if (event.target === inputRef?.current) {
            event.preventDefault();
          } else {
            picker.setRestoreFocusOnClose(false);
          }
        }}
      >
        <DatePickerHeader
          picker={picker}
          range={range}
          headingId={headingId}
          monthLabel={format({ month: "long" })}
          heading={format({ month: "long", year: "numeric" })}
        />

        {panel === "days" && (
          <DatePickerCalendar
            picker={picker}
            range={range}
            value={value}
            labelledBy={headingId}
            locale={locale}
            dateFormat={dateFormat}
            weekStart={weekStart}
            showWeekNumbers={showWeekNumbers}
          />
        )}
        {panel === "months" && (
          <DatePickerMonthSelect picker={picker} range={range} locale={locale} />
        )}
        {panel === "years" && <DatePickerYearSelect picker={picker} range={range} />}

        <div className="mt-1 flex justify-end">
          <Button
            variant="quiet"
            disabled={!isWithinRange(today, range)}
            onClick={() => picker.selectDate(today)}
          >
            Today
          </Button>
        </div>
      </Popover.Content>
    </Popover.Portal>
  );
}
